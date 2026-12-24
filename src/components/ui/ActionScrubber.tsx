import { AlertTriangle, CheckCircle2, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ACTION_TRAJECTORIES, interpolatePoseSlerp } from '../../data/actionTrajectories';
import { PRESET_MISTAKES } from '../../data/presetMistakes';
import { useSimStore } from '../../store/useSimStore';

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5];

export function ActionScrubber() {
  const activePresetId = useSimStore((s) => s.activePresetId);
  const externalExercise = useSimStore((s) => s.externalExercise);
  const playbackSpeed = useSimStore((s) => s.playbackSpeed);
  const setPlaybackSpeed = useSimStore((s) => s.setPlaybackSpeed);
  const activeMistakeId = useSimStore((s) => s.activeMistakeId);
  const setActiveMistakeId = useSimStore((s) => s.setActiveMistakeId);

  const isExternal = Boolean(
    externalExercise && activePresetId === externalExercise.goodTrajectory.presetId
  );

  const trajectory = isExternal && externalExercise
    ? activeMistakeId && externalExercise.mistakeTrajectories[activeMistakeId]
      ? externalExercise.mistakeTrajectories[activeMistakeId]
      : externalExercise.goodTrajectory
    : activePresetId
    ? ACTION_TRAJECTORIES[activePresetId]
    : undefined;

  const mistakes = isExternal && externalExercise
    ? externalExercise.mistakes
        .filter((mk) => Boolean(externalExercise.mistakeTrajectories[mk.id]))
        .map((mk) => ({
          id: mk.id,
          nameZh: mk.label,
          descriptionZh: `已將 TalktoFit 開源「${mk.label}」錯誤軌跡重定向至 476 條解剖肌肉模型，可即時觀察關節力矩與受傷警示差異。`,
        }))
    : activePresetId
    ? PRESET_MISTAKES[activePresetId] ?? []
    : [];
  const activeMistake = mistakes.find((m) => m.id === activeMistakeId) ?? null;

  const [progress, setProgress] = useState(1);
  const [playing, setPlaying] = useState(false);
  const progressRef = useRef(1);
  const dirRef = useRef(-1);
  const speedRef = useRef(playbackSpeed);

  useEffect(() => {
    speedRef.current = playbackSpeed;
  }, [playbackSpeed]);

  useEffect(() => {
    progressRef.current = 1;
    dirRef.current = -1;
    setProgress(1);
    setPlaying(false);
  }, [activePresetId]);

  useEffect(() => {
    if (!playing || !trajectory) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let next = progressRef.current + dirRef.current * dt * 0.45 * speedRef.current;
      if (next >= 1) {
        next = 1;
        dirRef.current = -1;
      } else if (next <= 0) {
        next = 0;
        dirRef.current = 1;
      }
      progressRef.current = next;
      setProgress(next);
      const pose = interpolatePoseSlerp(trajectory.keyframes, next);
      useSimStore.getState().setTrajectoryPose(pose);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, trajectory]);

  if (!trajectory) return null;

  const currentStage =
    trajectory.keyframes.reduce((best, kf) =>
      Math.abs(kf.t - progress) < Math.abs(best.t - progress) ? kf : best
    )?.label ?? '';

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackSpeed);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackSpeed(next);
  };

  return (
    <div
      data-testid="action-scrubber"
      className="pointer-events-auto absolute bottom-14 md:bottom-4 left-1/2 z-20 flex w-[94%] max-w-lg -translate-x-1/2 flex-col gap-1.5"
    >
      {/* 正確姿勢 vs 常見錯誤 對比條 */}
      {mistakes.length > 0 && (
        <div
          data-testid="mistake-compare-bar"
          className="flex flex-col gap-1 rounded-xl border border-slate-700/80 bg-slate-950/90 px-2.5 py-1.5 shadow-xl backdrop-blur-md"
        >
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            <button
              type="button"
              data-testid="form-good-btn"
              onClick={() => setActiveMistakeId(null)}
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                !activeMistakeId
                  ? 'border border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                  : 'border border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              <CheckCircle2 className="h-3 w-3" />
              標準姿勢
            </button>
            {mistakes.map((m) => {
              const selected = activeMistakeId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`form-mistake-${m.id}`}
                  onClick={() => setActiveMistakeId(selected ? null : m.id)}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'border border-red-500/60 bg-red-500/25 text-red-200'
                      : 'border border-slate-700 bg-slate-900 text-slate-400 hover:border-red-500/40 hover:text-red-200'
                  }`}
                >
                  <AlertTriangle className="h-3 w-3" />
                  錯誤：{m.nameZh}
                </button>
              );
            })}
          </div>
          {activeMistake && (
            <p className="text-[10px] leading-snug text-red-200/90">
              {activeMistake.descriptionZh}
            </p>
          )}
        </div>
      )}

      {/* 播放控制 + 倍速 + 進度條 */}
      <div className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 shadow-2xl backdrop-blur-md">
        <button
          type="button"
          data-testid="action-scrubber-play"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? '暫停' : '播放'}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 cursor-pointer"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          data-testid="action-scrubber-speed"
          onClick={cycleSpeed}
          title="切換播放倍速"
          className="shrink-0 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[10px] font-semibold text-slate-200 hover:border-sky-500 hover:text-sky-200 cursor-pointer"
        >
          {playbackSpeed}x
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-semibold text-slate-200 truncate">{trajectory.title}</span>
            <span className="font-mono text-sky-300">
              {currentStage} · {Math.round(progress * 100)}%
            </span>
          </div>
          <input
            type="range"
            data-testid="action-scrubber-slider"
            min={0}
            max={100}
            step={1}
            value={Math.round(progress * 100)}
            onChange={(e) => {
              setPlaying(false);
              const t = Number(e.target.value) / 100;
              progressRef.current = t;
              dirRef.current = t >= 1 ? -1 : 1;
              setProgress(t);
              const pose = interpolatePoseSlerp(trajectory.keyframes, t);
              useSimStore.getState().setTrajectoryPose(pose);
            }}
            className="h-1.5 w-full accent-sky-400 cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}
