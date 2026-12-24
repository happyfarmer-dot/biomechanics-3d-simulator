import { Matrix4, Quaternion } from 'three';
import type { ActionKeyframe, ActionTrajectory } from '../data/actionTrajectories';
import { createNeutralPose, getJointSliderLimits } from '../data/skeletonConfig';
import { Library, type Asset, type ClipHeader, type RigHeader } from '../lib/talktofit/asset';
import { Skin } from '../lib/talktofit/skin';
import type { AnatomicalAngles, JointId, PoseMap } from '../types/biomechanics';
import { quaternionToAnatomicalContinuous } from './kinematics';
import type { MuscleGroupId, MuscleTargetSpec } from './muscleActivationEngine';

export const TALKTOFIT_CDN_BASE =
  'https://cdn.jsdelivr.net/gh/cihataykas/talktofit-3d-exercises@main/data';

export interface TalktoFitCatalogMuscle {
  name: string;
  share: number;
}

export interface TalktoFitCatalogMistake {
  id: string;
  region: string;
  label: string;
}

export interface TalktoFitCatalogItem {
  id: string;
  name: string;
  muscles: TalktoFitCatalogMuscle[];
  mistakes: TalktoFitCatalogMistake[];
  frames: number;
  fps: number;
}

export interface RetargetedExternalExercise {
  id: string;
  name: string;
  muscles: TalktoFitCatalogMuscle[];
  muscleTargets: MuscleTargetSpec[];
  mistakes: TalktoFitCatalogMistake[];
  goodTrajectory: ActionTrajectory;
  mistakeTrajectories: Record<string, ActionTrajectory>;
}

const sharedLibrary = new Library(TALKTOFIT_CDN_BASE);
let cachedCatalogPromise: Promise<TalktoFitCatalogItem[]> | null = null;

export function fetchTalktoFitCatalog(): Promise<TalktoFitCatalogItem[]> {
  if (!cachedCatalogPromise) {
    cachedCatalogPromise = fetch(`${TALKTOFIT_CDN_BASE}/catalog.json`).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<TalktoFitCatalogItem[]>;
    });
  }
  return cachedCatalogPromise;
}

const TALKTOFIT_TO_ZANATOMY_GROUPS: Record<string, MuscleGroupId[]> = {
  Chest: ['pec_mid', 'pec_upper', 'pec_lower'],
  Back: ['latissimus', 'rhomboids', 'trap_mid', 'teres_major'],
  'Lower back': ['erector_spinae', 'quadratus_lumborum'],
  Shoulders: ['delt_lat', 'delt_ant', 'delt_post'],
  'Front delts': ['delt_ant'],
  Traps: ['trap_upper', 'trap_mid', 'trap_lower'],
  Biceps: ['biceps', 'brachialis', 'brachioradialis'],
  Triceps: ['triceps_lat_med', 'triceps_long'],
  Forearms: ['forearm_flexors', 'forearm_extensors', 'brachioradialis'],
  Core: ['rectus_abdominis', 'transversus_abdominis'],
  Glutes: ['glute_max', 'glute_med_min'],
  Quads: ['quads_vasti', 'rectus_femoris'],
  Hamstrings: ['hamstrings'],
  Adductors: ['adductors'],
  Calves: ['gastrocnemius', 'soleus'],
  'Tibialis anterior': ['tibialis_anterior'],
  Neck: ['neck_extensors', 'neck_flexors_lateral'],
};

/**
 * Maps TalktoFit catalog muscle shares (0..1) into our 42-group Z-Anatomy activation specs
 * so any of the 680 exercises accurately lights up our 476-muscle 3D anatomy model.
 */
export function mapTalktoFitMusclesToTargets(
  muscles: TalktoFitCatalogMuscle[]
): MuscleTargetSpec[] {
  const specs: MuscleTargetSpec[] = [];
  for (const m of muscles) {
    const groups = TALKTOFIT_TO_ZANATOMY_GROUPS[m.name];
    if (!groups) continue;
    const baseIntensity = Math.max(0.35, Math.min(1.0, m.share));
    for (let i = 0; i < groups.length; i++) {
      specs.push({
        group: groups[i],
        intensity: i === 0 ? baseIntensity : baseIntensity * 0.85,
        side: 'both',
        role: 'active',
      });
    }
  }
  return specs;
}

const ZERO_ANGLES: AnatomicalAngles = { flexion: 0, abduction: 0, rotation: 0 };
const _mat = new Matrix4();

function clampJoint(jointId: JointId, a: AnatomicalAngles): AnatomicalAngles {
  const lim = getJointSliderLimits(jointId);
  const clamp = (v: number, [mn, mx]: [number, number]) => Math.max(mn, Math.min(mx, v));
  return {
    flexion: clamp(a.flexion, lim.flexion),
    abduction: clamp(a.abduction, lim.abduction),
    rotation: clamp(a.rotation, lim.rotation),
  };
}

/**
 * Extracts a 17-joint Z-Anatomy PoseMap from a TalktoFit Skin posed at the current frame.
 * Note TalktoFit convention (docs/FORMAT.md):
 *   +Y up, +Z forward, 'L' is negative X (anatomical RIGHT), 'R' is positive X (anatomical LEFT).
 */
export function extractPoseMapFromTalktoFitSkin(
  skin: Skin,
  jointNames: string[],
  prevPose?: PoseMap
): PoseMap {
  const quats: Record<string, Quaternion> = {};
  const d = skin.now;

  for (let i = 0; i < jointNames.length; i++) {
    const o = i * 12;
    _mat.set(
      d[o], d[o + 1], d[o + 2], d[o + 3],
      d[o + 4], d[o + 5], d[o + 6], d[o + 7],
      d[o + 8], d[o + 9], d[o + 10], d[o + 11],
      0, 0, 0, 1
    );
    quats[jointNames[i]] = new Quaternion().setFromRotationMatrix(_mat);
  }

  const pose = createNeutralPose();
  const ref = (j: JointId) => (prevPose ? prevPose[j] : ZERO_ANGLES);
  const rel = (parent: string, child: string): Quaternion | null => {
    const qp = quats[parent];
    const qc = quats[child];
    if (!qp || !qc) return null;
    return qp.clone().invert().multiply(qc);
  };

  // Root Pelvis
  const qPelvis = quats.pelvis ?? quats.spine;
  if (qPelvis) {
    pose.pelvis = clampJoint('pelvis', quaternionToAnatomicalContinuous('pelvis', qPelvis, ref('pelvis')));
  }

  // Spine (split 60% lumbar, 40% thorax)
  const qSpineRel = rel('pelvis', 'spine');
  if (qSpineRel) {
    const sp = quaternionToAnatomicalContinuous('lumbar', qSpineRel, ref('lumbar'));
    pose.lumbar = clampJoint('lumbar', {
      flexion: sp.flexion * 0.6,
      abduction: sp.abduction * 0.6,
      rotation: sp.rotation * 0.6,
    });
    pose.thorax = clampJoint('thorax', {
      flexion: sp.flexion * 0.4,
      abduction: sp.abduction * 0.4,
      rotation: sp.rotation * 0.4,
    });
  }

  // Bilateral limb retargeting (TalktoFit L = anatomical R, TalktoFit R = anatomical L)
  const pairs: Array<{ ttfSide: 'L' | 'R'; zSide: 'R' | 'L' }> = [
    { ttfSide: 'L', zSide: 'R' },
    { ttfSide: 'R', zSide: 'L' },
  ];

  for (const { ttfSide, zSide } of pairs) {
    const shId = `shoulder_${zSide}` as JointId;
    const elId = `elbow_${zSide}` as JointId;
    const wrId = `wrist_${zSide}` as JointId;
    const hiId = `hip_${zSide}` as JointId;
    const knId = `knee_${zSide}` as JointId;
    const anId = `ankle_${zSide}` as JointId;

    const qSh = rel('spine', `upper${ttfSide}`);
    if (qSh) {
      pose[shId] = clampJoint(shId, quaternionToAnatomicalContinuous(shId, qSh, ref(shId)));
    }

    const qEl = rel(`upper${ttfSide}`, `fore0${ttfSide}`);
    if (qEl) {
      const el = quaternionToAnatomicalContinuous(elId, qEl, ref(elId));
      // Hinge elbow: keep anatomical flexion & forearm pronation/supination, suppress valgus noise
      pose[elId] = clampJoint(elId, {
        flexion: Math.max(0, el.flexion),
        abduction: 0,
        rotation: el.rotation,
      });
    }

    const qWr = rel(`fore0${ttfSide}`, `grip${ttfSide}`);
    if (qWr) {
      const wr = quaternionToAnatomicalContinuous(wrId, qWr, ref(wrId));
      pose[wrId] = clampJoint(wrId, {
        flexion: wr.flexion,
        abduction: wr.abduction * 0.5,
        rotation: 0,
      });
    }

    const qHi = rel('pelvis', `thigh${ttfSide}`);
    if (qHi) {
      pose[hiId] = clampJoint(hiId, quaternionToAnatomicalContinuous(hiId, qHi, ref(hiId)));
    }

    const qKn = rel(`thigh${ttfSide}`, `calf${ttfSide}`);
    if (qKn) {
      const kn = quaternionToAnatomicalContinuous(knId, qKn, ref(knId));
      // Hinge knee: keep clean sagittal flexion
      pose[knId] = clampJoint(knId, {
        flexion: Math.max(0, kn.flexion),
        abduction: 0,
        rotation: 0,
      });
    }

    const qAn = rel(`calf${ttfSide}`, `foot${ttfSide}`);
    if (qAn) {
      const an = quaternionToAnatomicalContinuous(anId, qAn, ref(anId));
      pose[anId] = clampJoint(anId, {
        flexion: an.flexion,
        abduction: an.abduction * 0.35,
        rotation: 0,
      });
    }
  }

  return pose;
}

function buildTrajectoryForForm(
  skin: Skin,
  jointNames: string[],
  presetId: string,
  title: string,
  formName: string,
  totalFrames: number,
  sampleCount: number = 18
): ActionTrajectory {
  const keyframes: ActionKeyframe[] = [];
  let prevPose: PoseMap | undefined;
  const maxFrame = Math.max(1, totalFrames - 1);

  for (let i = 0; i < sampleCount; i++) {
    const t = i / (sampleCount - 1);
    const frame = t * maxFrame;
    skin.pose(frame, { [formName]: 1 });
    const pose = extractPoseMapFromTalktoFitSkin(skin, jointNames, prevPose);
    prevPose = pose;
    const label =
      t < 0.2 ? '起始' : t < 0.45 ? '離心／過渡' : t < 0.7 ? '頂峰／底端' : '回程';
    keyframes.push({ t, label, pose });
  }

  return { presetId, title, keyframes };
}

/**
 * Downloads a TalktoFit 3D clip & rig on-demand from CDN and retargets BOTH its good form
 * and all of its mistake forms directly onto our Z-Anatomy 17-joint skeleton!
 */
export async function loadRetargetedTalktoFitExercise(
  item: TalktoFitCatalogItem
): Promise<RetargetedExternalExercise> {
  const clip: Asset<ClipHeader> = await sharedLibrary.clip(item.id, 'male');
  const rig: Asset<RigHeader> = await sharedLibrary.rig(clip.header.rig);
  const skin = new Skin(clip, rig);
  const jointNames = rig.header.joints;
  const totalFrames = item.frames || Math.max(30, clip.floats('depth').length);
  const presetId = `ttf:${item.id}`;

  const goodTrajectory = buildTrajectoryForForm(
    skin,
    jointNames,
    presetId,
    `${item.name}（解剖模擬）`,
    'good',
    totalFrames
  );

  const mistakeTrajectories: Record<string, ActionTrajectory> = {};
  for (const mk of item.mistakes) {
    if (mk.id in clip.header.paths || (clip.header.offsets && mk.id in clip.header.offsets)) {
      mistakeTrajectories[mk.id] = buildTrajectoryForForm(
        skin,
        jointNames,
        presetId,
        `${item.name}（錯誤：${mk.label}）`,
        mk.id,
        totalFrames
      );
    }
  }

  return {
    id: item.id,
    name: item.name,
    muscles: item.muscles,
    muscleTargets: mapTalktoFitMusclesToTargets(item.muscles),
    mistakes: item.mistakes,
    goodTrajectory,
    mistakeTrajectories,
  };
}
