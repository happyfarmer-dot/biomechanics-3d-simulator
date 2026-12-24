import { Loader2, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { PRESET_POSES } from '../../data/presetPoses';
import {
  fetchTalktoFitCatalog,
  type TalktoFitCatalogItem,
} from '../../engine/talktofitRetargeter';
import { useSimStore } from '../../store/useSimStore';
import type { PresetCategory } from '../../types/biomechanics';

type ModalTab = 'all' | PresetCategory | 'ttf680';

const CATEGORY_TABS: Array<{ key: ModalTab; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'strength', label: '重訓' },
  { key: 'bodyweight', label: '徒手' },
  { key: 'sports', label: '球類田徑' },
  { key: 'mobility', label: '伸展瑜珈' },
  { key: 'ergonomics', label: '工傷日常' },
  { key: 'ttf680', label: '680 開源擴充' },
];

const MUSCLE_FILTER_CHIPS: Array<{ key: string; label: string; keywords: string[] }> = [
  { key: 'all', label: '全肌群', keywords: [] },
  { key: 'chest', label: '胸', keywords: ['胸', 'chest'] },
  { key: 'back', label: '背', keywords: ['背', '斜方', '菱形', '豎脊', 'back', 'traps'] },
  { key: 'shoulder', label: '肩', keywords: ['三角', '旋轉肌', '棘上', '棘下', '小圓', '肩胛', 'shoulder', 'delt'] },
  { key: 'arm', label: '手臂', keywords: ['二頭', '三頭', '肱', '前臂', '腕', 'bicep', 'tricep', 'forearm'] },
  { key: 'core', label: '核心', keywords: ['腹', '腰方', '前鋸', 'core'] },
  { key: 'leg', label: '臀腿', keywords: ['股四頭', '臀', '膕繩', '內收', '髂腰', 'quad', 'glute', 'hamstring', 'adductor'] },
  { key: 'calf', label: '小腿', keywords: ['腓腸', '比目魚', '脛', '腓骨', 'calves', 'tibialis'] },
];

export function PresetLibraryModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ModalTab>('all');
  const [muscleChip, setMuscleChip] = useState('all');
  const [ttfCatalog, setTtfCatalog] = useState<TalktoFitCatalogItem[]>([]);
  const [loadingTtf, setLoadingTtf] = useState(false);

  const activePresetId = useSimStore((s) => s.activePresetId);
  const applyPreset = useSimStore((s) => s.applyPreset);
  const loadExternalExercise = useSimStore((s) => s.loadExternalExercise);
  const setAppMode = useSimStore((s) => s.setAppMode);

  useEffect(() => {
    if (!open || category !== 'ttf680' || ttfCatalog.length > 0) return;
    let cancelled = false;
    setLoadingTtf(true);
    fetchTalktoFitCatalog()
      .then((data) => {
        if (!cancelled) {
          setTtfCatalog(data);
          setLoadingTtf(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingTtf(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, category, ttfCatalog.length]);

  const filtered = useMemo(() => {
    if (category === 'ttf680') return [];
    const q = query.trim().toLowerCase();
    const chip = MUSCLE_FILTER_CHIPS.find((c) => c.key === muscleChip);
    return PRESET_POSES.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (chip && chip.keywords.length > 0) {
        const hay = `${p.name} ${(p.targetMuscles ?? []).join(' ')}`.toLowerCase();
        if (!chip.keywords.some((kw) => hay.includes(kw))) return false;
      }
      if (!q) return true;
      const inName = p.name.toLowerCase().includes(q);
      const inDesc = p.description.toLowerCase().includes(q);
      const inMuscles = (p.targetMuscles ?? []).some((m) => m.toLowerCase().includes(q));
      return inName || inDesc || inMuscles;
    });
  }, [query, category, muscleChip]);

  const filteredTtf = useMemo(() => {
    if (category !== 'ttf680') return [];
    const q = query.trim().toLowerCase();
    const chip = MUSCLE_FILTER_CHIPS.find((c) => c.key === muscleChip);
    return ttfCatalog.filter((ex) => {
      const hay = `${ex.name} ${ex.muscles.map((m) => m.name).join(' ')}`.toLowerCase();
      if (chip && chip.keywords.length > 0) {
        if (!chip.keywords.some((kw) => hay.includes(kw))) return false;
      }
      if (!q) return true;
      return hay.includes(q) || ex.id.toLowerCase().includes(q);
    });
  }, [category, ttfCatalog, query, muscleChip]);

  if (!open) return null;

  return createPortal(
    <div
      data-testid="preset-library-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '12px',
        background: 'rgba(0, 0, 0, 0.72)',
      }}
      className="backdrop-blur-md"
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '500px',
          maxHeight: '84dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        className="rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              解剖生物力學姿勢庫（{PRESET_POSES.length} 原生 + 680 開源重定向）
            </h2>
            <p className="text-[11px] text-slate-400">
              所有動作皆直接驅動 476 條獨立解剖肌肉與即時力學計算
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setAppMode('library680');
                onClose();
              }}
              className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
            >
              680 百科視圖
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-2 border-b border-slate-800 px-4 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              data-testid="preset-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋動作名稱、目標肌群（深蹲、背闊肌、bench、squat）..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-testid={`preset-tab-${tab.key}`}
                  onClick={() => setCategory(tab.key)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? tab.key === 'ttf680'
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/60'
                        : 'bg-sky-500/25 text-sky-200 border border-sky-400/60'
                      : 'bg-slate-800/70 text-slate-400 border border-slate-700/60 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {MUSCLE_FILTER_CHIPS.map((c) => {
              const active = muscleChip === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setMuscleChip(c.key)}
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                      : 'bg-slate-950/70 text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 overflow-y-auto p-3 sm:grid-cols-2">
          {category === 'ttf680' ? (
            loadingTtf ? (
              <div className="col-span-full flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                載入 680 開源動作清單中...
              </div>
            ) : (
              filteredTtf.slice(0, 120).map((ex) => {
                const isSelected = activePresetId === `ttf:${ex.id}`;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      void loadExternalExercise(ex);
                      onClose();
                    }}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-emerald-400 bg-emerald-500/15 shadow-md'
                        : 'border-slate-800 bg-slate-950/60 hover:border-emerald-500/50 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold text-slate-100 leading-snug">
                        {ex.name}
                      </span>
                      <Sparkles className="h-3 w-3 shrink-0 text-emerald-400" />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {ex.muscles.slice(0, 3).map((m) => (
                        <span
                          key={m.name}
                          className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-amber-300"
                        >
                          {m.name} {Math.round(m.share * 100)}%
                        </span>
                      ))}
                      {ex.mistakes.length > 0 && (
                        <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[9px] text-red-300">
                          {ex.mistakes.length} 錯誤軌跡
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )
          ) : (
            filtered.map((p) => {
              const isSelected = activePresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`preset-card-${p.id}`}
                  onClick={() => {
                    applyPreset(p.id);
                    onClose();
                  }}
                  className={`flex flex-col items-start gap-1.5 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-sky-400 bg-sky-500/15 shadow-md'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-600 hover:bg-slate-900'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">{p.name}</span>
                    {p.forces.length > 0 && (
                      <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                        含外力
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 text-[10px] leading-relaxed text-slate-400">
                    {p.description}
                  </p>
                  {p.targetMuscles && p.targetMuscles.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {p.targetMuscles.map((m) => (
                        <span
                          key={m}
                          className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-sky-300"
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })
          )}
          {category !== 'ttf680' && filtered.length === 0 && (
            <div className="col-span-full py-8 text-center text-xs text-slate-500">
              找不到符合「{query}」的姿勢或運動模式
            </div>
          )}
          {category === 'ttf680' && !loadingTtf && filteredTtf.length === 0 && (
            <div className="col-span-full py-8 text-center text-xs text-slate-500">
              找不到符合「{query}」的開源動作
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
