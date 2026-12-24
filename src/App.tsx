import { ErrorBoundary } from './components/ErrorBoundary';
import { SceneCanvas } from './components/scene/SceneCanvas';
import { ActionScrubber } from './components/ui/ActionScrubber';
import { InjuryAlertOverlay } from './components/ui/InjuryAlertOverlay';
import { InspectorPanel } from './components/ui/InspectorPanel';
import { JointTouchPad } from './components/ui/JointTouchPad';
import { LayerToolbar } from './components/ui/LayerToolbar';
import { MacroHUD } from './components/ui/MacroHUD';
import { MuscleHeatmapHUD } from './components/ui/MuscleHeatmapHUD';
import { SpatialForcePad } from './components/ui/SpatialForcePad';
import { TalktoFitLibraryView } from './components/ui/TalktoFitLibraryView';
import { TopBar } from './components/ui/TopBar';
import { useSimStore } from './store/useSimStore';

export function App() {
  const appMode = useSimStore((s) => s.appMode);

  return (
    <ErrorBoundary>
      <div
        translate="no"
        className="notranslate flex h-dvh w-screen flex-col overflow-hidden bg-[#090d16] text-slate-100 select-none"
      >
        <TopBar />
        <main className="relative flex-1 overflow-hidden">
          {appMode === 'library680' ? (
            <TalktoFitLibraryView />
          ) : (
            <>
              <SceneCanvas />
              <LayerToolbar />
              <InjuryAlertOverlay />
              <MacroHUD />
              <MuscleHeatmapHUD />
              <JointTouchPad />
              <ActionScrubber />
              <SpatialForcePad />
              <InspectorPanel />
            </>
          )}
        </main>
      </div>
    </ErrorBoundary>
  );
}

export default App;
