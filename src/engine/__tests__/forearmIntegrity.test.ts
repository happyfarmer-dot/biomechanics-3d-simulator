import { describe, expect, it } from 'vitest';
import { Mesh, Quaternion, Vector3 } from 'three';
import { loadAnatomyGlbScene } from './helpers/loadAnatomyGlb';
import { calibrateSkeletonFromScene } from '../calibrateSkeleton';
import {
  buildJointDualQuaternions,
  classifyMeshZone,
  evaluateSkinnedVertexFromTable,
  isMicroDebrisMesh,
  prepareAutoSkinnedMuscle,
} from '../muscleSkinning';
import { computeForearmTwistState, computeKinematics } from '../kinematics';
import { PRESET_POSES } from '../../data/presetPoses';
import { ACTION_TRAJECTORIES, interpolatePoseSlerp } from '../../data/actionTrajectories';
import { DEFAULT_HEIGHT_M } from '../../data/skeletonConfig';
import type { PoseMap, Vec3 } from '../../types/biomechanics';

function segDist(p: Vector3, a: Vector3, b: Vector3) {
  const ab = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return { d: p.distanceTo(a.clone().add(ab.multiplyScalar(t))), t };
}

describe('Forearm bone & muscle integrity under pronation (real GLB)', () => {
  it('keeps ulna/radius bones and forearm muscles glued to the posed elbow-wrist axis across all presets & trajectories', async () => {
    const scene = await loadAnatomyGlbScene();
    const cal = calibrateSkeletonFromScene(scene);
    const r = cal.restPositions;
    const [cx, minY, cz] = cal.centerOffset;
    const s = cal.modelScale;
    type FB = { side: 'L' | 'R'; kind: 'ulna' | 'radius'; name: string; verts: Vector3[] };
    const fbs: FB[] = [];
    const muscles: ReturnType<typeof prepareAutoSkinnedMuscle>[] = [];
    scene.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      if (isMicroDebrisMesh(obj, cal)) return;
      const nl = obj.name.toLowerCase();
      const zone = classifyMeshZone(obj, cal);
      if (nl.includes('muscle')) {
        if (zone === 'arm_L' || zone === 'arm_R') muscles.push(prepareAutoSkinnedMuscle(obj, zone, cal));
        return;
      }
      if (nl.includes('ulna') || nl.includes('radius')) {
        const pos = obj.geometry.getAttribute('position');
        const verts: Vector3[] = [];
        const v = new Vector3();
        for (let i = 0; i < pos.count; i += 7) {
          v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
          verts.push(new Vector3((v.x - cx) * s, (v.y - minY) * s, (v.z - cz) * s));
        }
        const avgX = verts.reduce((a, b) => a + b.x, 0) / verts.length;
        fbs.push({ side: avgX >= 0 ? 'L' : 'R', kind: nl.includes('radius') ? 'radius' : 'ulna', name: obj.name, verts });
      }
    });

    const poses: Array<{ id: string; pose: PoseMap; preset: string }> = [];
    for (const p of PRESET_POSES) poses.push({ id: p.id, pose: p.pose, preset: p.id });
    for (const [id, tr] of Object.entries(ACTION_TRAJECTORIES)) {
      for (let k = 0; k <= 10; k++) poses.push({ id: `${id}@${k / 10}`, pose: interpolatePoseSlerp(tr.keyframes, k / 10), preset: id });
    }

    const h = 1;
    const worst: Array<{ id: string; bone: number; muscle: number }> = [];
    const tmp = new Vector3();
    for (const { id, pose, preset } of poses) {
      const kin = computeKinematics(pose, DEFAULT_HEIGHT_M, cal.offsets, preset);
      buildJointDualQuaternions(kin, r, h, pose);
      let boneMax = 0;
      for (const fb of fbs) {
        const elRest = r[`elbow_${fb.side}`];
        const wrRest = r[`wrist_${fb.side}`];
        const t = fb.kind === 'ulna' ? 0 : 0.55;
        const st = computeForearmTwistState(fb.side, pose, kin, t, elRest, wrRest);
        const anchor: Vec3 = fb.kind === 'ulna' ? elRest : [elRest[0] + (wrRest[0] - elRest[0]) * t, elRest[1] + (wrRest[1] - elRest[1]) * t, elRest[2] + (wrRest[2] - elRest[2]) * t];
        const q = new Quaternion(...st.worldQuaternion);
        const eW = new Vector3(...kin.joints[`elbow_${fb.side}`].worldPosition);
        const wW = new Vector3(...kin.joints[`wrist_${fb.side}`].worldPosition);
        const eR = new Vector3(...elRest);
        const wR = new Vector3(...wrRest);
        for (const v of fb.verts) {
          const restD = segDist(v, eR, wR).d;
          const world = v.clone().sub(new Vector3(...anchor)).multiplyScalar(h).applyQuaternion(q).add(new Vector3(...st.worldPosition));
          const dd = Math.abs(segDist(world, eW, wW).d - restD);
          if (dd > boneMax) boneMax = dd;
        }
      }
      let muscleMax = 0;
      for (const m of muscles) {
        const side = m.zone === 'arm_L' ? 'L' : 'R';
        const eR = new Vector3(...r[`elbow_${side}`]);
        const wR = new Vector3(...r[`wrist_${side}`]);
        const eW = new Vector3(...kin.joints[`elbow_${side}`].worldPosition);
        const wW = new Vector3(...kin.joints[`wrist_${side}`].worldPosition);
        for (let i = 0; i < m.vertexCount; i += 5) {
          const vy = m.restPositions[i * 3 + 1];
          if (vy > eR.y - 0.06 || vy < wR.y + 0.03) continue;
          const v = new Vector3(m.restPositions[i * 3], vy, m.restPositions[i * 3 + 2]);
          const restD = segDist(v, eR, wR).d;
          evaluateSkinnedVertexFromTable(m, i, h, tmp);
          const dd = Math.abs(segDist(tmp, eW, wW).d - restD);
          if (dd > muscleMax) muscleMax = dd;
        }
      }
      worst.push({ id, bone: boneMax, muscle: muscleMax });
    }
    expect(fbs.length).toBe(4);
    const worstBone = worst.reduce((a, b) => (b.bone > a.bone ? b : a));
    const worstMuscle = worst.reduce((a, b) => (b.muscle > a.muscle ? b : a));
    console.log(`worst forearm bone drift ${worstBone.bone.toFixed(4)} m @ ${worstBone.id}; muscle ${worstMuscle.muscle.toFixed(4)} m @ ${worstMuscle.id}`);
    expect(worstBone.bone).toBeLessThan(0.005);
    expect(worstMuscle.muscle).toBeLessThan(0.005);
  }, 120000);
});
