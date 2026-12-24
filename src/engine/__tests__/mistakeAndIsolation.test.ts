import { describe, expect, it } from 'vitest';
import { applyMistakeDelta, PRESET_MISTAKES } from '../../data/presetMistakes';
import { PRESET_POSES } from '../../data/presetPoses';
import { useSimStore } from '../../store/useSimStore';
import { computeKinematics } from '../kinematics';
import { matchesIsolatedMuscleLabel } from '../muscleStrainTracker';
import { evaluateAllInjuries } from '../romEvaluator';
import { computeStatics } from '../staticsEngine';

describe('Good Form vs Mistake Comparison & Single-Muscle Isolation', () => {
  it('validates all PRESET_MISTAKES reference existing presets and trigger real biomechanical faults', () => {
    const presetMap = new Map(PRESET_POSES.map((p) => [p.id, p]));
    expect(Object.keys(PRESET_MISTAKES).length).toBeGreaterThanOrEqual(18);

    for (const [presetId, list] of Object.entries(PRESET_MISTAKES)) {
      const preset = presetMap.get(presetId);
      expect(preset, `Missing preset ${presetId}`).toBeDefined();
      expect(list.length).toBeGreaterThan(0);

      for (const mistake of list) {
        const faultyPose = applyMistakeDelta(preset!.pose, mistake);
        expect(faultyPose).not.toEqual(preset!.pose);
      }
    }

    // Squat knee valgus mistake triggers dynamic_knee_valgus alert
    const squat = presetMap.get('barbell_squat_bottom')!;
    const valgusMistake = PRESET_MISTAKES.barbell_squat_bottom.find((m) => m.id === 'knee_valgus')!;
    const valgusPose = applyMistakeDelta(squat.pose, valgusMistake);
    const valgusKin = computeKinematics(valgusPose, 1.75, null, squat.id);
    const valgusLoads = computeStatics(valgusKin, squat.forces, {
      includeGravity: squat.includeGravity,
    });
    const valgusAlerts = evaluateAllInjuries(valgusPose, valgusLoads);
    expect(valgusAlerts.some((a) => a.id.includes('knee_L') || a.id.includes('knee_R'))).toBe(true);

    // Bench press elbow flare triggers shoulder impingement alert
    const bench = presetMap.get('flat_bench_press_bottom')!;
    const flareMistake = PRESET_MISTAKES.flat_bench_press_bottom.find((m) => m.id === 'elbow_flare')!;
    const flarePose = applyMistakeDelta(bench.pose, flareMistake);
    const flareKin = computeKinematics(flarePose, 1.75, null, bench.id);
    const flareLoads = computeStatics(flareKin, bench.forces, {
      includeGravity: bench.includeGravity,
    });
    const flareAlerts = evaluateAllInjuries(flarePose, flareLoads);
    expect(flareAlerts.some((a) => a.id.includes('shoulder_impingement'))).toBe(true);
  });

  it('matches bilateral and unilateral isolated muscle labels accurately', () => {
    expect(matchesIsolatedMuscleLabel('左上胸大肌', '雙側上胸大肌', 'activeTension', -0.25)).toBe(true);
    expect(matchesIsolatedMuscleLabel('右上胸大肌', '雙側上胸大肌', 'activeTension', -0.25)).toBe(true);
    expect(matchesIsolatedMuscleLabel('左前三角肌', '雙側上胸大肌', 'activeTension', -0.2)).toBe(false);
    expect(
      matchesIsolatedMuscleLabel('左股四頭肌(股外側肌)', '左股四頭肌', 'activeTension', -0.26)
    ).toBe(true);
    expect(
      matchesIsolatedMuscleLabel('右股四頭肌(股外側肌)', '左股四頭肌', 'activeTension', -0.26)
    ).toBe(false);
  });

  it('toggles mistake comparison, playback speed, muscle isolation, and appMode cleanly in store', () => {
    const store = useSimStore.getState();
    store.applyPreset('flat_bench_press_bottom');
    const goodShoulderAbd = useSimStore.getState().pose.shoulder_R.abduction;

    store.setActiveMistakeId('elbow_flare');
    expect(useSimStore.getState().activeMistakeId).toBe('elbow_flare');
    expect(useSimStore.getState().pose.shoulder_R.abduction).toBeGreaterThan(goodShoulderAbd + 50);

    // Turning off mistake restores exact good form
    store.setActiveMistakeId(null);
    expect(useSimStore.getState().activeMistakeId).toBeNull();
    expect(useSimStore.getState().pose.shoulder_R.abduction).toBeCloseTo(goodShoulderAbd, 4);

    // Speed & isolation & appMode
    store.setPlaybackSpeed(0.5);
    expect(useSimStore.getState().playbackSpeed).toBe(0.5);
    store.setIsolatedMuscleLabel('雙側胸大肌');
    expect(useSimStore.getState().isolatedMuscleLabel).toBe('雙側胸大肌');
    store.setAppMode('library680');
    expect(useSimStore.getState().appMode).toBe('library680');

    // Switching preset clears mistake & isolation
    store.setAppMode('anatomy');
    store.applyPreset('barbell_squat_bottom');
    expect(useSimStore.getState().activeMistakeId).toBeNull();
    expect(useSimStore.getState().isolatedMuscleLabel).toBeNull();
  });

  it('maps TalktoFit catalog muscle shares into Z-Anatomy 476-muscle display metrics', async () => {
    const { mapTalktoFitMusclesToTargets } = await import('../talktofitRetargeter');
    const { evaluateMuscleDisplayMetrics } = await import('../muscleActivationEngine');
    const { createNeutralPose } = await import('../../data/skeletonConfig');

    const targets = mapTalktoFitMusclesToTargets([
      { name: 'Chest', share: 1.0 },
      { name: 'Triceps', share: 0.5 },
      { name: 'Front delts', share: 0.45 },
    ]);
    expect(targets.some((t) => t.group === 'pec_mid' && t.intensity === 1.0)).toBe(true);
    expect(targets.some((t) => t.group === 'triceps_lat_med')).toBe(true);
    expect(targets.some((t) => t.group === 'delt_ant')).toBe(true);

    const pose = createNeutralPose();
    const kin = computeKinematics(pose, 1.75);
    const loads = computeStatics(kin, [], { includeGravity: true });
    const meshNames = [
      'MUSCLE__shoulder_R__Sternocostal_head_of_pectoralis_major_muscle.r.001',
      'MUSCLE__shoulder_R__Lateral_head_of_triceps_brachii.r.001',
      'MUSCLE__knee_R__Vastus_lateralis_muscle.r.001',
    ];
    const metrics = evaluateMuscleDisplayMetrics({
      meshNames,
      geometricStrains: new Float32Array(meshNames.length),
      subMode: 'activeTension',
      activePresetId: 'ttf:barbell-bench-press',
      pose,
      loads,
      externalTargets: targets,
    });
    expect(metrics[0]).toBeLessThan(-0.2);
    expect(metrics[1]).toBeLessThan(-0.1);
    expect(metrics[2]).toBe(0);
  });
});
