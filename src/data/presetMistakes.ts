import type { AnatomicalAngles, JointId, PoseMap } from '../types/biomechanics';

export interface PresetMistake {
  id: string;
  nameZh: string;
  descriptionZh: string;
  /** Additive joint angle deltas applied on top of the current good-form pose */
  poseDelta: Partial<Record<JointId, Partial<AnatomicalAngles>>>;
}

/**
 * Biomechanical "Good Form vs Common Mistake" comparison profiles for key anatomy presets.
 * Applying a mistake shifts joint angles into the real-world faulty pattern so users can
 * directly compare 3D posture, lumbar compression (N), and injury alerts against good form.
 */
export const PRESET_MISTAKES: Record<string, PresetMistake[]> = {
  barbell_squat_bottom: [
    {
      id: 'knee_valgus',
      nameZh: '動態膝內扣',
      descriptionZh: '雙膝向內塌陷合併脛骨外旋，顯著增加前十字與內側副韌帶剪力。',
      poseDelta: {
        hip_L: { abduction: -14, rotation: -12 },
        hip_R: { abduction: -14, rotation: -12 },
        knee_L: { abduction: 14, rotation: -14 },
        knee_R: { abduction: 14, rotation: -14 },
      },
    },
    {
      id: 'lumbar_rounding',
      nameZh: '底部圓背（屁股眨眼）',
      descriptionZh: '深蹲底端骨盆後傾與腰椎過度屈曲，大幅拉高椎間盤剪切應力。',
      poseDelta: {
        pelvis: { flexion: 12 },
        lumbar: { flexion: 28 },
        thorax: { flexion: 12 },
      },
    },
  ],
  flat_bench_press_bottom: [
    {
      id: 'elbow_flare',
      nameZh: '手肘過度外展（90° 夾擠）',
      descriptionZh: '大臂外展過高合併肩內旋，易誘發肩峰下夾擠與前關節囊壓力。',
      poseDelta: {
        shoulder_L: { abduction: 66, rotation: 36 },
        shoulder_R: { abduction: 66, rotation: 36 },
      },
    },
  ],
  incline_dumbbell_press_bottom: [
    {
      id: 'elbow_flare',
      nameZh: '手肘外開過高',
      descriptionZh: '手肘外展超過 90° 且過度內旋，將壓力從上胸轉移至前肩關節囊。',
      poseDelta: {
        shoulder_L: { abduction: 42, rotation: 16 },
        shoulder_R: { abduction: 42, rotation: 16 },
      },
    },
  ],
  standing_overhead_press: [
    {
      id: 'lumbar_hyperextension',
      nameZh: '過度折腰代償',
      descriptionZh: '肩活動度不足時改以腰椎過度後仰推舉，使腰椎小面關節承受高壓。',
      poseDelta: {
        pelvis: { flexion: 20 },
        lumbar: { flexion: -22 },
        thorax: { flexion: -10 },
      },
    },
    {
      id: 'internal_rotation_impingement',
      nameZh: '內旋夾擠推舉',
      descriptionZh: '手臂外展過高合併內旋，壓迫棘上肌肌腱與肩峰下滑囊。',
      poseDelta: {
        shoulder_L: { flexion: -55, abduction: 100, rotation: 45 },
        shoulder_R: { flexion: -55, abduction: 100, rotation: 45 },
      },
    },
  ],
  conventional_deadlift_start: [
    {
      id: 'rounded_back',
      nameZh: '圓背硬拉',
      descriptionZh: '未維持脊椎中立而大幅屈曲腰椎，腰椎壓縮力與剪力急遽飆升。',
      poseDelta: {
        lumbar: { flexion: 32 },
        thorax: { flexion: 16 },
      },
    },
  ],
  sumo_deadlift_start: [
    {
      id: 'rounded_back',
      nameZh: '圓背啟動',
      descriptionZh: '髖關節未充分打開導致腰椎代償屈曲，增加下背椎間盤負荷。',
      poseDelta: {
        lumbar: { flexion: 28 },
        thorax: { flexion: 14 },
        knee_L: { abduction: 12, rotation: -12 },
        knee_R: { abduction: 12, rotation: -12 },
      },
    },
  ],
  romanian_deadlift: [
    {
      id: 'lumbar_flexion',
      nameZh: '以彎腰取代髖鉸鏈',
      descriptionZh: '膕繩肌緊繃時改以腰椎前屈下放槓鈴，使下背承受過高彎矩。',
      poseDelta: {
        lumbar: { flexion: 30 },
        thorax: { flexion: 14 },
      },
    },
  ],
  barbell_front_squat_bottom: [
    {
      id: 'chest_collapse',
      nameZh: '手肘下掉與胸椎塌陷',
      descriptionZh: '胸椎屈曲導致重心前移，大幅增加下背與膝前壓力。',
      poseDelta: {
        lumbar: { flexion: 18 },
        thorax: { flexion: 22 },
        shoulder_L: { flexion: -30 },
        shoulder_R: { flexion: -30 },
      },
    },
  ],
  dumbbell_lateral_raise_top: [
    {
      id: 'internal_rotation_shrug',
      nameZh: '倒水內旋代償',
      descriptionZh: '外展超過 90° 並伴隨肩內旋（拇指朝下），直接觸發肩峰下夾擠。',
      poseDelta: {
        shoulder_L: { abduction: 14, rotation: 52 },
        shoulder_R: { abduction: 14, rotation: 52 },
      },
    },
  ],
  bent_over_barbell_row: [
    {
      id: 'rounded_lumbar',
      nameZh: '圓背聳肩划船',
      descriptionZh: '核心失守造成腰椎屈曲，拉重時下背剪切負荷大增。',
      poseDelta: {
        lumbar: { flexion: 26 },
        thorax: { flexion: 14 },
      },
    },
  ],
  wide_grip_lat_pulldown: [
    {
      id: 'excessive_lean_back',
      nameZh: '過度後仰借力',
      descriptionZh: '腰椎過度後伸借力下拉，降低背闊肌張力並壓迫腰椎小面關節。',
      poseDelta: {
        lumbar: { flexion: -20 },
        thorax: { flexion: -12 },
      },
    },
  ],
  pull_up_peak: [
    {
      id: 'shoulder_shrug_forward',
      nameZh: '圓肩內旋聳肩',
      descriptionZh: '肩胛未下壓後收，上斜方肌過度代償並增加肩前夾擠風險。',
      poseDelta: {
        thorax: { flexion: 16 },
        shoulder_L: { rotation: 24 },
        shoulder_R: { rotation: 24 },
      },
    },
  ],
  dumbbell_bicep_curl_peak: [
    {
      id: 'lumbar_swing',
      nameZh: '甩腰借力彎舉',
      descriptionZh: '以腰椎後仰與肩前擺甩起啞鈴，分散二頭肌張力並壓迫下背。',
      poseDelta: {
        pelvis: { flexion: 16 },
        lumbar: { flexion: -20 },
        shoulder_L: { flexion: 28 },
        shoulder_R: { flexion: 28 },
      },
    },
  ],
  bulgarian_split_squat_bottom: [
    {
      id: 'front_knee_valgus',
      nameZh: '前腳膝內扣',
      descriptionZh: '前腳（左膝）向內偏移合併外旋，增加前十字韌帶外翻負荷。',
      poseDelta: {
        knee_L: { abduction: 14, rotation: -14 },
        hip_L: { rotation: -12 },
      },
    },
  ],
  forward_lunge_bottom: [
    {
      id: 'front_knee_valgus',
      nameZh: '前腳膝內扣',
      descriptionZh: '前腳（右膝）向內塌陷，導致膝關節內側副韌帶與半月板壓力倍增。',
      poseDelta: {
        knee_R: { abduction: 14, rotation: -14 },
        hip_R: { rotation: -12 },
      },
    },
  ],
  push_up_bottom: [
    {
      id: 'hip_sag',
      nameZh: '塌腰核心失守',
      descriptionZh: '腹部未收緊導致腰椎過度後伸下沉，壓迫下背小面關節。',
      poseDelta: {
        lumbar: { flexion: -26 },
        hip_L: { flexion: -18 },
        hip_R: { flexion: -18 },
      },
    },
  ],
  standard_plank: [
    {
      id: 'hip_sag',
      nameZh: '塌腰下沉',
      descriptionZh: '核心肌群失去張力造成骨盆前傾與腰椎過度前凸。',
      poseDelta: {
        lumbar: { flexion: -26 },
        hip_L: { flexion: -16 },
        hip_R: { flexion: -16 },
      },
    },
  ],
  cable_face_pull_peak: [
    {
      id: 'internal_rotation',
      nameZh: '手肘高於手腕（內旋拉）',
      descriptionZh: '拉至臉前時手腕低於手肘造成肩內旋，失去外旋肌群訓練效果並夾擠肩峰。',
      poseDelta: {
        shoulder_L: { abduction: 42, rotation: -15 },
        shoulder_R: { abduction: 42, rotation: -15 },
      },
    },
  ],
  parallel_bar_dip_bottom: [
    {
      id: 'excessive_shoulder_extension',
      nameZh: '下放過深前肩前傾',
      descriptionZh: '肩過度伸展合併內旋，過度牽拉前關節囊與肱二頭肌長頭腱。',
      poseDelta: {
        shoulder_L: { flexion: -18, rotation: 25 },
        shoulder_R: { flexion: -18, rotation: 25 },
      },
    },
  ],
  dumbbell_chest_fly_bottom: [
    {
      id: 'overstretched_shoulder',
      nameZh: '過度下放拉扯前肩囊',
      descriptionZh: '手臂落於身體冠狀面後方過深，對前下盂肱韌帶造成極端張力。',
      poseDelta: {
        shoulder_L: { flexion: -22, abduction: 10, rotation: -20 },
        shoulder_R: { flexion: -22, abduction: 10, rotation: -20 },
      },
    },
  ],
};

/**
 * Applies a mistake's additive joint angle deltas onto a base pose (non-mutating).
 */
export function applyMistakeDelta(basePose: PoseMap, mistake: PresetMistake): PoseMap {
  const next: PoseMap = { ...basePose };
  for (const [jKey, delta] of Object.entries(mistake.poseDelta)) {
    const j = jKey as JointId;
    const orig = basePose[j];
    if (!orig || !delta) continue;
    next[j] = {
      flexion: orig.flexion + (delta.flexion ?? 0),
      abduction: orig.abduction + (delta.abduction ?? 0),
      rotation: orig.rotation + (delta.rotation ?? 0),
    };
  }
  return next;
}
