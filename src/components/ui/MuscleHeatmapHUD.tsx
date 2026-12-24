import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useState } from 'react';
import { ACTION_TRAJECTORIES } from '../../data/actionTrajectories';
import { useSimStore } from '../../store/useSimStore';

export function MuscleHeatmapHUD() {
  const muscleEffectMode = useSimStore((s) => s.muscleEffectMode);
  const muscleStrainSubMode = useSimStore((s) => s.muscleStrainSubMode);
  const setMuscleStrainSubMode = useSimStore((s) => s.setMuscleStrainSubMode);
  const isolatedMuscleLabel = useSimStore((s) => s.isolatedMuscleLabel);
  const setIsolatedMuscleLabel = useSimStore((s) => s.setIsolatedMuscleLabel);
  const activePresetId = useSimStore((s) => s.activePresetId);
  const externalExercise = useSimStore((s) => s.externalExercise);
  const summary = useSimStore((s) => s.muscleStrainSummary);
  const [summaryOpen, setSummaryOpen] = useState(true);

  if (muscleEffectMode !== 'strain') return null;

  const hasActionScrubber = Boolean(
    (activePresetId && ACTION_TRAJECTORIES[activePresetId]) ||
      (externalExercise && activePresetId === externalExercise.goodTrajectory.presetId)
  );
  const topCList = summary.topContracting.slice(0, 3);
  const topSList = summary.topStretching.slice(0, 2);
  const hasActive = topCList.length > 0 || topSList.length > 0;
  const isActiveMode = muscleStrainSubMode === 'activeTension';

  const toggleIsolate = (zhName: string) => {
    setIsolatedMuscleLabel(isolatedMuscleLabel === zhName ? null : zhName);
  };

  return (
    <div
      data-testid="muscle-heatmap-hud"
      className={`pointer-events-auto absolute left-3 ${
        hasActionScrubber ? 'bottom-[136px] md:bottom-24' : 'bottom-14 md:bottom-4'
      } z-20 flex flex-col items-start gap-1 max-w-[380px]`}
    >
      {/* 主動發力 / 幾何伸長 子模式切換 + 單一肌群聚焦取消 */}
      <div className="flex flex-wrap items-center gap-1">
        <div className="flex items-center rounded-full border border-slate-700/80 bg-slate-950/88 p-0.5 text-[10px] shadow-lg backdrop-blur-md">
          <button
            type="button"
            data-testid="strain-submode-activeTension"
            onClick={() => setMuscleStrainSubMode('activeTension')}
            className={`rounded-full px-2 py-0.5 font-medium transition-colors cursor-pointer ${
              isActiveMode
                ? 'bg-amber-500/25 text-amber-200 border border-amber-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            主動發力
          </button>
          <button
            type="button"
            data-testid="strain-submode-geometric"
            onClick={() => setMuscleStrainSubMode('geometric')}
            className={`rounded-full px-2 py-0.5 font-medium transition-colors cursor-pointer ${
              !isActiveMode
                ? 'bg-sky-500/25 text-sky-200 border border-sky-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            幾何伸長
          </button>
        </div>

        {isolatedMuscleLabel && (
          <button
            type="button"
            data-testid="clear-isolated-muscle"
            onClick={() => setIsolatedMuscleLabel(null)}
            className="flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[10px] font-medium text-amber-100 shadow-lg backdrop-blur-md hover:bg-amber-500/30 cursor-pointer"
          >
            <span>聚焦：{isolatedMuscleLabel}</span>
            <X className="h-2.5 w-2.5" />
          </button>
        )}
      </div>

      {hasActive && (
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/88 px-2 py-1 text-[10px] shadow-lg backdrop-blur-md">
          {summaryOpen ? (
            <div className="flex flex-wrap items-center gap-1 leading-tight">
              {topCList.length > 0 && (
                <>
                  <span className="text-amber-300/80 font-medium">
                    {isActiveMode ? '主動發力' : '縮短'}：
                  </span>
                  {topCList.map((m) => {
                    const selected = isolatedMuscleLabel === m.zhName;
                    return (
                      <button
                        key={m.zhName}
                        type="button"
                        onClick={() => toggleIsolate(m.zhName)}
                        title="點擊單獨聚焦此肌群"
                        className={`rounded px-1.5 py-0.5 font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'bg-amber-500/35 text-amber-100 ring-1 ring-amber-400'
                            : 'bg-amber-500/10 text-amber-300 hover:bg-amber-500/25'
                        }`}
                      >
                        {m.zhName} {m.percentText}
                      </button>
                    );
                  })}
                </>
              )}
              {topSList.length > 0 && (
                <>
                  <span className="text-sky-300/80 font-medium">
                    {isActiveMode ? '離心／伸展' : '拉伸'}：
                  </span>
                  {topSList.map((m) => {
                    const selected = isolatedMuscleLabel === m.zhName;
                    return (
                      <button
                        key={m.zhName}
                        type="button"
                        onClick={() => toggleIsolate(m.zhName)}
                        title="點擊單獨聚焦此肌群"
                        className={`rounded px-1.5 py-0.5 font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'bg-sky-500/35 text-sky-100 ring-1 ring-sky-400'
                            : 'bg-sky-500/10 text-sky-300 hover:bg-sky-500/25'
                        }`}
                      >
                        {m.zhName} {m.percentText}
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          ) : (
            <span className="text-slate-300 font-medium">肌群即時摘要（點擊可聚焦）</span>
          )}
          <button
            type="button"
            onClick={() => setSummaryOpen((v) => !v)}
            aria-label={summaryOpen ? '收合摘要' : '展開摘要'}
            className="shrink-0 text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            {summaryOpen ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronUp className="h-3 w-3" />
            )}
          </button>
        </div>
      )}

      {/* 緊湊漸變色階圖例條 (高度 <= 28px) */}
      <div className="flex h-7 items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-950/88 px-2.5 text-[10px] text-slate-200 shadow-lg backdrop-blur-md">
        <span className="shrink-0 font-medium text-amber-300">
          {isActiveMode ? '主動發力 ◀' : '收縮(橘) ◀'}
        </span>
        <div
          className="h-2 w-20 rounded-full border border-white/10"
          style={{
            background:
              'linear-gradient(90deg, #ea580c 0%, #f59e0b 22%, #5c3f3e 50%, #06b6d4 72%, #2563eb 88%, #db2777 100%)',
          }}
        />
        <span className="shrink-0 font-medium text-sky-300">
          {isActiveMode ? '▶ 離心／伸展' : '▶ 拉伸(藍)'}
        </span>
      </div>
    </div>
  );
}
