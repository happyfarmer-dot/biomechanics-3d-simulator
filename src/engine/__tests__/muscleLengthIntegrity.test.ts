import { describe, expect, it } from 'vitest';
import { Mesh, Vector3 } from 'three';
import { loadAnatomyGlbScene } from './helpers/loadAnatomyGlb';
import { calibrateSkeletonFromScene } from '../calibrateSkeleton';
import {
  buildJointDualQuaternions,
  classifyMeshZone,
  evaluateSkinnedVertexFromTable,
  isMicroDebrisMesh,
  prepareAutoSkinnedMuscle,
} from '../muscleSkinning';
import { computeClavicleWorldState, computeKinematics } from '../kinematics';
import { PRESET_POSES } from '../../data/presetPoses';
import { createNeutralPose, DEFAULT_HEIGHT_M } from '../../data/skeletonConfig';

const CHECK_POSES = [
  'barbell_squat_bottom',
  'asian_deep_squat',
  'bulgarian_split_squat_bottom',
  'wide_grip_lat_pulldown',
  'pull_up_peak',
  'standing_overhead_press',
  'conventional_deadlift_start',
  'flat_bench_press_bottom',
];

describe('Muscle end-to-end length stays anatomically plausible (real GLB)', () => {
  it('keeps every limb muscle chord within 0.5x–1.6x of rest in deep squats, pulldowns, pull-ups and presses', async () => {
    const scene = await loadAnatomyGlbScene();
    const cal = calibrateSkeletonFromScene(scene);
    const r = cal.restPositions;
    const muscles: ReturnType<typeof prepareAutoSkinnedMuscle>[] = [];
    scene.traverse((o) => {
      if (!(o instanceof Mesh) || isMicroDebrisMesh(o, cal) || !o.name.toLowerCase().includes('muscle')) return;
      muscles.push(prepareAutoSkinnedMuscle(o, classifyMeshZone(o, cal), cal));
    });
    const P = (m: (typeof muscles)[number], i: number) =>
      new Vector3(m.restPositions[i * 3], m.restPositions[i * 3 + 1], m.restPositions[i * 3 + 2]);
    const ends = muscles.map((m) => {
      const n = m.vertexCount;
      const c = new Vector3();
      for (let i = 0; i < n; i++) c.add(P(m, i));
      c.divideScalar(n);
      let a = 0;
      let best = -1;
      for (let i = 0; i < n; i++) {
        const d = P(m, i).distanceToSquared(c);
        if (d > best) { best = d; a = i; }
      }
      const pa = P(m, a);
      let b = 0;
      best = -1;
      for (let i = 0; i < n; i++) {
        const d = P(m, i).distanceToSquared(pa);
        if (d > best) { best = d; b = i; }
      }
      const axis = P(m, b).sub(pa);
      const L = axis.length();
      axis.normalize();
      const A: number[] = [];
      const B: number[] = [];
      for (let i = 0; i < n; i++) {
        const t = P(m, i).sub(pa).dot(axis) / L;
        if (t < 0.06) A.push(i);
        else if (t > 0.94) B.push(i);
      }
      const mean = (idx: number[]) => {
        const v = new Vector3();
        for (const k of idx) v.add(P(m, k));
        return v.divideScalar(Math.max(1, idx.length));
      };
      return { L, A, B, restLen: A.length && B.length ? mean(A).distanceTo(mean(B)) : 0 };
    });

    const tmp = new Vector3();
    let worstLo = 9;
    let worstHi = 0;
    let worstName = '';
    for (const id of CHECK_POSES) {
      const p = PRESET_POSES.find((x) => x.id === id)!;
      const kin = computeKinematics(p.pose, DEFAULT_HEIGHT_M, cal.offsets, p.id);
      buildJointDualQuaternions(kin, r, 1, p.pose);
      muscles.forEach((m, i) => {
        const e = ends[i];
        if (e.L < 0.1 || e.restLen < 0.05) return;
        const mean = (idx: number[]) => {
          const v = new Vector3();
          for (const k of idx) { evaluateSkinnedVertexFromTable(m, k, 1, tmp); v.add(tmp); }
          return v.divideScalar(idx.length);
        };
        const q = mean(e.A).distanceTo(mean(e.B)) / e.restLen;
        if (q < worstLo) { worstLo = q; worstName = `${m.name}@${id}`; }
        if (q > worstHi) worstHi = q;
      });
    }
    console.log(`muscle chord ratio range ${worstLo.toFixed(2)}..${worstHi.toFixed(2)} (shortest: ${worstName})`);
    expect(worstLo).toBeGreaterThan(0.5);
    expect(worstHi).toBeLessThan(1.6);
  }, 120000);

  it('seats the scapula on the humeral head: glenohumeral-pivot scapula state never leaves the shoulder joint', () => {
    const pose = createNeutralPose();
    pose.shoulder_L = { flexion: 20, abduction: 150, rotation: 30 };
    const kin = computeKinematics(pose, DEFAULT_HEIGHT_M);
    const rest = computeKinematics(createNeutralPose(), DEFAULT_HEIGHT_M);
    const scap = computeClavicleWorldState(
      'L',
      pose,
      kin.joints.thorax,
      rest.joints.shoulder_L.worldPosition,
      rest.joints.thorax.worldPosition,
      1,
      'gh'
    );
    const d = new Vector3(...scap.worldPosition).distanceTo(new Vector3(...kin.joints.shoulder_L.worldPosition));
    expect(d).toBeLessThan(0.01);
  });
});
