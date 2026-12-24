import { ACTION_TRAJECTORIES } from '../data/actionTrajectories';
import { JOINT_ORDER } from '../data/skeletonConfig';
import type { JointId, JointLoadResult, PoseMap, SpatialForce } from '../types/biomechanics';

/**
 * Canonical functional skeletal muscle groups matching Z-Anatomy GLB meshes.
 *
 * NOTE on Z-Anatomy Trapezius naming (verified via world-Y bounding boxes in anatomy_rigged.glb):
 *  - Ascending_part_of_trapezius_muscle  (Y: 1.406..1.566m) => UPPER trapezius (上斜方肌)
 *  - Transverse_part_of_trapezius_muscle (Y: 1.360..1.442m) => MIDDLE trapezius (中斜方肌)
 *  - Descending_part_of_trapezius_muscle (Y: 1.111..1.405m) => LOWER trapezius (下斜方肌)
 */
export type MuscleGroupId =
  | 'pec_upper'
  | 'pec_mid'
  | 'pec_lower'
  | 'pec_minor'
  | 'coracobrachialis'
  | 'serratus_anterior'
  | 'delt_ant'
  | 'delt_lat'
  | 'delt_post'
  | 'supraspinatus'
  | 'infraspinatus_teres_minor'
  | 'subscapularis'
  | 'latissimus'
  | 'teres_major'
  | 'trap_upper'
  | 'trap_mid'
  | 'trap_lower'
  | 'rhomboids'
  | 'levator_scapulae'
  | 'biceps'
  | 'brachialis'
  | 'brachioradialis'
  | 'triceps_long'
  | 'triceps_lat_med'
  | 'forearm_flexors'
  | 'forearm_extensors'
  | 'rectus_abdominis'
  | 'transversus_abdominis'
  | 'quadratus_lumborum'
  | 'erector_spinae'
  | 'neck_extensors'
  | 'neck_flexors_lateral'
  | 'glute_max'
  | 'glute_med_min'
  | 'hip_stabilizers'
  | 'iliopsoas'
  | 'rectus_femoris'
  | 'quads_vasti'
  | 'sartorius'
  | 'adductors'
  | 'hamstrings'
  | 'gastrocnemius'
  | 'soleus'
  | 'tibialis_anterior'
  | 'tibialis_posterior'
  | 'fibularis';

export type MuscleSide = 'L' | 'R' | 'C';
export type ActivationRole = 'active' | 'eccentric' | 'stretch' | 'overload';

export interface MuscleClassification {
  groupId: MuscleGroupId;
  side: MuscleSide;
  actingJoint: JointId;
}

export interface MuscleTargetSpec {
  group: MuscleGroupId;
  /** 0.25..1.0 recruitment or stretch intensity */
  intensity: number;
  side?: 'both' | 'L' | 'R';
  role?: ActivationRole;
}

export interface PresetMuscleProfile {
  targets: MuscleTargetSpec[];
  /** Joints whose excursion from neutral modulates live intensity during trajectory scrubbing */
  modulationJoints?: JointId[];
  /** Minimum intensity floor at start of trajectory (0.15 for stretches, 0.55 for loaded lifts) */
  phaseFloor?: number;
}

/**
 * Non-skeletal, visceral, connective, facial/throat, pelvic-floor, and tiny intrinsic
 * meshes in Z-Anatomy that should NEVER hijack the heatmap or HUD summary.
 */
const DEBRIS_PATTERNS: RegExp[] = [
  /bursa/i,
  /tendon_sheath/i,
  /retinaculum/i,
  /fascia/i,
  /septum/i,
  /aponeurosis/i,
  /membrane/i,
  /ligament/i,
  /capsule/i,
  /^tendon_of_/i,
  // Pelvic floor & perineum
  /coccygeus/i,
  /pubo-?analis/i,
  /levator_ani/i,
  /sphincter/i,
  /perineal/i,
  /bulbospongiosus/i,
  /ischiocavernosus/i,
  /pyramidalis/i,
  // Facial, jaw, tongue, throat, hyoid, suboccipital micro-muscles
  /digastric/i,
  /glossus/i,
  /hyoid/i,
  /thyroid/i,
  /masseter/i,
  /pterygoid/i,
  /temporalis/i,
  /zygomaticus/i,
  /platysma/i,
  /longus_capitis/i,
  /obliquus_(?:inferior|superior)_capitis/i,
  /rectus_(?:anterior|lateralis|posterior_major|posterior_minor)_capitis/i,
  // Deep spinal/thoracic micro-slips & respiratory
  /diaphragm/i,
  /intercostal/i,
  /transversus_thoracis/i,
  /interspinales/i,
  /intertransversarii/i,
  /levatores_(?:breves|longi)_costarum/i,
  /serratus_posterior/i,
  /subclavius/i,
  // Vestigial & intrinsic foot/hand muscles & tiny deep rotators
  /plantaris/i,
  /popliteus/i,
  /quadratus_plantae/i,
  /abductor_hallucis/i,
  /adductor_hallucis/i,
  /flexor_digitorum_brevis/i,
  /extensor_digitorum_brevis/i,
  /extensor_hallucis_brevis/i,
  /flexor_hallucis_brevis/i,
  /flexor_digiti_minimi/i,
  /opponens_/i,
  /abductor_pollicis_brevis/i,
  /flexor_pollicis_brevis/i,
  /adductor_pollicis/i,
  /lumbrical/i,
  /interossei/i,
  /gemellus/i,
  /quadratus_femoris/i,
];

function stripMeshPrefix(rawName: string): string {
  return rawName
    .toLowerCase()
    .replace(/^(?:bone|muscle)__[a-z0-9_]+__/, '')
    .replace(/^_+/, '');
}

export function isNonSkeletalDebrisMuscle(rawName: string): boolean {
  const stripped = stripMeshPrefix(rawName);
  for (let i = 0; i < DEBRIS_PATTERNS.length; i++) {
    if (DEBRIS_PATTERNS[i].test(stripped)) return true;
  }
  return false;
}

export function detectMeshSide(rawName: string, sideHint?: 'L' | 'R'): MuscleSide {
  if (sideHint === 'L' || sideHint === 'R') return sideHint;
  const nl = rawName.toLowerCase();
  if (nl.includes('.l.') || nl.endsWith('.l') || nl.includes('_l__')) return 'L';
  if (nl.includes('.r.') || nl.endsWith('.r') || nl.includes('_r__')) return 'R';
  return 'C';
}

function sideJoint(base: 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle', side: MuscleSide): JointId {
  return `${base}_${side === 'L' ? 'L' : 'R'}` as JointId;
}

/**
 * Classifies a Z-Anatomy GLB muscle mesh name into its canonical functional group,
 * anatomical side, and primary acting joint. Returns null for debris/non-skeletal meshes.
 */
export function classifyAnatomicalMuscle(
  rawName: string,
  sideHint?: 'L' | 'R'
): MuscleClassification | null {
  if (isNonSkeletalDebrisMuscle(rawName)) return null;

  const s = stripMeshPrefix(rawName);
  const side = detectMeshSide(rawName, sideHint);

  // --- Chest & Anterior Shoulder ---
  if (s.includes('clavicular_head_of_pectoralis_major')) {
    return { groupId: 'pec_upper', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('sternocostal_head_of_pectoralis_major')) {
    return { groupId: 'pec_mid', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('abdominal_part_of_pectoralis_major')) {
    return { groupId: 'pec_lower', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('pectoralis_major')) {
    return { groupId: 'pec_mid', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('pectoralis_minor')) {
    return { groupId: 'pec_minor', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('coracobrachialis')) {
    return { groupId: 'coracobrachialis', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('serratus_anterior')) {
    return { groupId: 'serratus_anterior', side, actingJoint: 'thorax' };
  }

  // --- Deltoids & Rotator Cuff ---
  if (s.includes('clavicular_part_of_deltoid')) {
    return { groupId: 'delt_ant', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('acromial_part_of_deltoid')) {
    return { groupId: 'delt_lat', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('scapular_spinal_part_of_deltoid')) {
    return { groupId: 'delt_post', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('deltoid')) {
    return { groupId: 'delt_lat', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('supraspinatus')) {
    return { groupId: 'supraspinatus', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('infraspinatus') || s.includes('teres_minor')) {
    return { groupId: 'infraspinatus_teres_minor', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('subscapularis')) {
    return { groupId: 'subscapularis', side, actingJoint: sideJoint('shoulder', side) };
  }

  // --- Back & Scapular ---
  if (s.includes('latissimus_dorsi') || s.includes('latissimus')) {
    return { groupId: 'latissimus', side, actingJoint: sideJoint('shoulder', side) };
  }
  if (s.includes('teres_major')) {
    return { groupId: 'teres_major', side, actingJoint: sideJoint('shoulder', side) };
  }
  // Z-Anatomy trapezius Y-verified mapping:
  if (s.includes('ascending_part_of_trapezius')) {
    return { groupId: 'trap_upper', side, actingJoint: 'neck' };
  }
  if (s.includes('transverse_part_of_trapezius')) {
    return { groupId: 'trap_mid', side, actingJoint: 'thorax' };
  }
  if (s.includes('descending_part_of_trapezius')) {
    return { groupId: 'trap_lower', side, actingJoint: 'thorax' };
  }
  if (s.includes('trapezius')) {
    return { groupId: 'trap_mid', side, actingJoint: 'thorax' };
  }
  if (s.includes('rhomboid')) {
    return { groupId: 'rhomboids', side, actingJoint: 'thorax' };
  }
  if (s.includes('levator_scapulae')) {
    return { groupId: 'levator_scapulae', side, actingJoint: 'neck' };
  }

  // --- Upper Arm & Forearm ---
  if (s.includes('biceps_brachii')) {
    return { groupId: 'biceps', side, actingJoint: sideJoint('elbow', side) };
  }
  if (s.includes('brachioradialis')) {
    return { groupId: 'brachioradialis', side, actingJoint: sideJoint('elbow', side) };
  }
  if (s.includes('brachialis')) {
    return { groupId: 'brachialis', side, actingJoint: sideJoint('elbow', side) };
  }
  if (s.includes('long_head_of_triceps')) {
    return { groupId: 'triceps_long', side, actingJoint: sideJoint('elbow', side) };
  }
  if (s.includes('triceps_brachii') || s.includes('triceps') || s.includes('anconeus')) {
    return { groupId: 'triceps_lat_med', side, actingJoint: sideJoint('elbow', side) };
  }
  if (
    s.includes('flexor_carpi') ||
    s.includes('flexor_digitorum_superficialis') ||
    s.includes('flexor_digitorum_profundus') ||
    s.includes('flexor_pollicis_longus') ||
    s.includes('palmaris_longus') ||
    s.includes('pronator_teres') ||
    s.includes('pronator_quadratus')
  ) {
    return { groupId: 'forearm_flexors', side, actingJoint: sideJoint('wrist', side) };
  }
  if (
    s.includes('extensor_carpi') ||
    (s.includes('extensor_digitorum') && !s.includes('longus') && !s.includes('brevis')) ||
    s.includes('extensor_digiti_minimi') ||
    s.includes('extensor_indicis') ||
    s.includes('extensor_pollicis') ||
    s.includes('abductor_pollicis_longus') ||
    s.includes('supinator')
  ) {
    return { groupId: 'forearm_extensors', side, actingJoint: sideJoint('wrist', side) };
  }

  // --- Core, Spine & Neck ---
  if (s.includes('rectus_abdominis')) {
    return { groupId: 'rectus_abdominis', side, actingJoint: 'lumbar' };
  }
  if (s.includes('transversus_abdominis') || s.includes('external_oblique') || s.includes('internal_oblique')) {
    return { groupId: 'transversus_abdominis', side, actingJoint: 'lumbar' };
  }
  if (s.includes('quadratus_lumborum')) {
    return { groupId: 'quadratus_lumborum', side, actingJoint: 'lumbar' };
  }
  if (
    s.includes('iliocostalis_lumborum') ||
    s.includes('iliocostalis_thoracis') ||
    s.includes('longissimus_thoracis') ||
    s.includes('spinalis_thoracis') ||
    s.includes('multifidus_lumborum') ||
    s.includes('multifidus_thoracis') ||
    s.includes('semispinalis_thoracis') ||
    s.includes('erector_spinae')
  ) {
    return { groupId: 'erector_spinae', side, actingJoint: 'lumbar' };
  }
  if (
    s.includes('splenius') ||
    s.includes('iliocostalis_colli') ||
    s.includes('longissimus_colli') ||
    s.includes('longissimus_capitis') ||
    s.includes('spinalis_colli') ||
    s.includes('spinalis_capitis') ||
    s.includes('multifidus_colli') ||
    s.includes('semispinalis_colli')
  ) {
    return { groupId: 'neck_extensors', side, actingJoint: 'neck' };
  }
  if (s.includes('sternocleidomastoid') || s.includes('scalenus') || s.includes('longus_colli')) {
    return { groupId: 'neck_flexors_lateral', side, actingJoint: 'neck' };
  }

  // --- Hip, Thigh & Glutes ---
  if (s.includes('gluteus_maximus')) {
    return { groupId: 'glute_max', side, actingJoint: sideJoint('hip', side) };
  }
  if (s.includes('gluteus_medius') || s.includes('gluteus_minimus')) {
    return { groupId: 'glute_med_min', side, actingJoint: sideJoint('hip', side) };
  }
  if (s.includes('tensor_fasciae_latae') || s.includes('piriformis')) {
    return { groupId: 'hip_stabilizers', side, actingJoint: sideJoint('hip', side) };
  }
  if (s.includes('psoas_major') || s.includes('iliacus') || s.includes('iliopsoas')) {
    return { groupId: 'iliopsoas', side, actingJoint: sideJoint('hip', side) };
  }
  if (s.includes('rectus_femoris')) {
    return { groupId: 'rectus_femoris', side, actingJoint: sideJoint('knee', side) };
  }
  if (s.includes('vastus_') || s.includes('quadriceps')) {
    return { groupId: 'quads_vasti', side, actingJoint: sideJoint('knee', side) };
  }
  if (s.includes('sartorius')) {
    return { groupId: 'sartorius', side, actingJoint: sideJoint('hip', side) };
  }
  if (
    s.includes('adductor_magnus') ||
    s.includes('adductor_longus') ||
    s.includes('adductor_brevis') ||
    s.includes('adductor_minimus') ||
    s.includes('gracilis') ||
    s.includes('pectineus')
  ) {
    return { groupId: 'adductors', side, actingJoint: sideJoint('hip', side) };
  }
  if (
    s.includes('biceps_femoris') ||
    s.includes('semitendinosus') ||
    s.includes('semimembranosus') ||
    s.includes('hamstring')
  ) {
    return { groupId: 'hamstrings', side, actingJoint: sideJoint('hip', side) };
  }

  // --- Lower Leg & Ankle ---
  if (s.includes('gastrocnemius')) {
    return { groupId: 'gastrocnemius', side, actingJoint: sideJoint('ankle', side) };
  }
  if (s.includes('soleus')) {
    return { groupId: 'soleus', side, actingJoint: sideJoint('ankle', side) };
  }
  if (
    s.includes('tibialis_anterior') ||
    s.includes('extensor_digitorum_longus') ||
    s.includes('extensor_hallucis_longus')
  ) {
    return { groupId: 'tibialis_anterior', side, actingJoint: sideJoint('ankle', side) };
  }
  if (
    s.includes('tibialis_posterior') ||
    s.includes('flexor_digitorum_longus') ||
    s.includes('flexor_hallucis_longus')
  ) {
    return { groupId: 'tibialis_posterior', side, actingJoint: sideJoint('ankle', side) };
  }
  if (s.includes('fibularis')) {
    return { groupId: 'fibularis', side, actingJoint: sideJoint('ankle', side) };
  }

  return null;
}

/**
 * Biomechanically validated activation profiles for ALL 64 presets.
 * Side assignments ('L' vs 'R') are verified against exact world kinematics of each preset.
 */
export const PRESET_MUSCLE_PROFILES: Record<string, PresetMuscleProfile> = {
  // === Base 4 Presets ===
  neutral_standing: {
    targets: [],
  },
  knee_lateral_impact: {
    targets: [
      { group: 'quads_vasti', intensity: 0.85, side: 'R', role: 'active' },
      { group: 'glute_med_min', intensity: 0.8, side: 'R', role: 'active' },
      { group: 'adductors', intensity: 0.78, side: 'R', role: 'overload' },
      { group: 'hamstrings', intensity: 0.55, side: 'R', role: 'active' },
    ],
    modulationJoints: ['knee_R'],
    phaseFloor: 0.75,
  },
  rounded_twisted_lift: {
    targets: [
      { group: 'erector_spinae', intensity: 0.95, side: 'both', role: 'overload' },
      { group: 'transversus_abdominis', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'hamstrings', intensity: 0.65, side: 'both', role: 'eccentric' },
      { group: 'biceps', intensity: 0.5, side: 'both', role: 'active' },
    ],
    modulationJoints: ['lumbar', 'thorax'],
    phaseFloor: 0.7,
  },
  shoulder_impingement_press: {
    targets: [
      { group: 'supraspinatus', intensity: 0.95, side: 'both', role: 'overload' },
      { group: 'delt_lat', intensity: 0.88, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.78, side: 'both', role: 'active' },
      { group: 'trap_upper', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.55, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_L', 'shoulder_R'],
    phaseFloor: 0.65,
  },

  // === Strength 1–15 ===
  barbell_squat_bottom: {
    targets: [
      { group: 'quads_vasti', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'rectus_femoris', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.95, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'adductors', intensity: 0.58, side: 'both', role: 'active' },
      { group: 'hamstrings', intensity: 0.45, side: 'both', role: 'active' },
    ],
    modulationJoints: ['knee_L', 'knee_R', 'hip_L', 'hip_R'],
    phaseFloor: 0.45,
  },
  sumo_deadlift_start: {
    targets: [
      { group: 'adductors', intensity: 0.98, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.95, side: 'both', role: 'active' },
      { group: 'quads_vasti', intensity: 0.84, side: 'both', role: 'active' },
      { group: 'hamstrings', intensity: 0.75, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.78, side: 'both', role: 'active' },
      { group: 'trap_upper', intensity: 0.52, side: 'both', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.5, side: 'both', role: 'active' },
    ],
    modulationJoints: ['hip_L', 'hip_R', 'knee_L', 'knee_R'],
    phaseFloor: 0.55,
  },
  romanian_deadlift: {
    targets: [
      { group: 'hamstrings', intensity: 0.96, side: 'both', role: 'eccentric' },
      { group: 'glute_max', intensity: 0.94, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.85, side: 'both', role: 'active' },
      { group: 'latissimus', intensity: 0.45, side: 'both', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.48, side: 'both', role: 'active' },
    ],
    modulationJoints: ['pelvis', 'hip_L', 'hip_R'],
    phaseFloor: 0.45,
  },
  flat_bench_press_bottom: {
    targets: [
      { group: 'pec_mid', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'pec_upper', intensity: 0.78, side: 'both', role: 'active' },
      { group: 'pec_lower', intensity: 0.82, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'triceps_long', intensity: 0.56, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.65,
  },
  incline_dumbbell_press_bottom: {
    targets: [
      { group: 'pec_upper', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'pec_mid', intensity: 0.76, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.84, side: 'both', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.66, side: 'both', role: 'active' },
      { group: 'triceps_long', intensity: 0.54, side: 'both', role: 'active' },
      { group: 'serratus_anterior', intensity: 0.4, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.65,
  },
  standing_overhead_press: {
    targets: [
      { group: 'delt_ant', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'delt_lat', intensity: 0.88, side: 'both', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.84, side: 'both', role: 'active' },
      { group: 'triceps_long', intensity: 0.7, side: 'both', role: 'active' },
      { group: 'trap_upper', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'pec_upper', intensity: 0.54, side: 'both', role: 'active' },
      { group: 'serratus_anterior', intensity: 0.5, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_L', 'shoulder_R', 'elbow_L', 'elbow_R'],
    phaseFloor: 0.55,
  },
  dumbbell_lateral_raise_top: {
    targets: [
      { group: 'delt_lat', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'supraspinatus', intensity: 0.82, side: 'both', role: 'active' },
      { group: 'trap_upper', intensity: 0.66, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.45, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_L', 'shoulder_R'],
    phaseFloor: 0.35,
  },
  bent_over_barbell_row: {
    targets: [
      { group: 'latissimus', intensity: 0.98, side: 'both', role: 'active' },
      { group: 'rhomboids', intensity: 0.92, side: 'both', role: 'active' },
      { group: 'trap_mid', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'delt_post', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'teres_major', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'biceps', intensity: 0.58, side: 'both', role: 'active' },
      { group: 'brachialis', intensity: 0.52, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.55,
  },
  pull_up_peak: {
    targets: [
      { group: 'latissimus', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'teres_major', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'biceps', intensity: 0.76, side: 'both', role: 'active' },
      { group: 'brachialis', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'brachioradialis', intensity: 0.64, side: 'both', role: 'active' },
      { group: 'trap_lower', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'rhomboids', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.56, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.55,
  },
  wide_grip_lat_pulldown: {
    targets: [
      { group: 'latissimus', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'trap_lower', intensity: 0.82, side: 'both', role: 'active' },
      { group: 'teres_major', intensity: 0.84, side: 'both', role: 'active' },
      { group: 'rhomboids', intensity: 0.78, side: 'both', role: 'active' },
      { group: 'biceps', intensity: 0.62, side: 'both', role: 'active' },
      { group: 'brachialis', intensity: 0.58, side: 'both', role: 'active' },
      { group: 'delt_post', intensity: 0.48, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.55,
  },
  dumbbell_bicep_curl_peak: {
    targets: [
      { group: 'biceps', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'brachialis', intensity: 0.88, side: 'both', role: 'active' },
      { group: 'brachioradialis', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.45, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R'],
    phaseFloor: 0.4,
  },
  overhead_tricep_extension_bottom: {
    targets: [
      { group: 'triceps_long', intensity: 0.96, side: 'both', role: 'eccentric' },
      { group: 'triceps_lat_med', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.4, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.55,
  },
  bulgarian_split_squat_bottom: {
    // Left leg is planted front working leg; right leg is rear elevated leg
    targets: [
      { group: 'quads_vasti', intensity: 1.0, side: 'L', role: 'active' },
      { group: 'rectus_femoris', intensity: 0.9, side: 'L', role: 'active' },
      { group: 'glute_max', intensity: 0.95, side: 'L', role: 'active' },
      { group: 'glute_med_min', intensity: 0.72, side: 'L', role: 'active' },
      { group: 'hamstrings', intensity: 0.48, side: 'L', role: 'active' },
      { group: 'iliopsoas', intensity: 0.86, side: 'R', role: 'stretch' },
      { group: 'rectus_femoris', intensity: 0.72, side: 'R', role: 'stretch' },
    ],
    modulationJoints: ['knee_L', 'hip_L'],
    phaseFloor: 0.45,
  },
  single_arm_dumbbell_row: {
    // Right arm pulls; left hand braces on bench
    targets: [
      { group: 'latissimus', intensity: 1.0, side: 'R', role: 'active' },
      { group: 'rhomboids', intensity: 0.88, side: 'R', role: 'active' },
      { group: 'trap_mid', intensity: 0.82, side: 'R', role: 'active' },
      { group: 'delt_post', intensity: 0.8, side: 'R', role: 'active' },
      { group: 'teres_major', intensity: 0.76, side: 'R', role: 'active' },
      { group: 'biceps', intensity: 0.62, side: 'R', role: 'active' },
      { group: 'brachialis', intensity: 0.54, side: 'R', role: 'active' },
      { group: 'erector_spinae', intensity: 0.48, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_R', 'shoulder_R'],
    phaseFloor: 0.5,
  },
  farmers_walk: {
    targets: [
      { group: 'trap_upper', intensity: 0.98, side: 'both', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.94, side: 'both', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'quadratus_lumborum', intensity: 0.7, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.62, side: 'both', role: 'active' },
      { group: 'glute_med_min', intensity: 0.5, side: 'both', role: 'active' },
    ],
    modulationJoints: ['hip_L', 'hip_R'],
    phaseFloor: 0.8,
  },

  // === Strength 51–60 ===
  conventional_deadlift_start: {
    targets: [
      { group: 'erector_spinae', intensity: 0.98, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.96, side: 'both', role: 'active' },
      { group: 'hamstrings', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'quads_vasti', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'latissimus', intensity: 0.56, side: 'both', role: 'active' },
      { group: 'trap_upper', intensity: 0.58, side: 'both', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.56, side: 'both', role: 'active' },
    ],
    modulationJoints: ['pelvis', 'hip_L', 'hip_R', 'knee_L', 'knee_R'],
    phaseFloor: 0.55,
  },
  barbell_front_squat_bottom: {
    targets: [
      { group: 'quads_vasti', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'rectus_femoris', intensity: 0.92, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.86, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.82, side: 'both', role: 'active' },
      { group: 'rectus_abdominis', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.7, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.45, side: 'both', role: 'active' },
    ],
    modulationJoints: ['knee_L', 'knee_R', 'hip_L', 'hip_R'],
    phaseFloor: 0.45,
  },
  barbell_hip_thrust_peak: {
    targets: [
      { group: 'glute_max', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'hamstrings', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.55, side: 'both', role: 'active' },
      { group: 'glute_med_min', intensity: 0.52, side: 'both', role: 'active' },
    ],
    modulationJoints: ['pelvis', 'knee_L', 'knee_R'],
    phaseFloor: 0.55,
  },
  seated_cable_row_peak: {
    targets: [
      { group: 'trap_mid', intensity: 0.98, side: 'both', role: 'active' },
      { group: 'rhomboids', intensity: 0.95, side: 'both', role: 'active' },
      { group: 'latissimus', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'delt_post', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'teres_major', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'biceps', intensity: 0.6, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.48, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.5,
  },
  cable_face_pull_peak: {
    targets: [
      { group: 'delt_post', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'infraspinatus_teres_minor', intensity: 0.94, side: 'both', role: 'active' },
      { group: 'trap_mid', intensity: 0.82, side: 'both', role: 'active' },
      { group: 'rhomboids', intensity: 0.78, side: 'both', role: 'active' },
      { group: 'trap_lower', intensity: 0.56, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_L', 'shoulder_R', 'elbow_L', 'elbow_R'],
    phaseFloor: 0.45,
  },
  parallel_bar_dip_bottom: {
    targets: [
      { group: 'pec_lower', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'pec_mid', intensity: 0.88, side: 'both', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'triceps_long', intensity: 0.76, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.76, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.6,
  },
  dumbbell_chest_fly_bottom: {
    targets: [
      { group: 'pec_mid', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'pec_upper', intensity: 0.82, side: 'both', role: 'active' },
      { group: 'pec_lower', intensity: 0.78, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.7, side: 'both', role: 'active' },
      { group: 'coracobrachialis', intensity: 0.66, side: 'both', role: 'active' },
      { group: 'biceps', intensity: 0.4, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_L', 'shoulder_R'],
    phaseFloor: 0.6,
  },
  hammer_curl_peak: {
    targets: [
      { group: 'brachioradialis', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'brachialis', intensity: 0.95, side: 'both', role: 'active' },
      { group: 'biceps', intensity: 0.76, side: 'both', role: 'active' },
      { group: 'forearm_extensors', intensity: 0.46, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R'],
    phaseFloor: 0.4,
  },
  tricep_rope_pushdown_lockout: {
    targets: [
      { group: 'triceps_lat_med', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'triceps_long', intensity: 0.72, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R'],
    phaseFloor: 0.55,
  },
  standing_calf_raise_peak: {
    targets: [
      { group: 'gastrocnemius', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'soleus', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'tibialis_posterior', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'fibularis', intensity: 0.46, side: 'both', role: 'active' },
    ],
    modulationJoints: ['ankle_L', 'ankle_R'],
    phaseFloor: 0.4,
  },

  // === Bodyweight 16–23 ===
  push_up_bottom: {
    targets: [
      { group: 'pec_mid', intensity: 0.98, side: 'both', role: 'active' },
      { group: 'pec_upper', intensity: 0.76, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.8, side: 'both', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'rectus_abdominis', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.58, side: 'both', role: 'active' },
      { group: 'serratus_anterior', intensity: 0.6, side: 'both', role: 'active' },
    ],
    modulationJoints: ['elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.6,
  },
  standard_plank: {
    targets: [
      { group: 'transversus_abdominis', intensity: 0.98, side: 'both', role: 'active' },
      { group: 'rectus_abdominis', intensity: 0.94, side: 'both', role: 'active' },
      { group: 'serratus_anterior', intensity: 0.76, side: 'both', role: 'active' },
      { group: 'quads_vasti', intensity: 0.48, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.5, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.45, side: 'both', role: 'active' },
    ],
    modulationJoints: ['pelvis'],
    phaseFloor: 0.85,
  },
  side_plank: {
    // Right forearm is on the floor (pelvis ab = -82); right lateral chain holds body up
    targets: [
      { group: 'transversus_abdominis', intensity: 0.98, side: 'R', role: 'active' },
      { group: 'quadratus_lumborum', intensity: 0.96, side: 'R', role: 'active' },
      { group: 'glute_med_min', intensity: 0.88, side: 'R', role: 'active' },
      { group: 'delt_lat', intensity: 0.68, side: 'R', role: 'active' },
      { group: 'serratus_anterior', intensity: 0.62, side: 'R', role: 'active' },
    ],
    modulationJoints: ['pelvis'],
    phaseFloor: 0.85,
  },
  glute_bridge_peak: {
    targets: [
      { group: 'glute_max', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'hamstrings', intensity: 0.78, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.64, side: 'both', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.46, side: 'both', role: 'active' },
    ],
    modulationJoints: ['pelvis', 'hip_L', 'hip_R'],
    phaseFloor: 0.55,
  },
  forward_lunge_bottom: {
    // Right leg is front working leg; left leg is rear leg
    targets: [
      { group: 'quads_vasti', intensity: 1.0, side: 'R', role: 'active' },
      { group: 'rectus_femoris', intensity: 0.9, side: 'R', role: 'active' },
      { group: 'glute_max', intensity: 0.94, side: 'R', role: 'active' },
      { group: 'soleus', intensity: 0.7, side: 'both', role: 'active' },
      { group: 'glute_med_min', intensity: 0.62, side: 'R', role: 'active' },
      { group: 'iliopsoas', intensity: 0.82, side: 'L', role: 'stretch' },
    ],
    modulationJoints: ['knee_R', 'hip_R'],
    phaseFloor: 0.45,
  },
  russian_twist: {
    targets: [
      { group: 'transversus_abdominis', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'rectus_abdominis', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'iliopsoas', intensity: 0.76, side: 'both', role: 'active' },
      { group: 'quadratus_lumborum', intensity: 0.65, side: 'both', role: 'active' },
    ],
    modulationJoints: ['lumbar', 'thorax'],
    phaseFloor: 0.65,
  },
  superman_back_extension: {
    targets: [
      { group: 'erector_spinae', intensity: 1.0, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'delt_post', intensity: 0.78, side: 'both', role: 'active' },
      { group: 'trap_lower', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'hamstrings', intensity: 0.56, side: 'both', role: 'active' },
    ],
    modulationJoints: ['lumbar', 'hip_L', 'hip_R'],
    phaseFloor: 0.5,
  },
  single_leg_rdl_balance: {
    // Right leg is standing stance leg; left leg is extended back
    targets: [
      { group: 'hamstrings', intensity: 0.96, side: 'R', role: 'eccentric' },
      { group: 'glute_max', intensity: 0.95, side: 'R', role: 'active' },
      { group: 'glute_med_min', intensity: 0.9, side: 'R', role: 'active' },
      { group: 'erector_spinae', intensity: 0.66, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.45, side: 'L', role: 'active' },
    ],
    modulationJoints: ['pelvis', 'hip_L'],
    phaseFloor: 0.45,
  },

  // === Sports 24–33 ===
  baseball_pitch_cocking: {
    // Right throwing arm in extreme external rotation cocking
    targets: [
      { group: 'subscapularis', intensity: 0.96, side: 'R', role: 'eccentric' },
      { group: 'pec_mid', intensity: 0.88, side: 'R', role: 'eccentric' },
      { group: 'latissimus', intensity: 0.84, side: 'R', role: 'eccentric' },
      { group: 'infraspinatus_teres_minor', intensity: 0.92, side: 'R', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.72, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.56, side: 'R', role: 'active' },
    ],
    modulationJoints: ['shoulder_R', 'lumbar'],
    phaseFloor: 0.5,
  },
  badminton_jump_smash: {
    // Right smash arm overhead
    targets: [
      { group: 'latissimus', intensity: 0.98, side: 'R', role: 'active' },
      { group: 'delt_ant', intensity: 0.9, side: 'R', role: 'active' },
      { group: 'pec_mid', intensity: 0.82, side: 'R', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.78, side: 'R', role: 'active' },
      { group: 'triceps_long', intensity: 0.72, side: 'R', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.8, side: 'both', role: 'active' },
      { group: 'rectus_abdominis', intensity: 0.7, side: 'both', role: 'active' },
      { group: 'gastrocnemius', intensity: 0.58, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_R', 'lumbar'],
    phaseFloor: 0.5,
  },
  tennis_forehand_swing: {
    // Right swinging arm + trunk rotation
    targets: [
      { group: 'pec_mid', intensity: 0.98, side: 'R', role: 'active' },
      { group: 'delt_ant', intensity: 0.9, side: 'R', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'serratus_anterior', intensity: 0.72, side: 'R', role: 'active' },
      { group: 'subscapularis', intensity: 0.68, side: 'R', role: 'active' },
      { group: 'rectus_abdominis', intensity: 0.64, side: 'both', role: 'active' },
      { group: 'quads_vasti', intensity: 0.48, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_R', 'lumbar', 'thorax'],
    phaseFloor: 0.5,
  },
  basketball_jump_shot: {
    // Right shooting arm with wrist flexion follow-through
    targets: [
      { group: 'delt_ant', intensity: 0.94, side: 'R', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.96, side: 'R', role: 'active' },
      { group: 'triceps_long', intensity: 0.78, side: 'R', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.9, side: 'R', role: 'active' },
      { group: 'gastrocnemius', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'quads_vasti', intensity: 0.6, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_R', 'elbow_R', 'wrist_R'],
    phaseFloor: 0.5,
  },
  soccer_kick_windup: {
    // Right kicking leg wound back (eccentric pre-stretch); left leg stance stabilizer
    targets: [
      { group: 'rectus_femoris', intensity: 0.96, side: 'R', role: 'eccentric' },
      { group: 'iliopsoas', intensity: 0.92, side: 'R', role: 'eccentric' },
      { group: 'quads_vasti', intensity: 0.84, side: 'R', role: 'eccentric' },
      { group: 'glute_med_min', intensity: 0.88, side: 'L', role: 'active' },
      { group: 'glute_max', intensity: 0.72, side: 'L', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.58, side: 'both', role: 'active' },
    ],
    modulationJoints: ['hip_R', 'knee_R'],
    phaseFloor: 0.45,
  },
  sprint_drive_phase: {
    // Right knee drives forward (hip flexors); left rear leg pushes off (glute + calf)
    targets: [
      { group: 'iliopsoas', intensity: 0.96, side: 'R', role: 'active' },
      { group: 'rectus_femoris', intensity: 0.82, side: 'R', role: 'active' },
      { group: 'glute_max', intensity: 0.98, side: 'L', role: 'active' },
      { group: 'gastrocnemius', intensity: 0.94, side: 'L', role: 'active' },
      { group: 'soleus', intensity: 0.82, side: 'L', role: 'active' },
      { group: 'hamstrings', intensity: 0.76, side: 'L', role: 'active' },
    ],
    modulationJoints: ['hip_R', 'hip_L', 'ankle_L'],
    phaseFloor: 0.55,
  },
  volleyball_block_jump: {
    targets: [
      { group: 'serratus_anterior', intensity: 0.96, side: 'both', role: 'active' },
      { group: 'delt_ant', intensity: 0.94, side: 'both', role: 'active' },
      { group: 'delt_lat', intensity: 0.76, side: 'both', role: 'active' },
      { group: 'quads_vasti', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'gastrocnemius', intensity: 0.84, side: 'both', role: 'active' },
      { group: 'rectus_abdominis', intensity: 0.56, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_L', 'shoulder_R', 'ankle_L', 'ankle_R'],
    phaseFloor: 0.55,
  },
  golf_downswing_impact: {
    targets: [
      { group: 'transversus_abdominis', intensity: 0.98, side: 'both', role: 'active' },
      { group: 'latissimus', intensity: 0.92, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.92, side: 'both', role: 'active' },
      { group: 'pec_mid', intensity: 0.7, side: 'R', role: 'active' },
      { group: 'quadratus_lumborum', intensity: 0.68, side: 'both', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.52, side: 'both', role: 'active' },
    ],
    modulationJoints: ['lumbar', 'thorax'],
    phaseFloor: 0.55,
  },
  boxing_right_cross: {
    // Right punching arm + trunk twist
    targets: [
      { group: 'serratus_anterior', intensity: 1.0, side: 'R', role: 'active' },
      { group: 'delt_ant', intensity: 0.96, side: 'R', role: 'active' },
      { group: 'triceps_lat_med', intensity: 0.94, side: 'R', role: 'active' },
      { group: 'triceps_long', intensity: 0.78, side: 'R', role: 'active' },
      { group: 'pec_mid', intensity: 0.76, side: 'R', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.8, side: 'both', role: 'active' },
      { group: 'glute_max', intensity: 0.58, side: 'R', role: 'active' },
    ],
    modulationJoints: ['shoulder_R', 'lumbar', 'thorax'],
    phaseFloor: 0.5,
  },
  freestyle_swim_catch: {
    // Right high-elbow catch pull
    targets: [
      { group: 'latissimus', intensity: 1.0, side: 'R', role: 'active' },
      { group: 'pec_mid', intensity: 0.92, side: 'R', role: 'active' },
      { group: 'subscapularis', intensity: 0.9, side: 'R', role: 'active' },
      { group: 'teres_major', intensity: 0.8, side: 'R', role: 'active' },
      { group: 'serratus_anterior', intensity: 0.64, side: 'R', role: 'active' },
    ],
    modulationJoints: ['shoulder_R', 'elbow_R'],
    phaseFloor: 0.55,
  },

  // === Mobility / Stretch 34–42 ===
  standing_forward_fold: {
    targets: [
      { group: 'hamstrings', intensity: 1.0, side: 'both', role: 'stretch' },
      { group: 'erector_spinae', intensity: 0.84, side: 'both', role: 'stretch' },
      { group: 'gastrocnemius', intensity: 0.72, side: 'both', role: 'stretch' },
    ],
    modulationJoints: ['pelvis', 'lumbar', 'hip_L', 'hip_R'],
    phaseFloor: 0.15,
  },
  kneeling_hip_flexor_stretch: {
    // Left foot in front; right leg kneeling behind in hip extension
    targets: [
      { group: 'iliopsoas', intensity: 1.0, side: 'R', role: 'stretch' },
      { group: 'rectus_femoris', intensity: 0.92, side: 'R', role: 'stretch' },
      { group: 'glute_max', intensity: 0.45, side: 'R', role: 'active' },
    ],
    modulationJoints: ['hip_R', 'knee_R'],
    phaseFloor: 0.18,
  },
  doorway_pec_stretch: {
    targets: [
      { group: 'pec_mid', intensity: 1.0, side: 'both', role: 'stretch' },
      { group: 'pec_upper', intensity: 0.92, side: 'both', role: 'stretch' },
      { group: 'pec_lower', intensity: 0.82, side: 'both', role: 'stretch' },
      { group: 'pec_minor', intensity: 0.95, side: 'both', role: 'stretch' },
      { group: 'delt_ant', intensity: 0.78, side: 'both', role: 'stretch' },
    ],
    modulationJoints: ['shoulder_L', 'shoulder_R'],
    phaseFloor: 0.15,
  },
  cobra_pose: {
    targets: [
      { group: 'rectus_abdominis', intensity: 1.0, side: 'both', role: 'stretch' },
      { group: 'iliopsoas', intensity: 0.84, side: 'both', role: 'stretch' },
      { group: 'pec_mid', intensity: 0.72, side: 'both', role: 'stretch' },
      { group: 'triceps_lat_med', intensity: 0.5, side: 'both', role: 'active' },
    ],
    modulationJoints: ['lumbar', 'thorax'],
    phaseFloor: 0.2,
  },
  childs_pose: {
    targets: [
      { group: 'latissimus', intensity: 1.0, side: 'both', role: 'stretch' },
      { group: 'erector_spinae', intensity: 0.92, side: 'both', role: 'stretch' },
      { group: 'glute_max', intensity: 0.82, side: 'both', role: 'stretch' },
      { group: 'teres_major', intensity: 0.76, side: 'both', role: 'stretch' },
    ],
    modulationJoints: ['shoulder_L', 'shoulder_R', 'hip_L', 'hip_R'],
    phaseFloor: 0.15,
  },
  warrior_two: {
    // Right leg front bent, left leg back straight, both arms abducted 90°
    targets: [
      { group: 'quads_vasti', intensity: 0.96, side: 'R', role: 'active' },
      { group: 'rectus_femoris', intensity: 0.82, side: 'R', role: 'active' },
      { group: 'glute_max', intensity: 0.76, side: 'R', role: 'active' },
      { group: 'delt_lat', intensity: 0.86, side: 'both', role: 'active' },
      { group: 'adductors', intensity: 0.9, side: 'both', role: 'stretch' },
    ],
    modulationJoints: ['knee_R', 'hip_R', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.35,
  },
  asian_deep_squat: {
    targets: [
      { group: 'soleus', intensity: 0.96, side: 'both', role: 'stretch' },
      { group: 'gastrocnemius', intensity: 0.78, side: 'both', role: 'stretch' },
      { group: 'glute_max', intensity: 0.84, side: 'both', role: 'stretch' },
      { group: 'tibialis_anterior', intensity: 0.86, side: 'both', role: 'active' },
      { group: 'quads_vasti', intensity: 0.62, side: 'both', role: 'active' },
    ],
    modulationJoints: ['ankle_L', 'ankle_R', 'knee_L', 'knee_R'],
    phaseFloor: 0.25,
  },
  neck_lateral_stretch: {
    // Head laterally flexed toward right (-X), stretching LEFT upper trap / levator / SCM
    targets: [
      { group: 'trap_upper', intensity: 1.0, side: 'L', role: 'stretch' },
      { group: 'levator_scapulae', intensity: 0.94, side: 'L', role: 'stretch' },
      { group: 'neck_flexors_lateral', intensity: 0.82, side: 'L', role: 'stretch' },
    ],
    modulationJoints: ['neck'],
    phaseFloor: 0.15,
  },
  overhead_lat_side_bend: {
    // Right arm raised overhead (f:168 -> stretches R lat/teres); trunk bends right (-X -> stretches L lateral trunk)
    targets: [
      { group: 'latissimus', intensity: 1.0, side: 'R', role: 'stretch' },
      { group: 'teres_major', intensity: 0.8, side: 'R', role: 'stretch' },
      { group: 'transversus_abdominis', intensity: 0.88, side: 'L', role: 'stretch' },
      { group: 'quadratus_lumborum', intensity: 0.86, side: 'L', role: 'stretch' },
    ],
    modulationJoints: ['shoulder_R', 'lumbar', 'thorax'],
    phaseFloor: 0.15,
  },

  // === Ergonomics & Injury 43–50 ===
  text_neck_phone: {
    targets: [
      { group: 'neck_extensors', intensity: 0.98, side: 'both', role: 'eccentric' },
      { group: 'trap_upper', intensity: 0.88, side: 'both', role: 'eccentric' },
      { group: 'levator_scapulae', intensity: 0.78, side: 'both', role: 'eccentric' },
      { group: 'neck_flexors_lateral', intensity: 0.62, side: 'both', role: 'active' },
    ],
    modulationJoints: ['neck', 'thorax'],
    phaseFloor: 0.25,
  },
  single_hand_heavy_carry: {
    // Heavy load in right hand: R upper trap & grip carry load; L QL & lateral core resist right side-bend
    targets: [
      { group: 'quadratus_lumborum', intensity: 0.98, side: 'L', role: 'active' },
      { group: 'transversus_abdominis', intensity: 0.92, side: 'L', role: 'active' },
      { group: 'trap_upper', intensity: 0.95, side: 'R', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.8, side: 'R', role: 'active' },
      { group: 'glute_med_min', intensity: 0.64, side: 'L', role: 'active' },
    ],
    modulationJoints: ['lumbar', 'thorax'],
    phaseFloor: 0.65,
  },
  anterior_pelvic_tilt_standing: {
    targets: [
      { group: 'iliopsoas', intensity: 0.96, side: 'both', role: 'active' },
      { group: 'erector_spinae', intensity: 0.94, side: 'both', role: 'active' },
      { group: 'rectus_femoris', intensity: 0.82, side: 'both', role: 'active' },
      { group: 'rectus_abdominis', intensity: 0.64, side: 'both', role: 'stretch' },
      { group: 'hamstrings', intensity: 0.56, side: 'both', role: 'stretch' },
    ],
    modulationJoints: ['pelvis', 'lumbar'],
    phaseFloor: 0.35,
  },
  overhead_reach_shelf: {
    // Right arm reaching high overhead
    targets: [
      { group: 'supraspinatus', intensity: 0.94, side: 'R', role: 'active' },
      { group: 'delt_ant', intensity: 0.92, side: 'R', role: 'active' },
      { group: 'trap_upper', intensity: 0.74, side: 'R', role: 'active' },
      { group: 'serratus_anterior', intensity: 0.66, side: 'R', role: 'active' },
      { group: 'erector_spinae', intensity: 0.7, side: 'both', role: 'active' },
    ],
    modulationJoints: ['shoulder_R', 'lumbar'],
    phaseFloor: 0.35,
  },
  bent_over_child_lift: {
    targets: [
      { group: 'erector_spinae', intensity: 0.95, side: 'both', role: 'overload' },
      { group: 'glute_max', intensity: 0.8, side: 'both', role: 'active' },
      { group: 'hamstrings', intensity: 0.72, side: 'both', role: 'eccentric' },
      { group: 'biceps', intensity: 0.74, side: 'both', role: 'active' },
      { group: 'forearm_flexors', intensity: 0.52, side: 'both', role: 'active' },
    ],
    modulationJoints: ['lumbar', 'pelvis'],
    phaseFloor: 0.45,
  },
  desk_slouch_rounded_shoulders: {
    targets: [
      { group: 'pec_minor', intensity: 0.96, side: 'both', role: 'active' },
      { group: 'trap_upper', intensity: 0.9, side: 'both', role: 'active' },
      { group: 'neck_extensors', intensity: 0.92, side: 'both', role: 'eccentric' },
      { group: 'rhomboids', intensity: 0.74, side: 'both', role: 'stretch' },
      { group: 'trap_mid', intensity: 0.7, side: 'both', role: 'stretch' },
    ],
    modulationJoints: ['neck', 'thorax', 'shoulder_L', 'shoulder_R'],
    phaseFloor: 0.35,
  },
  foosh_wrist_impact: {
    // Right outstretched arm wrist hyper-dorsiflexion impact
    targets: [
      { group: 'forearm_flexors', intensity: 0.98, side: 'R', role: 'overload' },
      { group: 'triceps_lat_med', intensity: 0.88, side: 'R', role: 'active' },
      { group: 'delt_ant', intensity: 0.8, side: 'R', role: 'active' },
    ],
    modulationJoints: ['wrist_R', 'shoulder_R'],
    phaseFloor: 0.6,
  },
  ankle_inversion_sprain: {
    // Right ankle forced inversion sprain -> fibularis overstretched / eccentric overload
    targets: [
      { group: 'fibularis', intensity: 0.98, side: 'R', role: 'overload' },
      { group: 'tibialis_anterior', intensity: 0.65, side: 'R', role: 'stretch' },
    ],
    modulationJoints: ['ankle_R'],
    phaseFloor: 0.65,
  },
};

function roleAndIntensityToMetric(role: ActivationRole, intensity: number): number {
  const clamped = Math.max(0, Math.min(1.25, intensity));
  if (clamped < 0.08) return 0;
  switch (role) {
    case 'active':
      // Negative metric => Amber Gold (#f59e0b) -> Bright Orange-Red (#ea580c)
      return -(0.04 + Math.min(1, clamped) * 0.24);
    case 'eccentric':
      // Positive metric => Bright Cyan (#06b6d4) -> Electric Blue (#2563eb)
      return 0.05 + Math.min(1, clamped) * 0.23;
    case 'stretch':
      // Positive metric => Bright Cyan (#06b6d4) -> Electric Blue (#2563eb)
      return 0.05 + Math.min(1, clamped) * 0.23;
    case 'overload':
      // > 0.30 => Electric Blue -> Pulsing Warning Magenta (#db2777)
      return 0.26 + Math.min(1.2, clamped) * 0.12;
  }
}

const JOINT_EXCURSION_REF_DEG: Record<JointId, number> = {
  pelvis: 40,
  lumbar: 20,
  thorax: 18,
  neck: 24,
  head: 20,
  shoulder_L: 55,
  shoulder_R: 55,
  elbow_L: 60,
  elbow_R: 60,
  wrist_L: 35,
  wrist_R: 35,
  hip_L: 45,
  hip_R: 45,
  knee_L: 60,
  knee_R: 60,
  ankle_L: 22,
  ankle_R: 22,
};

function computeJointExcursionNorm(pose: PoseMap, joints: JointId[] | undefined): number {
  if (!joints || joints.length === 0) return 1.0;
  let sumNorm = 0;
  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const a = pose[j];
    if (!a) continue;
    const deg = Math.abs(a.flexion) + Math.abs(a.abduction) + Math.abs(a.rotation) * 0.5;
    const ref = JOINT_EXCURSION_REF_DEG[j] ?? 45;
    sumNorm += Math.min(1, deg / ref);
  }
  return Math.max(0, Math.min(1, sumNorm / joints.length));
}

function computePresetPhaseProgress(
  presetId: string | null,
  pose: PoseMap,
  modulationJoints: JointId[] | undefined
): number {
  const traj = presetId ? ACTION_TRAJECTORIES[presetId] : undefined;
  if (traj && traj.keyframes.length >= 2) {
    const startPose = traj.keyframes[0].pose;
    const endPose = traj.keyframes[traj.keyframes.length - 1].pose;
    let dot = 0;
    let normSq = 0;
    for (let i = 0; i < JOINT_ORDER.length; i++) {
      const j = JOINT_ORDER[i];
      const s = startPose[j];
      const e = endPose[j];
      const p = pose[j];
      if (!s || !e || !p) continue;
      const df = e.flexion - s.flexion;
      const da = e.abduction - s.abduction;
      const dr = e.rotation - s.rotation;
      dot += (p.flexion - s.flexion) * df + (p.abduction - s.abduction) * da + (p.rotation - s.rotation) * dr;
      normSq += df * df + da * da + dr * dr;
    }
    if (normSq > 1e-3) {
      return Math.max(0, Math.min(1, dot / normSq));
    }
  }
  return computeJointExcursionNorm(pose, modulationJoints);
}

/**
 * Directional signed-torque agonist solver for free / custom poses (when activePresetId === null
 * or when user adds custom spatial forces onto neutral standing).
 */
export function evaluateFreePoseMuscleMetric(
  cls: MuscleClassification,
  geometricStrain: number,
  loads: Record<JointId, JointLoadResult>,
  dynamicLoadFactor: number = 1.0
): number {
  const { groupId, side, actingJoint } = cls;
  const load = loads[actingJoint];
  const loadScale = Math.min(1.3, Math.max(1.0, dynamicLoadFactor));

  let activeDemand = 0;
  if (load) {
    const sag = load.sagittalMomentNm;
    const cor = load.coronalMomentNm;
    const tor = load.torsionMomentNm;

    switch (groupId) {
      // --- Lumbar / Spine ---
      case 'erector_spinae':
        // Positive sagittal moment flexes trunk forward -> erector spinae extends against it
        if (sag > 8) activeDemand = Math.min(1, (sag - 8) / 75);
        break;
      case 'rectus_abdominis':
        if (sag < -8) activeDemand = Math.min(1, (-sag - 8) / 60);
        break;
      case 'transversus_abdominis':
      case 'quadratus_lumborum': {
        // Right lateral bend load (cor > 0) opposed by LEFT QL/obliques; Left load (cor < 0) by RIGHT
        const antiLat = side === 'L' ? Math.max(0, cor - 6) : side === 'R' ? Math.max(0, -cor - 6) : Math.abs(cor);
        const torTerm = Math.max(0, Math.abs(tor) - 8) * 0.7;
        activeDemand = Math.min(1, (antiLat + torTerm) / 45);
        break;
      }

      // --- Neck ---
      case 'neck_extensors':
      case 'trap_upper':
      case 'levator_scapulae':
        if (sag > 2.5) activeDemand = Math.min(1, (sag - 2.5) / 14);
        break;
      case 'neck_flexors_lateral':
        if (sag < -2.5) activeDemand = Math.min(1, (-sag - 2.5) / 14);
        break;

      // --- Shoulder ---
      case 'delt_ant':
      case 'pec_upper':
      case 'coracobrachialis':
        if (sag > 4) activeDemand = Math.min(1, (sag - 4) / 38);
        break;
      case 'delt_lat':
      case 'supraspinatus': {
        // Left arm abducted (+X) gravity creates negative cor; right arm (-X) creates positive cor
        const abdOpposing = side === 'L' ? Math.max(0, -cor - 4) : Math.max(0, cor - 4);
        activeDemand = Math.min(1, abdOpposing / 34);
        break;
      }
      case 'pec_mid':
      case 'pec_lower':
      case 'pec_minor': {
        const addOpposing = side === 'L' ? Math.max(0, cor - 5) : Math.max(0, -cor - 5);
        const sagTerm = Math.max(0, sag - 6) * 0.6;
        activeDemand = Math.min(1, (addOpposing + sagTerm) / 42);
        break;
      }
      case 'latissimus':
      case 'teres_major':
      case 'delt_post':
        if (sag < -4) activeDemand = Math.min(1, (-sag - 4) / 38);
        break;
      case 'infraspinatus_teres_minor':
        if (Math.abs(tor) > 3) activeDemand = Math.min(1, (Math.abs(tor) - 3) / 18);
        break;
      case 'subscapularis':
        if (Math.abs(tor) > 4) activeDemand = Math.min(1, (Math.abs(tor) - 4) / 22);
        break;
      case 'rhomboids':
      case 'trap_mid':
      case 'trap_lower':
      case 'serratus_anterior':
        if (load.bendingMomentNm > 18) activeDemand = Math.min(0.65, (load.bendingMomentNm - 18) / 70);
        break;

      // --- Elbow ---
      case 'biceps':
      case 'brachialis':
      case 'brachioradialis':
        if (sag > 2.5) activeDemand = Math.min(1, (sag - 2.5) / 22);
        break;
      case 'triceps_long':
      case 'triceps_lat_med':
        if (sag < -2.5) activeDemand = Math.min(1, (-sag - 2.5) / 22);
        break;

      // --- Wrist ---
      case 'forearm_flexors':
        if (sag < -1.2) activeDemand = Math.min(1, (-sag - 1.2) / 10);
        break;
      case 'forearm_extensors':
        if (sag > 1.2) activeDemand = Math.min(1, (sag - 1.2) / 10);
        break;

      // --- Hip ---
      case 'glute_max':
      case 'hamstrings':
        if (sag < -10) activeDemand = Math.min(1, (-sag - 10) / 70);
        break;
      case 'iliopsoas':
      case 'sartorius':
        if (sag > 8) activeDemand = Math.min(1, (sag - 8) / 45);
        break;
      case 'glute_med_min':
      case 'hip_stabilizers': {
        const opp = side === 'L' ? Math.max(0, -cor - 8) : Math.max(0, cor - 8);
        activeDemand = Math.min(1, opp / 45);
        break;
      }
      case 'adductors': {
        const opp = side === 'L' ? Math.max(0, cor - 8) : Math.max(0, -cor - 8);
        activeDemand = Math.min(1, opp / 45);
        break;
      }

      // --- Knee ---
      case 'quads_vasti':
      case 'rectus_femoris':
        if (sag < -8) activeDemand = Math.min(1, (-sag - 8) / 60);
        break;

      // --- Ankle ---
      case 'gastrocnemius':
      case 'soleus':
      case 'tibialis_posterior':
        if (sag > 4) activeDemand = Math.min(1, (sag - 4) / 35);
        break;
      case 'tibialis_anterior':
        if (sag < -3) activeDemand = Math.min(1, (-sag - 3) / 20);
        break;
      case 'fibularis':
        if (Math.abs(cor) > 4) activeDemand = Math.min(1, (Math.abs(cor) - 4) / 20);
        break;
    }
  }

  // If muscle has significant directional torque demand, display active contraction / eccentric tension
  if (activeDemand >= 0.1) {
    const scaled = Math.min(1, activeDemand * loadScale);
    if (geometricStrain > 0.14) {
      return roleAndIntensityToMetric('eccentric', scaled);
    }
    return roleAndIntensityToMetric('active', scaled);
  }

  // Otherwise, only highlight clear passive stretching (> +14% geometric elongation)
  if (geometricStrain > 0.14) {
    return Math.min(0.42, geometricStrain);
  }

  return 0;
}

export interface MuscleDisplayInput {
  meshNames: string[];
  sideHints?: Array<'L' | 'R' | undefined>;
  geometricStrains: Float32Array;
  subMode: 'geometric' | 'activeTension';
  activePresetId: string | null;
  pose: PoseMap;
  loads: Record<JointId, JointLoadResult>;
  forces?: SpatialForce[];
  dynamicLoadFactor?: number;
  externalTargets?: MuscleTargetSpec[];
}

/**
 * Evaluates per-mesh display metrics for both 'activeTension' (主動發力) and
 * 'geometric' (幾何伸長) heatmap sub-modes.
 *
 * - Debris / non-skeletal meshes ALWAYS evaluate to 0.
 * - In 'activeTension' mode with a recognized preset (or retargeted external exercise),
 *   activates the biomechanically verified prime movers, synergists, stabilizers, and
 *   stretched/overloaded muscles with live modulation from joint excursion and dynamicLoadFactor.
 * - In 'activeTension' mode without a preset (free pose / custom forces), solves
 *   directional torque agonists per joint.
 * - In 'geometric' mode, returns true principal-axis geometric strain for real skeletal muscles.
 */
export function evaluateMuscleDisplayMetrics(input: MuscleDisplayInput): Float32Array {
  const {
    meshNames,
    sideHints,
    geometricStrains,
    subMode,
    activePresetId,
    pose,
    loads,
    forces = [],
    dynamicLoadFactor = 1.0,
    externalTargets,
  } = input;

  const n = meshNames.length;
  const out = new Float32Array(n);

  if (subMode === 'geometric') {
    for (let i = 0; i < n; i++) {
      if (isNonSkeletalDebrisMuscle(meshNames[i])) {
        out[i] = 0;
      } else {
        out[i] = geometricStrains[i] ?? 0;
      }
    }
    return out;
  }

  // --- subMode === 'activeTension' ---
  const nativeProfile = activePresetId ? PRESET_MUSCLE_PROFILES[activePresetId] : undefined;
  const profile: PresetMuscleProfile | undefined =
    nativeProfile ??
    (externalTargets && externalTargets.length > 0
      ? { targets: externalTargets, phaseFloor: 0.7 }
      : undefined);

  // Special case: neutral_standing with user-added custom forces -> run free-pose torque solver
  const usePresetProfile = Boolean(
    profile && !(activePresetId === 'neutral_standing' && forces.length > 0)
  );

  if (usePresetProfile && profile) {
    if (profile.targets.length === 0) return out;

    const floor = profile.phaseFloor ?? 0.55;
    const progress = computePresetPhaseProgress(activePresetId, pose, profile.modulationJoints);
    const phaseScale = floor + (1 - floor) * progress;
    const loadBoost = Math.min(1.18, 1 + Math.max(0, dynamicLoadFactor - 1) * 0.12);

    for (let i = 0; i < n; i++) {
      const cls = classifyAnatomicalMuscle(meshNames[i], sideHints?.[i]);
      if (!cls) continue;

      let bestMetric = 0;
      for (let t = 0; t < profile.targets.length; t++) {
        const spec = profile.targets[t];
        if (spec.group !== cls.groupId) continue;
        const specSide = spec.side ?? 'both';
        if (specSide !== 'both' && cls.side !== 'C' && cls.side !== specSide) continue;

        const role = spec.role ?? 'active';
        const effectiveIntensity =
          role === 'stretch'
            ? spec.intensity * phaseScale
            : spec.intensity * phaseScale * loadBoost;
        const metric = roleAndIntensityToMetric(role, effectiveIntensity);
        if (Math.abs(metric) > Math.abs(bestMetric)) {
          bestMetric = metric;
        }
      }
      out[i] = bestMetric;
    }
    return out;
  }

  // Free pose / custom pose directional torque agonist solver
  for (let i = 0; i < n; i++) {
    const cls = classifyAnatomicalMuscle(meshNames[i], sideHints?.[i]);
    if (!cls) continue;
    out[i] = evaluateFreePoseMuscleMetric(
      cls,
      geometricStrains[i] ?? 0,
      loads,
      dynamicLoadFactor
    );
  }
  return out;
}
