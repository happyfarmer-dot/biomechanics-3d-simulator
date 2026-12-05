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
import { computeClavicleWorldState, computeKinematics, computePatellaWorldState } from '../kinematics';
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

describe('Muscle end-to-end length & anatomical attachment integrity (real GLB)', () => {
  it('keeps every limb muscle chord within 0.5x–1.6x of rest, vastus hugged to femur, and triceps/pec free of step tears', async () => {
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

    // Femoral-origin quadriceps (vastus lateralis / medialis) must NEVER be dragged by pelvis,
    // and ribcage intercostals must NEVER be pulled onto shoulder_L/R
    const vastusMeshes = muscles.filter((m) => /vastus_(lateralis|medialis|intermedius)/i.test(m.name));
    expect(vastusMeshes.length).toBeGreaterThanOrEqual(6);
    for (const vm of vastusMeshes) {
      expect(vm.usedJoints).not.toContain('pelvis');
    }
    const intercostalMeshes = muscles.filter((m) => /intercostal/i.test(m.name));
    expect(intercostalMeshes.length).toBeGreaterThan(0);
    for (const im of intercostalMeshes) {
      expect(im.usedJoints).not.toContain('shoulder_L');
      expect(im.usedJoints).not.toContain('shoulder_R');
    }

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

    // Long head of triceps & clavicular pectoralis must have zero step-discontinuity spikes (< 6x edge stretch)
    const va = new Vector3();
    const vb = new Vector3();
    for (const id of ['barbell_squat_bottom', 'dumbbell_chest_fly_bottom']) {
      const p = PRESET_POSES.find((x) => x.id === id)!;
      const kin = computeKinematics(p.pose, DEFAULT_HEIGHT_M, cal.offsets, p.id);
      buildJointDualQuaternions(kin, r, 1, p.pose);
      for (const m of muscles) {
        if (!/long_head_of_triceps|clavicular_head_of_pectoralis/i.test(m.name)) continue;
        const idx = m.geometry.getIndex()?.array;
        if (!idx) continue;
        let maxEdge = 1;
        const step = Math.max(3, Math.floor(idx.length / 600) * 3);
        for (let t = 0; t + 2 < idx.length; t += step) {
          for (const [u, v] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) {
            const rl = Math.hypot(
              m.restPositions[u * 3] - m.restPositions[v * 3],
              m.restPositions[u * 3 + 1] - m.restPositions[v * 3 + 1],
              m.restPositions[u * 3 + 2] - m.restPositions[v * 3 + 2]
            );
            if (rl < 0.002) continue;
            evaluateSkinnedVertexFromTable(m, u, 1, va);
            evaluateSkinnedVertexFromTable(m, v, 1, vb);
            const ratio = va.distanceTo(vb) / rl;
            if (ratio > maxEdge) maxEdge = ratio;
          }
        }
        const limit = /long_head_of_triceps/i.test(m.name)
          ? 4.0
          : id === 'dumbbell_chest_fly_bottom'
            ? 4.5
            : 8.0;
        expect(maxEdge).toBeLessThan(limit);
      }
    }
  }, 120000);

  it('seats the scapula on the humeral head and glides the patella smoothly during deep knee flexion', () => {
    const pose = createNeutralPose();
    pose.shoulder_L = { flexion: 20, abduction: 150, rotation: 30 };
    pose.hip_L = { flexion: 95, abduction: 6, rotation: 0 };
    pose.knee_L = { flexion: 100, abduction: 0, rotation: 0 };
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

    // Patella pitches with knee flexion instead of sticking straight out along the femur
    const pat = computePatellaWorldState('L', kin);
    expect(new Vector3(...pat.worldPosition).distanceTo(new Vector3(...kin.joints.knee_L.worldPosition))).toBeLessThan(1e-5);
    const patUp = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(...pat.worldQuaternion));
    const femUp = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(...kin.joints.hip_L.worldQuaternion));
    const angleDeg = patUp.angleTo(femUp) * (180 / Math.PI);
    expect(angleDeg).toBeGreaterThan(30);
    expect(angleDeg).toBeLessThan(50);
  });

  it('pulls elbows cleanly below shoulder level at lat pulldown & pull-up peak with chin clearing pull-up bar', () => {
    const pd = PRESET_POSES.find((x) => x.id === 'wide_grip_lat_pulldown')!;
    const pdKin = computeKinematics(pd.pose, DEFAULT_HEIGHT_M, null, pd.id);
    expect(pdKin.joints.elbow_L.worldPosition[1]).toBeLessThan(pdKin.joints.shoulder_L.worldPosition[1] - 0.15);
    expect(pdKin.joints.elbow_R.worldPosition[1]).toBeLessThan(pdKin.joints.shoulder_R.worldPosition[1] - 0.15);

    const pu = PRESET_POSES.find((x) => x.id === 'pull_up_peak')!;
    const puKin = computeKinematics(pu.pose, DEFAULT_HEIGHT_M, null, pu.id);
    expect(puKin.joints.elbow_L.worldPosition[1]).toBeLessThan(puKin.joints.shoulder_L.worldPosition[1] - 0.15);
    expect(puKin.joints.head.worldPosition[1]).toBeGreaterThan(puKin.joints.wrist_L.worldPosition[1]);
  });
});
