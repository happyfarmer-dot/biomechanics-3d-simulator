import { Color, Vector3, type BufferAttribute, type InterleavedBufferAttribute } from 'three';
import { DEFAULT_HEIGHT_M } from '../data/skeletonConfig';
import type { JointLoadResult } from '../types/biomechanics';
import { evaluateSkinnedVertexFromTable, type SkinnedMuscleData } from './muscleSkinning';
import { isNonSkeletalDebrisMuscle } from './muscleActivationEngine';

export interface MuscleStrainTracker {
  name: string;
  zhName: string;
  originIndices: Uint32Array;
  insertionIndices: Uint32Array;
  L0: number;
  skip: boolean;
  isDebris: boolean;
}

export interface MuscleStrainItem {
  name: string;
  zhName: string;
  strain: number; // e.g. -0.22 or +0.19
  percentText: string; // e.g. "-22%" or "+19%" or "92%"
}

export interface MuscleStrainSummary {
  topContracting: MuscleStrainItem[];
  topStretching: MuscleStrainItem[];
}

export interface StrainHeatmapVisual {
  color: Color;
  emissive: Color;
  emissiveIntensity: number;
  isOverstretched: boolean;
}

// Ordered from most-specific head/region to general muscle name so substrings never shadow specific heads
const MUSCLE_ZH_MAP: Array<[string, string]> = [
  // Chest
  ['clavicular_head_of_pectoralis_major', '上胸大肌'],
  ['sternocostal_head_of_pectoralis_major', '胸大肌'],
  ['abdominal_part_of_pectoralis_major', '下胸大肌'],
  ['pectoralis_major', '胸大肌'],
  ['pectoralis major', '胸大肌'],
  ['pectoralis_minor', '胸小肌'],
  ['pectoralis minor', '胸小肌'],
  ['coracobrachialis', '喙肱肌'],
  ['serratus_anterior', '前鋸肌'],
  // Deltoid & rotator cuff
  ['clavicular_part_of_deltoid', '前三角肌'],
  ['acromial_part_of_deltoid', '中三角肌'],
  ['scapular_spinal_part_of_deltoid', '後三角肌'],
  ['deltoid', '三角肌'],
  ['supraspinatus', '棘上肌'],
  ['infraspinatus', '棘下肌'],
  ['subscapularis', '肩胛下肌'],
  ['teres_major', '大圓肌'],
  ['teres_minor', '小圓肌'],
  // Back & trapezius (Z-Anatomy Y-verified: Ascending=Upper, Transverse=Mid, Descending=Lower)
  ['ascending_part_of_trapezius', '上斜方肌'],
  ['transverse_part_of_trapezius', '中斜方肌'],
  ['descending_part_of_trapezius', '下斜方肌'],
  ['trapezius', '斜方肌'],
  ['latissimus_dorsi', '背闊肌'],
  ['latissimus dorsi', '背闊肌'],
  ['latissimus', '背闊肌'],
  ['rhomboid', '菱形肌'],
  ['levator_scapulae', '提肩胛肌'],
  // Upper arm & forearm
  ['biceps_brachii', '肱二頭肌'],
  ['biceps brachii', '肱二頭肌'],
  ['long_head_of_triceps', '肱三頭肌長頭'],
  ['lateral_head_of_triceps', '肱三頭肌外側頭'],
  ['medial_head_of_triceps', '肱三頭肌內側頭'],
  ['triceps_brachii', '肱三頭肌'],
  ['triceps', '肱三頭肌'],
  ['anconeus', '肘肌'],
  ['brachioradialis', '肱橈肌'],
  ['brachialis', '肱肌'],
  ['pronator_teres', '前臂屈腕肌群'],
  ['pronator_quadratus', '前臂屈腕肌群'],
  ['flexor_carpi_radialis', '前臂屈腕肌群'],
  ['flexor_carpi_ulnaris', '前臂屈腕肌群'],
  ['flexor_digitorum_superficialis', '前臂屈腕肌群'],
  ['flexor_digitorum_profundus', '前臂屈腕肌群'],
  ['flexor_pollicis_longus', '前臂屈腕肌群'],
  ['palmaris_longus', '前臂屈腕肌群'],
  ['extensor_carpi', '前臂伸腕肌群'],
  ['extensor_digiti_minimi', '前臂伸腕肌群'],
  ['extensor_indicis', '前臂伸腕肌群'],
  ['extensor_pollicis', '前臂伸腕肌群'],
  ['abductor_pollicis_longus', '前臂伸腕肌群'],
  ['supinator', '旋後肌'],
  // Core, spine & neck
  ['rectus_abdominis', '腹直肌'],
  ['rectus abdominis', '腹直肌'],
  ['transversus_abdominis', '側腹／腹橫肌'],
  ['external_oblique', '腹外斜肌'],
  ['external oblique', '腹外斜肌'],
  ['internal_oblique', '腹內斜肌'],
  ['quadratus_lumborum', '腰方肌'],
  ['iliocostalis_colli', '頸後伸肌群'],
  ['longissimus_colli', '頸後伸肌群'],
  ['longissimus_capitis', '頸後伸肌群'],
  ['spinalis_colli', '頸後伸肌群'],
  ['spinalis_capitis', '頸後伸肌群'],
  ['multifidus_colli', '頸後伸肌群'],
  ['semispinalis_colli', '頸後伸肌群'],
  ['splenius', '頸後伸肌群'],
  ['erector_spinae', '豎脊肌'],
  ['erector spinae', '豎脊肌'],
  ['iliocostalis', '豎脊肌'],
  ['longissimus', '豎脊肌'],
  ['spinalis', '豎脊肌'],
  ['multifidus', '豎脊肌'],
  ['semispinalis', '豎脊肌'],
  ['sternocleidomastoid', '胸鎖乳突肌'],
  ['scalenus', '斜角肌'],
  ['longus_colli', '頸長肌'],
  // Glutes, hip & thigh
  ['gluteus_maximus', '臀大肌'],
  ['gluteus maximus', '臀大肌'],
  ['gluteus_medius', '臀中肌'],
  ['gluteus medius', '臀中肌'],
  ['gluteus_minimus', '臀中肌'],
  ['tensor_fascia', '闊筋膜張肌'],
  ['piriformis', '梨狀肌'],
  ['iliopsoas', '髂腰肌'],
  ['psoas', '髂腰肌'],
  ['iliacus', '髂腰肌'],
  ['quadriceps', '股四頭肌'],
  ['rectus_femoris', '股四頭肌(股直肌)'],
  ['rectus femoris', '股四頭肌(股直肌)'],
  ['vastus_lateralis', '股四頭肌(股外側肌)'],
  ['vastus_medialis', '股四頭肌(股內側肌)'],
  ['vastus_intermedius', '股四頭肌(股中間肌)'],
  ['biceps_femoris', '膕繩肌(股二頭肌)'],
  ['biceps femoris', '膕繩肌(股二頭肌)'],
  ['semitendinosus', '膕繩肌(半腱肌)'],
  ['semimembranosus', '膕繩肌(半膜肌)'],
  ['hamstring', '膕繩肌'],
  ['sartorius', '縫匠肌'],
  ['gracilis', '髖內收肌群'],
  ['adductor_magnus', '髖內收肌群'],
  ['adductor_longus', '髖內收肌群'],
  ['adductor_brevis', '髖內收肌群'],
  ['adductor_minimus', '髖內收肌群'],
  ['pectineus', '髖內收肌群'],
  // Lower leg & ankle
  ['gastrocnemius', '腓腸肌'],
  ['soleus', '比目魚肌'],
  ['tibialis_anterior', '脛前肌'],
  ['tibialis anterior', '脛前肌'],
  ['extensor_digitorum_longus', '脛前肌'],
  ['extensor_hallucis_longus', '脛前肌'],
  ['tibialis_posterior', '脛後肌'],
  ['flexor_digitorum_longus', '脛後肌'],
  ['flexor_hallucis_longus', '脛後肌'],
  ['fibularis', '腓骨長短肌'],
  ['flexor_digitorum', '前臂屈腕肌群'],
  ['extensor_digitorum', '前臂伸腕肌群'],
];

export function getMuscleZhName(rawName: string, sideHint?: 'L' | 'R'): string {
  const nl = rawName.toLowerCase();
  const stripped = nl.replace(/^(?:bone|muscle)__[a-z0-9_]+__/, '');
  const isLeft = sideHint === 'L' || nl.includes('.l.') || nl.endsWith('.l') || nl.includes('_l__');
  const isRight = sideHint === 'R' || nl.includes('.r.') || nl.endsWith('.r') || nl.includes('_r__');
  const sidePrefix = isLeft ? '左' : isRight ? '右' : '';

  for (const [key, zh] of MUSCLE_ZH_MAP) {
    if (stripped.includes(key)) {
      return `${sidePrefix}${zh}`;
    }
  }
  const cleanFallback = stripped.replace(/\.(l|r)\.\d+$/i, '').replace(/_/g, ' ').trim();
  return sidePrefix ? `${sidePrefix}${cleanFallback}` : cleanFallback;
}

/**
 * Builds rest-pose origin/insertion vertex index anchors for a skinned muscle.
 * Uses principal-axis (farthest-vertex diameter) end-cap clustering so multi-bone-pair
 * muscles (e.g., pectoralis major, latissimus dorsi, hamstrings, biceps, rectus femoris)
 * accurately track true anatomical origin-to-insertion length rather than collapsing to
 * one bone pair when sorted by raw weightsB.
 */
export function createMuscleStrainTracker(m: SkinnedMuscleData): MuscleStrainTracker {
  const sideHint: 'L' | 'R' | undefined =
    m.zone === 'arm_L' || m.zone === 'leg_L'
      ? 'L'
      : m.zone === 'arm_R' || m.zone === 'leg_R'
      ? 'R'
      : undefined;
  const zhName = getMuscleZhName(m.name, sideHint);
  const isDebris = isNonSkeletalDebrisMuscle(m.name);

  if (isDebris || m.vertexCount < 4) {
    return {
      name: m.name,
      zhName,
      originIndices: new Uint32Array(0),
      insertionIndices: new Uint32Array(0),
      L0: 0,
      skip: true,
      isDebris,
    };
  }

  // Sample up to 320 vertices evenly so axis discovery & sorting stay fast on dense meshes
  const maxSamples = 320;
  const step = Math.max(1, Math.floor(m.vertexCount / maxSamples));
  const sampleIdx: number[] = [];
  let cx = 0, cy = 0, cz = 0;

  for (let i = 0; i < m.vertexCount; i += step) {
    sampleIdx.push(i);
    const i3 = i * 3;
    cx += m.restPositions[i3];
    cy += m.restPositions[i3 + 1];
    cz += m.restPositions[i3 + 2];
  }

  const sLen = sampleIdx.length;
  if (sLen < 4) {
    return {
      name: m.name,
      zhName,
      originIndices: new Uint32Array(0),
      insertionIndices: new Uint32Array(0),
      L0: 0,
      skip: true,
      isDebris: false,
    };
  }

  cx /= sLen; cy /= sLen; cz /= sLen;

  // 2-pass approximate diameter to find the muscle's true anatomical longitudinal axis
  let idxA = sampleIdx[0];
  let bestDistSq = -1;
  for (let s = 0; s < sLen; s++) {
    const i = sampleIdx[s];
    const i3 = i * 3;
    const dx = m.restPositions[i3] - cx;
    const dy = m.restPositions[i3 + 1] - cy;
    const dz = m.restPositions[i3 + 2] - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > bestDistSq) {
      bestDistSq = d2;
      idxA = i;
    }
  }

  const ax = m.restPositions[idxA * 3];
  const ay = m.restPositions[idxA * 3 + 1];
  const az = m.restPositions[idxA * 3 + 2];

  let idxB = idxA;
  bestDistSq = -1;
  for (let s = 0; s < sLen; s++) {
    const i = sampleIdx[s];
    const i3 = i * 3;
    const dx = m.restPositions[i3] - ax;
    const dy = m.restPositions[i3 + 1] - ay;
    const dz = m.restPositions[i3 + 2] - az;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > bestDistSq) {
      bestDistSq = d2;
      idxB = i;
    }
  }

  const dirX = m.restPositions[idxB * 3] - ax;
  const dirY = m.restPositions[idxB * 3 + 1] - ay;
  const dirZ = m.restPositions[idxB * 3 + 2] - az;
  const axisSpanSq = dirX * dirX + dirY * dirY + dirZ * dirZ;
  if (!Number.isFinite(axisSpanSq) || axisSpanSq < 0.0004) {
    return {
      name: m.name,
      zhName,
      originIndices: new Uint32Array(0),
      insertionIndices: new Uint32Array(0),
      L0: 0,
      skip: true,
      isDebris: false,
    };
  }

  const samples: Array<{ idx: number; proj: number }> = new Array(sLen);
  for (let s = 0; s < sLen; s++) {
    const i = sampleIdx[s];
    const i3 = i * 3;
    const proj =
      ((m.restPositions[i3] - ax) * dirX +
        (m.restPositions[i3 + 1] - ay) * dirY +
        (m.restPositions[i3 + 2] - az) * dirZ) /
      axisSpanSq;
    samples[s] = { idx: i, proj };
  }

  samples.sort((a, b) => a.proj - b.proj);
  const k = Math.max(1, Math.floor(sLen * 0.15));

  const originIndices = new Uint32Array(k);
  const insertionIndices = new Uint32Array(k);

  let ox = 0, oy = 0, oz = 0;
  let ix = 0, iy = 0, iz = 0;

  // Verify the two anatomical ends do not share an identical single-bone rigid transform
  const refJA = m.jointAIndices[samples[0].idx];
  const refJB = m.jointBIndices[samples[0].idx];
  let allSamePair = true;
  let sumWO = 0;
  let sumWI = 0;

  for (let j = 0; j < k; j++) {
    const oIdx = samples[j].idx;
    const iIdx = samples[sLen - 1 - j].idx;
    originIndices[j] = oIdx;
    insertionIndices[j] = iIdx;

    if (
      m.jointAIndices[oIdx] !== refJA ||
      m.jointBIndices[oIdx] !== refJB ||
      m.jointAIndices[iIdx] !== refJA ||
      m.jointBIndices[iIdx] !== refJB
    ) {
      allSamePair = false;
    }
    sumWO += m.weightsB[oIdx];
    sumWI += m.weightsB[iIdx];

    const o3 = oIdx * 3;
    const i3 = iIdx * 3;
    ox += m.restPositions[o3];
    oy += m.restPositions[o3 + 1];
    oz += m.restPositions[o3 + 2];
    ix += m.restPositions[i3];
    iy += m.restPositions[i3 + 1];
    iz += m.restPositions[i3 + 2];
  }

  // If both ends belong to the exact same bone pair with no weight spread, L is rigid/constant -> skip geometric strain
  if (allSamePair && Math.abs(sumWI / k - sumWO / k) < 0.02) {
    return {
      name: m.name,
      zhName,
      originIndices: new Uint32Array(0),
      insertionIndices: new Uint32Array(0),
      L0: 0,
      skip: true,
      isDebris: false,
    };
  }

  ox /= k; oy /= k; oz /= k;
  ix /= k; iy /= k; iz /= k;

  const L0 = Math.hypot(ix - ox, iy - oy, iz - oz);
  if (!Number.isFinite(L0) || L0 < 0.02) {
    return {
      name: m.name,
      zhName,
      originIndices,
      insertionIndices,
      L0: 0,
      skip: true,
      isDebris: false,
    };
  }

  return {
    name: m.name,
    zhName,
    originIndices,
    insertionIndices,
    L0,
    skip: false,
    isDebris: false,
  };
}

// Pre-allocated scratch vectors for zero-GC per-frame strain calculation
const _orig = new Vector3();
const _ins = new Vector3();
const _vTmp = new Vector3();

/**
 * Computes current geometric strain = (L - L0) / L0 using zero-GC scratch vectors.
 * Returns 0 if tracker is skipped or L0 is too small.
 */
export function computeMuscleStrain(
  tracker: MuscleStrainTracker,
  posAttr: BufferAttribute | InterleavedBufferAttribute,
  heightM: number = DEFAULT_HEIGHT_M
): number {
  if (tracker.skip) return 0;
  const L0Scaled = tracker.L0 * (heightM / DEFAULT_HEIGHT_M);
  if (!Number.isFinite(L0Scaled) || L0Scaled < 0.02) return 0;

  const { originIndices, insertionIndices } = tracker;
  const oLen = originIndices.length;
  const iLen = insertionIndices.length;
  if (oLen === 0 || iLen === 0) return 0;

  _orig.set(0, 0, 0);
  for (let j = 0; j < oLen; j++) {
    const idx = originIndices[j];
    _orig.x += posAttr.getX(idx);
    _orig.y += posAttr.getY(idx);
    _orig.z += posAttr.getZ(idx);
  }
  _orig.divideScalar(oLen);

  _ins.set(0, 0, 0);
  for (let j = 0; j < iLen; j++) {
    const idx = insertionIndices[j];
    _ins.x += posAttr.getX(idx);
    _ins.y += posAttr.getY(idx);
    _ins.z += posAttr.getZ(idx);
  }
  _ins.divideScalar(iLen);

  const L = _orig.distanceTo(_ins);
  const strain = (L - L0Scaled) / L0Scaled;
  return Number.isFinite(strain) ? strain : 0;
}

/**
 * Anchor-only DQS strain evaluation (used when full-mesh skinning runs on GPU).
 * Requires `buildJointDualQuaternions` to have been called for the current frame.
 */
export function computeMuscleStrainFromDqsTable(
  tracker: MuscleStrainTracker,
  skinned: SkinnedMuscleData,
  heightM: number = DEFAULT_HEIGHT_M
): number {
  if (tracker.skip) return 0;
  const hScale = heightM / DEFAULT_HEIGHT_M;
  const L0Scaled = tracker.L0 * hScale;
  if (!Number.isFinite(L0Scaled) || L0Scaled < 0.02) return 0;

  const { originIndices, insertionIndices } = tracker;
  const oLen = originIndices.length;
  const iLen = insertionIndices.length;
  if (oLen === 0 || iLen === 0) return 0;

  _orig.set(0, 0, 0);
  for (let j = 0; j < oLen; j++) {
    evaluateSkinnedVertexFromTable(skinned, originIndices[j], hScale, _vTmp);
    _orig.add(_vTmp);
  }
  _orig.divideScalar(oLen);

  _ins.set(0, 0, 0);
  for (let j = 0; j < iLen; j++) {
    evaluateSkinnedVertexFromTable(skinned, insertionIndices[j], hScale, _vTmp);
    _ins.add(_vTmp);
  }
  _ins.divideScalar(iLen);

  const L = _orig.distanceTo(_ins);
  const strain = (L - L0Scaled) / L0Scaled;
  return Number.isFinite(strain) ? strain : 0;
}

/**
 * Computes active muscle tension score combining geometric strain with joint biomechanical demand
 * (used when muscleStrainSubMode === 'activeTension').
 */
export function computeActiveTensionScore(
  geometricStrain: number,
  jointLoad: JointLoadResult | undefined
): number {
  if (!jointLoad || !Number.isFinite(geometricStrain)) return 0;
  const loadDemand = Math.min(
    1.5,
    jointLoad.bendingMomentNm / 55 + (jointLoad.axialForceN / 900) * 0.3
  );
  if (loadDemand < 0.06) return 0;
  const engagement = 0.35 + 0.65 * Math.min(1, Math.abs(geometricStrain) / 0.15);
  if (geometricStrain > 0.03) {
    // Eccentric loading under tension (positive -> blue / magenta overload)
    return 0.04 + loadDemand * engagement * 0.3;
  }
  // Concentric / isometric active contraction under load (negative -> amber / orange-red heat)
  return -(0.04 + loadDemand * engagement * 0.26);
}

const COLOR_NEUTRAL = new Color('#5c3f3e');
const COLOR_AMBER = new Color('#f59e0b');
const COLOR_ORANGE = new Color('#ea580c');
const COLOR_CYAN = new Color('#06b6d4');
const COLOR_BLUE = new Color('#2563eb');
const COLOR_MAGENTA = new Color('#db2777');
const COLOR_BLACK = new Color('#000000');

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Pure color interpolation for Muscle Strain Heatmap Mode:
 * - Neutral [-0.03, +0.03]: desaturated dark grey-red #5c3f3e, emissive 0
 * - Contracting (< -0.03): #5c3f3e -> Amber Gold (#f59e0b) -> Bright Orange-Red (#ea580c), emissive 0~0.45
 * - Stretching (0.03 ~ 0.30): #5c3f3e -> Bright Cyan (#06b6d4) -> Electric Blue (#2563eb), emissive 0~0.45
 * - Overstretched (> 0.30): Electric Blue -> Warning Magenta (#db2777) with breathing pulse
 */
export function getStrainHeatmapVisual(
  strain: number,
  outColor: Color = new Color(),
  outEmissive: Color = new Color(),
  pulsePhase: number = 0
): StrainHeatmapVisual {
  const safeStrain = Number.isFinite(strain) ? strain : 0;

  if (safeStrain >= -0.03 && safeStrain <= 0.03) {
    outColor.copy(COLOR_NEUTRAL);
    outEmissive.copy(COLOR_BLACK);
    return {
      color: outColor,
      emissive: outEmissive,
      emissiveIntensity: 0,
      isOverstretched: false,
    };
  }

  if (safeStrain < -0.03) {
    const t = clamp01((-safeStrain - 0.03) / 0.25);
    if (t <= 0.5) {
      outColor.copy(COLOR_NEUTRAL).lerp(COLOR_AMBER, t * 2);
    } else {
      outColor.copy(COLOR_AMBER).lerp(COLOR_ORANGE, (t - 0.5) * 2);
    }
    outEmissive.copy(outColor);
    return {
      color: outColor,
      emissive: outEmissive,
      emissiveIntensity: t * 0.45,
      isOverstretched: false,
    };
  }

  if (safeStrain <= 0.3) {
    const t = clamp01((safeStrain - 0.03) / 0.25);
    if (t <= 0.5) {
      outColor.copy(COLOR_NEUTRAL).lerp(COLOR_CYAN, t * 2);
    } else {
      outColor.copy(COLOR_CYAN).lerp(COLOR_BLUE, (t - 0.5) * 2);
    }
    outEmissive.copy(outColor);
    return {
      color: outColor,
      emissive: outEmissive,
      emissiveIntensity: t * 0.45,
      isOverstretched: false,
    };
  }

  // Overstretched > 30%
  const u = clamp01((safeStrain - 0.3) / 0.12);
  outColor.copy(COLOR_BLUE).lerp(COLOR_MAGENTA, u);
  outEmissive.copy(COLOR_MAGENTA);
  const pulse = 0.5 + 0.5 * Math.sin(pulsePhase);
  return {
    color: outColor,
    emissive: outEmissive,
    emissiveIntensity: 0.45 + 0.18 * pulse,
    isOverstretched: true,
  };
}

function normalizeSummaryLabel(
  zhName: string,
  subMode: 'geometric' | 'activeTension',
  strain: number
): string {
  if (subMode !== 'activeTension') return zhName;
  const sidePrefix = zhName.startsWith('左') ? '左' : zhName.startsWith('右') ? '右' : '';
  const body = sidePrefix ? zhName.slice(1) : zhName;
  if (
    body === '股四頭肌(股外側肌)' ||
    body === '股四頭肌(股內側肌)' ||
    body === '股四頭肌(股中間肌)' ||
    (strain < 0 && body === '股四頭肌(股直肌)')
  ) {
    return `${sidePrefix}股四頭肌`;
  }
  if (
    body === '膕繩肌(股二頭肌)' ||
    body === '膕繩肌(半腱肌)' ||
    body === '膕繩肌(半膜肌)'
  ) {
    return `${sidePrefix}膕繩肌`;
  }
  if (body === '肱三頭肌外側頭' || body === '肱三頭肌內側頭' || body === '肘肌') {
    return `${sidePrefix}肱三頭肌`;
  }
  if (body === '斜角肌' || body === '頸長肌') {
    return `${sidePrefix}胸鎖乳突肌`;
  }
  return zhName;
}

export function matchesIsolatedMuscleLabel(
  zhName: string,
  isolatedLabel: string | null,
  subMode: 'geometric' | 'activeTension',
  strain: number
): boolean {
  if (!isolatedLabel) return true;
  const normalized = normalizeSummaryLabel(zhName, subMode, strain);
  if (normalized === isolatedLabel) return true;
  if (isolatedLabel.startsWith('雙側')) {
    const base = isolatedLabel.slice(2);
    if (normalized === `左${base}` || normalized === `右${base}` || normalized === base) {
      return true;
    }
  }
  return false;
}

/**
 * Aggregates per-mesh strains into top 3 contracting/active and top 3 stretching muscle groups.
 * Automatically merges symmetric bilateral pairs (左X + 右X with matching sign & similar magnitude)
 * into a single "雙側X" entry so bilateral exercises do not duplicate left/right in the HUD.
 */
export function buildMuscleStrainSummary(
  entries: Array<{ zhName: string; name: string; strain: number }>,
  subMode: 'geometric' | 'activeTension' = 'geometric'
): MuscleStrainSummary {
  const bestByLabel = new Map<string, { name: string; zhName: string; strain: number }>();

  for (const e of entries) {
    if (!Number.isFinite(e.strain) || Math.abs(e.strain) <= 0.03) continue;
    const label = normalizeSummaryLabel(e.zhName, subMode, e.strain);
    const prev = bestByLabel.get(label);
    if (!prev || Math.abs(e.strain) > Math.abs(prev.strain)) {
      bestByLabel.set(label, { name: e.name, zhName: label, strain: e.strain });
    }
  }

  // Merge symmetric bilateral pairs (左X & 右X with same sign and within 25% of each other)
  const merged = new Map<string, { name: string; zhName: string; strain: number }>();
  const consumed = new Set<string>();

  for (const [label, item] of bestByLabel.entries()) {
    if (consumed.has(label)) continue;
    if (label.startsWith('左') || label.startsWith('右')) {
      const base = label.slice(1);
      const counterpartLabel = (label.startsWith('左') ? '右' : '左') + base;
      const counterpart = bestByLabel.get(counterpartLabel);
      if (
        counterpart &&
        Math.sign(item.strain) === Math.sign(counterpart.strain) &&
        Math.abs(item.strain - counterpart.strain) <=
          0.25 * Math.max(Math.abs(item.strain), Math.abs(counterpart.strain))
      ) {
        consumed.add(label);
        consumed.add(counterpartLabel);
        const avgStrain = (item.strain + counterpart.strain) * 0.5;
        merged.set(`雙側${base}`, {
          name: item.name,
          zhName: `雙側${base}`,
          strain: avgStrain,
        });
        continue;
      }
    }
    consumed.add(label);
    merged.set(label, item);
  }

  // Deduplicate midline/unlabeled "X" when "雙側X" already exists with matching sign
  for (const [label, item] of [...merged.entries()]) {
    if (!label.startsWith('左') && !label.startsWith('右') && !label.startsWith('雙側')) {
      const bilateral = merged.get(`雙側${label}`);
      if (bilateral && Math.sign(bilateral.strain) === Math.sign(item.strain)) {
        merged.delete(label);
      }
    }
  }

  const contracting: MuscleStrainItem[] = [];
  const stretching: MuscleStrainItem[] = [];

  for (const item of merged.values()) {
    if (item.strain < -0.03) {
      const percentText =
        subMode === 'activeTension'
          ? `${Math.min(100, Math.round((Math.abs(item.strain) / 0.28) * 100))}%`
          : `${Math.round(item.strain * 100)}%`;
      contracting.push({
        name: item.name,
        zhName: item.zhName,
        strain: item.strain,
        percentText,
      });
    } else if (item.strain > 0.03) {
      const pct = Math.round(item.strain * 100);
      stretching.push({
        name: item.name,
        zhName: item.zhName,
        strain: item.strain,
        percentText: `+${pct}%`,
      });
    }
  }

  contracting.sort((a, b) => a.strain - b.strain);
  stretching.sort((a, b) => b.strain - a.strain);

  return {
    topContracting: contracting.slice(0, 3),
    topStretching: stretching.slice(0, 3),
  };
}
