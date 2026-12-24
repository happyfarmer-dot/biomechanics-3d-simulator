import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ExercisePlayer, type Mistake, type Sex } from '../../lib/talktofit';
import { useSimStore } from '../../store/useSimStore';

const TALKTOFIT_DATA_URL =
  'https://cdn.jsdelivr.net/gh/cihataykas/talktofit-3d-exercises@main/data';

interface CatalogMuscle {
  name: string;
  share: number;
}

interface CatalogMistake extends Mistake {
  label: string;
}

interface CatalogExercise {
  id: string;
  name: string;
  muscles: CatalogMuscle[];
  mistakes: CatalogMistake[];
  frames: number;
  fps: number;
}

const MUSCLE_ZH: Record<string, string> = {
  Chest: '胸肌',
  Back: '背部',
  'Lower back': '下背',
  Shoulders: '三角肌',
  'Front delts': '前三角肌',
  Traps: '斜方肌',
  Biceps: '肱二頭肌',
  Triceps: '肱三頭肌',
  Forearms: '前臂',
  Core: '核心',
  Glutes: '臀部',
  Quads: '股四頭肌',
  Hamstrings: '膕繩肌',
  Adductors: '內收肌',
  Calves: '小腿',
  'Tibialis anterior': '脛前肌',
  Neck: '頸部',
};

const FILTER_MUSCLES = [
  'All',
  'Chest',
  'Back',
  'Shoulders',
  'Front delts',
  'Traps',
  'Biceps',
  'Triceps',
  'Core',
  'Glutes',
  'Quads',
  'Hamstrings',
  'Calves',
  'Lower back',
  'Forearms',
  'Adductors',
];

const SPEEDS = [0.25, 0.5, 1, 1.5, 2];

export function TalktoFitLibraryView() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerRef = useRef<ExercisePlayer | null>(null);

  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingClip, setLoadingClip] = useState(false);

  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState('All');
  const [drawerOpen, setDrawerOpen] = useState(true);

  const [selectedId, setSelectedId] = useState<string>('barbell-bench-press');
  const [sex, setSex] = useState<Sex>('male');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [selectedMuscleIdx, setSelectedMuscleIdx] = useState(0); // 0 = all, 1..N = single muscle
  const [activeMistake, setActiveMistake] = useState<CatalogMistake | null>(null);
  const [showingWrongForm, setShowingWrongForm] = useState(true);

  // Fetch 680-exercise catalog from jsDelivr CDN (MIT licensed, zero repo bloat)
  useEffect(() => {
    let cancelled = false;
    setLoadingCatalog(true);
    fetch(`${TALKTOFIT_DATA_URL}/catalog.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<CatalogExercise[]>;
      })
      .then((data) => {
        if (cancelled) return;
        setCatalog(data);
        setLoadingCatalog(false);
        if (!data.some((e) => e.id === 'barbell-bench-press') && data.length > 0) {
          setSelectedId(data[0].id);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCatalogError(err instanceof Error ? err.message : '無法載入 680 動作目錄');
        setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Initialize Three.js ExercisePlayer once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const player = new ExercisePlayer(canvas, {
      data: TALKTOFIT_DATA_URL,
      accent: 0xf59e0b,
      background: null,
      onMuscle: (idx) => setSelectedMuscleIdx(idx),
    });
    playerRef.current = player;
    return () => {
      player.dispose();
      playerRef.current = null;
    };
  }, []);

  const currentExercise = useMemo(
    () => catalog.find((e) => e.id === selectedId) ?? catalog[0] ?? null,
    [catalog, selectedId]
  );

  // Load selected exercise clip & sex
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !currentExercise) return;
    let cancelled = false;
    setLoadingClip(true);
    setSelectedMuscleIdx(0);
    setActiveMistake(null);
    setShowingWrongForm(true);
    const shares = currentExercise.muscles.map((m) => m.share);
    player
      .load(currentExercise.id, sex, shares)
      .then(() => {
        if (cancelled) return;
        player.speed = speed;
        if (playing) player.play();
        else player.pause();
        setLoadingClip(false);
      })
      .catch(() => {
        if (!cancelled) setLoadingClip(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentExercise?.id, sex]);

  // Sync speed & play/pause
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    player.speed = speed;
  }, [speed]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (playing) player.play();
    else player.pause();
  }, [playing]);

  // Sync single-muscle isolation
  const handleSelectMuscle = (idx: number) => {
    const next = selectedMuscleIdx === idx ? 0 : idx;
    setSelectedMuscleIdx(next);
    playerRef.current?.select(next);
  };

  // Sync mistake comparison
  const handleCompareMistake = (mistake: CatalogMistake | null, wrong = true) => {
    setActiveMistake(mistake);
    setShowingWrongForm(wrong);
    playerRef.current?.compare(mistake, wrong);
  };

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((ex) => {
      if (muscleFilter !== 'All' && !ex.muscles.some((m) => m.name === muscleFilter)) {
        return false;
      }
      if (!q) return true;
      if (ex.name.toLowerCase().includes(q) || ex.id.toLowerCase().includes(q)) return true;
      return ex.muscles.some(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          (MUSCLE_ZH[m.name] ?? '').toLowerCase().includes(q)
      );
    });
  }, [catalog, query, muscleFilter]);

  return (
    <div
      data-testid="talktofit-library-view"
      className="relative flex h-full w-full overflow-hidden bg-gradient-to-b from-[#0b1120] to-[#090d16]"
    >
      {/* 左側 680 動作搜尋側欄 */}
      <aside
        className={`${
          drawerOpen ? 'w-72 sm:w-80' : 'w-0'
        } z-20 flex h-full shrink-0 flex-col border-r border-slate-800 bg-slate-950/95 transition-all duration-200 overflow-hidden`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-3 py-2.5">
          <div>
            <h2 className="text-xs font-bold text-slate-100">
              680 動作 3D 百科（{filteredCatalog.length}）
            </h2>
            <p className="text-[10px] text-slate-400">MIT 開源動作庫 · 支援男女與錯誤對比</p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="收合清單"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2 border-b border-slate-800 p-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              data-testid="talktofit-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋動作或肌群（bench / squat / 胸肌）..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {FILTER_MUSCLES.map((m) => {
              const active = muscleFilter === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMuscleFilter(m)}
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m === 'All' ? '全部' : MUSCLE_ZH[m] ?? m}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingCatalog && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              載入 680 動作目錄中...
            </div>
          )}
          {catalogError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200">
              載入失敗：{catalogError}
            </div>
          )}
          {filteredCatalog.map((ex) => {
            const active = currentExercise?.id === ex.id;
            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => setSelectedId(ex.id)}
                className={`flex w-full flex-col gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-400/70 bg-emerald-500/15'
                    : 'border-slate-800/80 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <span className="text-xs font-medium text-slate-100 leading-snug">{ex.name}</span>
                <div className="flex flex-wrap gap-1">
                  {ex.muscles.slice(0, 3).map((m) => (
                    <span
                      key={m.name}
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-amber-300"
                    >
                      {MUSCLE_ZH[m.name] ?? m.name}
                    </span>
                  ))}
                  {ex.mistakes.length > 0 && (
                    <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[9px] text-red-300">
                      {ex.mistakes.length} 錯誤對比
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* 右側 3D 播放器畫布與互動控制 */}
      <div className="relative flex-1 overflow-hidden">
        <canvas ref={canvasRef} className="h-full w-full block cursor-grab active:cursor-grabbing" />

        {/* 左上角展開清單 & 男女切換 */}
        <div className="pointer-events-auto absolute left-3 top-3 z-10 flex items-center gap-1.5">
          {!drawerOpen && (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-200 shadow-lg backdrop-blur-md hover:border-emerald-400 cursor-pointer"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
              <span>680 動作清單</span>
            </button>
          )}

          <div className="flex items-center rounded-full border border-slate-700/80 bg-slate-950/90 p-0.5 text-[11px] shadow-lg backdrop-blur-md">
            <button
              type="button"
              onClick={() => setSex('male')}
              className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium cursor-pointer ${
                sex === 'male'
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <User className="h-3 w-3" />男
            </button>
            <button
              type="button"
              onClick={() => setSex('female')}
              className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium cursor-pointer ${
                sex === 'female'
                  ? 'bg-pink-500/25 text-pink-200 border border-pink-400/50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <User className="h-3 w-3" />女
            </button>
          </div>

          {currentExercise && (
            <button
              type="button"
              data-testid="retarget-to-anatomy-btn"
              onClick={() => void useSimStore.getState().loadExternalExercise(currentExercise)}
              className="flex items-center gap-1 rounded-full border border-sky-400/60 bg-sky-500/25 px-3 py-1.5 text-[11px] font-semibold text-sky-100 shadow-lg backdrop-blur-md hover:bg-sky-500/35 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-300" />
              <span>套用至 476 條解剖肌肉模型</span>
            </button>
          )}
        </div>

        {/* 載入中提示 */}
        {loadingClip && (
          <div className="pointer-events-none absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950/85 px-3 py-1 text-xs text-emerald-300 backdrop-blur-md">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            載入 3D 動作...
          </div>
        )}

        {/* 底部控制列：單一肌群聚焦 + 錯誤姿勢對比 + 播放與倍速 */}
        {currentExercise && (
          <div className="pointer-events-auto absolute bottom-3 left-1/2 z-10 flex w-[94%] max-w-2xl -translate-x-1/2 flex-col gap-1.5">
            {/* 目標肌群點擊聚焦 */}
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/88 px-2.5 py-1.5 text-[10px] shadow-xl backdrop-blur-md">
              <span className="font-semibold text-slate-300 mr-1">點擊聚焦肌群：</span>
              {currentExercise.muscles.map((m, idx) => {
                const active = selectedMuscleIdx === idx + 1;
                return (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => handleSelectMuscle(idx + 1)}
                    className={`rounded-full px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border border-amber-400 bg-amber-500/30 text-amber-100'
                        : 'border border-slate-700 bg-slate-900 text-amber-300 hover:bg-amber-500/15'
                    }`}
                  >
                    {MUSCLE_ZH[m.name] ?? m.name} {Math.round(m.share * 100)}%
                  </button>
                );
              })}
              {selectedMuscleIdx > 0 && (
                <button
                  type="button"
                  onClick={() => handleSelectMuscle(0)}
                  className="flex items-center gap-0.5 rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  全部顯示 <X className="h-2.5 w-2.5" />
                </button>
              )}
            </div>

            {/* 正確姿勢 vs 常見錯誤對比 + 播放/倍速 */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 shadow-2xl backdrop-blur-md">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  aria-label={playing ? '暫停' : '播放'}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
                    setSpeed(next);
                  }}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] font-semibold text-slate-200 hover:border-emerald-400 cursor-pointer"
                >
                  {speed}x
                </button>

                <span className="text-xs font-semibold text-slate-100 truncate max-w-[160px] sm:max-w-[240px]">
                  {currentExercise.name}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1 text-[10px]">
                <button
                  type="button"
                  onClick={() => handleCompareMistake(null)}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-medium cursor-pointer ${
                    !activeMistake
                      ? 'border border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                      : 'border border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  標準全景
                </button>
                {currentExercise.mistakes.map((mk) => {
                  const isThis = activeMistake?.id === mk.id;
                  return (
                    <button
                      key={mk.id}
                      type="button"
                      onClick={() => {
                        if (isThis) {
                          handleCompareMistake(mk, !showingWrongForm);
                        } else {
                          handleCompareMistake(mk, true);
                        }
                      }}
                      className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-medium cursor-pointer ${
                        isThis && showingWrongForm
                          ? 'border border-red-500/60 bg-red-500/25 text-red-200'
                          : isThis && !showingWrongForm
                          ? 'border border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                          : 'border border-slate-700 bg-slate-900 text-slate-400 hover:border-red-500/40 hover:text-red-200'
                      }`}
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {mk.label}
                      {isThis ? (showingWrongForm ? '（錯誤）' : '（正確）') : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
