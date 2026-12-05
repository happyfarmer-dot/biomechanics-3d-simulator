import fs from 'node:fs';
import path from 'node:path';
import { BufferAttribute, BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { ACTION_TRAJECTORIES, interpolatePoseSlerp } from '../../data/actionTrajectories';
import { PRESET_POSES } from '../../data/presetPoses';
import { createNeutralPose } from '../../data/skeletonConfig';
import { computeKinematics } from '../kinematics';
import {
  classifyAnatomicalMuscle,
  evaluateMuscleDisplayMetrics,
  isNonSkeletalDebrisMuscle,
  PRESET_MUSCLE_PROFILES,
} from '../muscleActivationEngine';
import type { SkinnedMuscleData } from '../muscleSkinning';
import {
  buildMuscleStrainSummary,
  computeMuscleStrain,
  createMuscleStrainTracker,
  getMuscleZhName,
} from '../muscleStrainTracker';
import { evaluateAllInjuries } from '../romEvaluator';
import { computeStatics } from '../staticsEngine';

function loadGlbMuscleNames(): string[] {
  const glbPath = path.resolve(process.cwd(), 'public/models/anatomy_rigged.glb');
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    nodes: Array<{ name?: string; mesh?: number }>;
  };
  return gltf.nodes
    .filter(
      (n) =>
        n.mesh !== undefined &&
        n.name &&
        (n.name.toLowerCase().startsWith('muscle__') || n.name.toLowerCase().includes('muscle'))
    )
    .map((n) => n.name as string);
}

describe('muscleActivationEngine & 64-preset biomechanical accuracy', () => {
  const glbMuscleNames = loadGlbMuscleNames();

  it('classifies 100% of real GLB muscle meshes into skeletal groups or debris with zero unmapped meshes', () => {
    expect(glbMuscleNames.length).toBeGreaterThan(400);
    const unmapped: string[] = [];
    for (const name of glbMuscleNames) {
      if (!isNonSkeletalDebrisMuscle(name) && !classifyAnatomicalMuscle(name)) {
        unmapped.push(name);
      }
    }
    expect(unmapped).toEqual([]);
  });

  it('correctly maps Z-Anatomy trapezius regions and rejects non-skeletal debris meshes', () => {
    expect(
      classifyAnatomicalMuscle('MUSCLE__thorax__Ascending_part_of_trapezius_muscle.l.001')?.groupId
    ).toBe('trap_upper');
    expect(
      classifyAnatomicalMuscle('MUSCLE__thorax__Transverse_part_of_trapezius_muscle.r.001')?.groupId
    ).toBe('trap_mid');
    expect(
      classifyAnatomicalMuscle('MUSCLE__thorax__Descending_part_of_trapezius_muscle.l.001')
        ?.groupId
    ).toBe('trap_lower');

    expect(getMuscleZhName('MUSCLE__thorax__Ascending_part_of_trapezius_muscle.l.001')).toBe(
      '左上斜方肌'
    );
    expect(getMuscleZhName('MUSCLE__thorax__Descending_part_of_trapezius_muscle.r.001')).toBe(
      '右下斜方肌'
    );

    const debrisSamples = [
      'MUSCLE__pelvis__Coccygeus_muscle.r.001',
      'MUSCLE__pelvis__Pubococcygeus_muscle.l.001',
      'MUSCLE__pelvis__Pubo-analis_muscle.r.001',
      'MUSCLE__pelvis__Pyramidalis_muscle.l.001',
      'MUSCLE__knee_L__Tendon_sheath_of_tibialis_anterior.l.001',
      'MUSCLE__shoulder_R__Subdeltoid_bursa.r.001',
      'MUSCLE__knee_R__Plantaris_muscle.r.001',
      'MUSCLE__thorax__Diaphragm.001',
    ];
    for (const d of debrisSamples) {
      expect(isNonSkeletalDebrisMuscle(d)).toBe(true);
      expect(classifyAnatomicalMuscle(d)).toBeNull();
    }
  });

  it('covers all 64 presets with non-empty targets (except neutral_standing) and zero debris activation', () => {
    expect(PRESET_POSES.length).toBe(64);
    const zeroGeo = new Float32Array(glbMuscleNames.length);

    for (const p of PRESET_POSES) {
      expect(PRESET_MUSCLE_PROFILES[p.id]).toBeDefined();
      const kin = computeKinematics(p.pose, 1.75, null, p.id);
      const loads = computeStatics(kin, p.forces ?? [], {
        includeGravity: p.includeGravity ?? true,
        bodyMassKg: 75,
        heightM: 1.75,
      });
      const metrics = evaluateMuscleDisplayMetrics({
        meshNames: glbMuscleNames,
        geometricStrains: zeroGeo,
        subMode: 'activeTension',
        activePresetId: p.id,
        pose: p.pose,
        loads,
        forces: p.forces ?? [],
      });

      // Every debris mesh must be exactly 0
      for (let i = 0; i < glbMuscleNames.length; i++) {
        if (isNonSkeletalDebrisMuscle(glbMuscleNames[i])) {
          expect(metrics[i]).toBe(0);
        }
      }

      const activeCount = Array.from(metrics).filter((v) => Math.abs(v) > 0.03).length;
      if (p.id === 'neutral_standing') {
        expect(activeCount).toBe(0);
      } else {
        expect(activeCount).toBeGreaterThan(0);
      }
    }
  });

  it('accurately highlights incline dumbbell press upper pecs/delts/triceps with zero leg/teres activation and no false pelvic tilt alert', () => {
    const preset = PRESET_POSES.find((p) => p.id === 'incline_dumbbell_press_bottom')!;
    const kin = computeKinematics(preset.pose, 1.75, null, preset.id);
    const loads = computeStatics(kin, preset.forces, {
      includeGravity: preset.includeGravity,
      bodyMassKg: 75,
      heightM: 1.75,
    });

    // No false standing pelvic tilt alert on reclined incline bench press or Russian twist
    const inclineAlerts = evaluateAllInjuries(preset.pose, loads);
    expect(inclineAlerts.some((a) => a.id.includes('pelvic_tilt'))).toBe(false);

    const twistPreset = PRESET_POSES.find((p) => p.id === 'russian_twist')!;
    const twistKin = computeKinematics(twistPreset.pose, 1.75, null, twistPreset.id);
    const twistLoads = computeStatics(twistKin, twistPreset.forces, {
      includeGravity: twistPreset.includeGravity,
    });
    expect(
      evaluateAllInjuries(twistPreset.pose, twistLoads).some((a) => a.id.includes('pelvic_tilt'))
    ).toBe(false);

    // Genuine standing anterior pelvic tilt still triggers alert
    const aptPreset = PRESET_POSES.find((p) => p.id === 'anterior_pelvic_tilt_standing')!;
    const aptKin = computeKinematics(aptPreset.pose, 1.75, null, aptPreset.id);
    const aptLoads = computeStatics(aptKin, aptPreset.forces, { includeGravity: true });
    expect(
      evaluateAllInjuries(aptPreset.pose, aptLoads).some((a) => a.id.includes('pelvic_tilt'))
    ).toBe(true);

    // Active muscle heatmap on incline dumbbell press
    const metrics = evaluateMuscleDisplayMetrics({
      meshNames: glbMuscleNames,
      geometricStrains: new Float32Array(glbMuscleNames.length),
      subMode: 'activeTension',
      activePresetId: preset.id,
      pose: preset.pose,
      loads,
      forces: preset.forces,
    });

    const getMetric = (substr: string) => {
      const idx = glbMuscleNames.findIndex((n) => n.toLowerCase().includes(substr.toLowerCase()));
      expect(idx).toBeGreaterThanOrEqual(0);
      return metrics[idx];
    };

    expect(getMetric('clavicular_head_of_pectoralis_major')).toBeLessThan(-0.2);
    expect(getMetric('sternocostal_head_of_pectoralis_major')).toBeLessThan(-0.15);
    expect(getMetric('clavicular_part_of_deltoid')).toBeLessThan(-0.18);
    expect(getMetric('lateral_head_of_triceps_brachii')).toBeLessThan(-0.12);
    // Seated legs & back antagonists stay strictly inactive (0)
    expect(getMetric('semitendinosus_muscle')).toBe(0);
    expect(getMetric('vastus_lateralis_muscle')).toBe(0);
    expect(getMetric('teres_major_muscle')).toBe(0);
    expect(getMetric('pubo-analis')).toBe(0);

    const entries = glbMuscleNames
      .filter((n) => !isNonSkeletalDebrisMuscle(n))
      .map((name) => ({
        name,
        zhName: getMuscleZhName(name),
        strain: metrics[glbMuscleNames.indexOf(name)],
      }));
    const summary = buildMuscleStrainSummary(entries, 'activeTension');
    expect(summary.topContracting[0].zhName).toBe('雙側上胸大肌');
    expect(summary.topContracting[1].zhName).toBe('雙側前三角肌');
    expect(summary.topStretching.length).toBe(0);
  });

  it('respects left/right unilaterality across asymmetric exercises and stretches', () => {
    const evalPreset = (id: string) => {
      const p = PRESET_POSES.find((x) => x.id === id)!;
      const kin = computeKinematics(p.pose, 1.75, null, p.id);
      const loads = computeStatics(kin, p.forces, { includeGravity: p.includeGravity });
      const metrics = evaluateMuscleDisplayMetrics({
        meshNames: glbMuscleNames,
        geometricStrains: new Float32Array(glbMuscleNames.length),
        subMode: 'activeTension',
        activePresetId: p.id,
        pose: p.pose,
        loads,
        forces: p.forces,
      });
      return (substr: string) => {
        const idx = glbMuscleNames.findIndex((n) => n.toLowerCase().includes(substr.toLowerCase()));
        expect(idx).toBeGreaterThanOrEqual(0);
        return metrics[idx];
      };
    };

    // Bulgarian split squat: LEFT leg front working, RIGHT rear hip flexor stretched
    const bss = evalPreset('bulgarian_split_squat_bottom');
    expect(bss('vastus_lateralis_muscle.l')).toBeLessThan(-0.2);
    expect(bss('vastus_lateralis_muscle.r')).toBe(0);
    expect(bss('psoas_major.r')).toBeGreaterThan(0.18);
    expect(bss('psoas_major.l')).toBe(0);

    // Single arm dumbbell row: RIGHT lat pulls, LEFT lat inactive
    const row = evalPreset('single_arm_dumbbell_row');
    expect(row('latissimus_dorsi_muscle.r')).toBeLessThan(-0.2);
    expect(row('latissimus_dorsi_muscle.l')).toBe(0);

    // Side plank: RIGHT floor-side lateral chain active, LEFT inactive
    const sidePlank = evalPreset('side_plank');
    expect(sidePlank('quadratus_lumborum_muscle.r')).toBeLessThan(-0.2);
    expect(sidePlank('quadratus_lumborum_muscle.l')).toBe(0);

    // Neck lateral stretch: head tilted right -> LEFT upper trapezius stretched
    const neck = evalPreset('neck_lateral_stretch');
    expect(neck('ascending_part_of_trapezius_muscle.l')).toBeGreaterThan(0.2);
    expect(neck('ascending_part_of_trapezius_muscle.r')).toBe(0);

    // Ankle inversion sprain: RIGHT fibularis overloaded (> 0.30 warning magenta)
    const sprain = evalPreset('ankle_inversion_sprain');
    expect(sprain('fibularis_longus_muscle.r')).toBeGreaterThan(0.32);
    expect(sprain('fibularis_longus_muscle.l')).toBe(0);
  });

  it('tracks multi-bone-pair muscles accurately using principal-axis endpoints (fixing 0% pectoralis geometric strain)', () => {
    // Simulated pectoralis major: medial sternum vertices on (lumbar->thorax, wB=1.0),
    // lateral humeral insertion vertices on (thorax->shoulder_R, wB=0.65)
    const count = 12;
    const restPositions = new Float32Array(count * 3);
    const restNormals = new Float32Array(count * 3);
    const weightsB = new Float32Array(count);
    const jointAIndices = new Uint8Array(count);
    const jointBIndices = new Uint8Array(count);

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1); // x goes 0.0 -> -0.22 (sternum to right humerus)
      restPositions[i * 3] = -0.22 * t;
      restPositions[i * 3 + 1] = 1.35;
      restPositions[i * 3 + 2] = 0.1;
      if (i < 6) {
        jointAIndices[i] = 1; // lumbar
        jointBIndices[i] = 2; // thorax
        weightsB[i] = 1.0;
      } else {
        jointAIndices[i] = 2; // thorax
        jointBIndices[i] = 8; // shoulder_R
        weightsB[i] = 0.65;
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(restPositions), 3));
    const pec: SkinnedMuscleData = {
      name: 'MUSCLE__shoulder_R__Sternocostal_head_of_pectoralis_major_muscle.r.001',
      geometry: geo,
      zone: 'arm_R',
      primaryJoint: 'thorax',
      secondaryJoint: 'shoulder_R',
      vertexCount: count,
      jointAIndices,
      jointBIndices,
      weightsB,
      restPositions,
      restNormals,
      restLength: 0.22,
      restDiagLength: 0.22,
      restCenter: [-0.11, 1.35, 0.1],
      usedJoints: ['lumbar', 'thorax', 'shoulder_R'],
    };

    const tracker = createMuscleStrainTracker(pec);
    expect(tracker.skip).toBe(false);
    expect(tracker.isDebris).toBe(false);
    expect(tracker.L0).toBeGreaterThan(0.18);

    // Move lateral insertion outward by +4cm -> measurable positive geometric stretch (~+18%)
    const pos = geo.getAttribute('position') as BufferAttribute;
    for (let i = 6; i < count; i++) {
      pos.setX(i, restPositions[i * 3] - 0.04);
    }
    const strain = computeMuscleStrain(tracker, pos);
    expect(strain).toBeGreaterThan(0.15);
  });

  it('solves directional torque agonists in free-pose mode without lighting up antagonists', () => {
    const pose = createNeutralPose();
    pose.elbow_R.flexion = 90;
    const kin = computeKinematics(pose, 1.75);
    const forces = [
      {
        id: 'db_R',
        targetJoint: 'wrist_R' as const,
        positionRatio: 0.8,
        forceVectorWorld: [0, -150, 0] as [number, number, number],
        scaleNpm: 1000 as const,
      },
    ];
    const loads = computeStatics(kin, forces, { includeGravity: true, bodyMassKg: 75 });
    const sampleNames = [
      'MUSCLE__shoulder_R__Long_head_of_biceps_brachii.r.001',
      'MUSCLE__shoulder_R__Lateral_head_of_triceps_brachii.r.001',
      'MUSCLE__pelvis__Coccygeus_muscle.r.001',
    ];
    const metrics = evaluateMuscleDisplayMetrics({
      meshNames: sampleNames,
      geometricStrains: new Float32Array(sampleNames.length),
      subMode: 'activeTension',
      activePresetId: null,
      pose,
      loads,
      forces,
    });

    // Downward dumbbell in bent right elbow activates biceps, NOT triceps or coccygeus
    expect(metrics[0]).toBeLessThan(-0.1);
    expect(metrics[1]).toBe(0);
    expect(metrics[2]).toBe(0);
  });

  it('smoothly intensifies stretch presets during trajectory playback', () => {
    const traj = ACTION_TRAJECTORIES.doorway_pec_stretch;
    expect(traj).toBeDefined();
    const startPose = interpolatePoseSlerp(traj.keyframes, 0);
    const endPose = interpolatePoseSlerp(traj.keyframes, 1);

    const evalAt = (pose: typeof startPose) => {
      const kin = computeKinematics(pose, 1.75, null, 'doorway_pec_stretch');
      const loads = computeStatics(kin, [], { includeGravity: true });
      const metrics = evaluateMuscleDisplayMetrics({
        meshNames: ['MUSCLE__shoulder_R__Sternocostal_head_of_pectoralis_major_muscle.r.001'],
        geometricStrains: new Float32Array(1),
        subMode: 'activeTension',
        activePresetId: 'doorway_pec_stretch',
        pose,
        loads,
      });
      return metrics[0];
    };

    const startVal = evalAt(startPose);
    const endVal = evalAt(endPose);
    expect(endVal).toBeGreaterThan(startVal + 0.08);
    expect(endVal).toBeGreaterThan(0.24);
  });
});
