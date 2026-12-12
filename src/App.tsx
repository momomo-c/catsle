import { useCallback, useEffect, useRef, useState } from 'react';
import { CatInfoCard } from './components/CatInfoCard';
import { DevGraphicsPanel } from './components/DevGraphicsPanel';
import { IslandNewsToast } from './components/IslandNewsToast';
import { IslandViewport } from './components/IslandViewport';
import { MinimalHud } from './components/MinimalHud';
import { OfflineLetterModal } from './components/OfflineLetterModal';
import { SettingsModal } from './components/SettingsModal';
import type { IslandScene, TimeSpeed, WorldHudInfo } from './game/IslandScene';
import { SoundManager, type AudioSettings } from './game/audio/soundManager';
import type { CatInfoCardData } from './game/cat/catTypes';
import type { GraphicsSettings } from './game/palette';
import {
  applyOfflineGrowth,
  clearSaveData,
  createDefaultSaveData,
  graphicsFromPresetAndPixel,
  loadSaveData,
  parseImportedSaveJson,
  writeSaveData,
  type IslandSaveData,
  type OfflineGrowthSummary,
  type QualityPreset,
  type UserSettingsSave,
} from './game/save/saveSystem';
import { useIslandState } from './state/useIslandState';

interface BootState {
  save: IslandSaveData;
  offlineSummary: OfflineGrowthSummary | null;
}

function createInitialBootState(): BootState {
  const { data, isExisting } = loadSaveData();
  if (!isExisting) {
    writeSaveData(data);
    return { save: data, offlineSummary: null };
  }
  const summary = applyOfflineGrowth(data, Date.now());
  writeSaveData(data);
  return { save: data, offlineSummary: summary };
}

export default function App() {
  const [bootState, setBootState] = useState<BootState>(() => createInitialBootState());
  const [sessionKey, setSessionKey] = useState(0);

  const soundRef = useRef<SoundManager | null>(null);
  if (!soundRef.current) {
    soundRef.current = new SoundManager(bootState.save.settings.audio);
  }
  const soundManager = soundRef.current;

  const sceneRef = useRef<IslandScene | null>(null);
  const { hudVisible, toggleHud, setZoomLevel, contextLost, setContextLost } = useIslandState();

  const [islandName, setIslandName] = useState(bootState.save.islandName);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(
    bootState.save.settings.audio,
  );
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>(
    bootState.save.settings.qualityPreset,
  );
  const [pixelStrength, setPixelStrength] = useState<number>(
    bootState.save.settings.pixelStrength,
  );
  const [graphicsSettings, setGraphicsSettings] = useState<GraphicsSettings>(
    bootState.save.settings.graphicsSettings,
  );

  const [timeSpeed, setTimeSpeed] = useState<TimeSpeed>(1);
  const [appreciationMode, setAppreciationMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [devPanelOpen, setDevPanelOpen] = useState(false);
  const [lowResSize, setLowResSize] = useState({ width: 960, height: 540 });

  const [worldInfo, setWorldInfo] = useState<WorldHudInfo>({
    day: 1,
    timeStr: '08:00',
    seasonLabel: '봄',
    weather: bootState.save.weather,
    weatherLabel: '맑음',
    catCount: 1,
  });

  const [selectedCat, setSelectedCat] = useState<CatInfoCardData | null>(null);
  const [followingCat, setFollowingCat] = useState(false);
  const [newsMessage, setNewsMessage] = useState<string | null>(null);
  const newsTimeoutRef = useRef<number | null>(null);
  const [offlineSummary, setOfflineSummary] = useState<OfflineGrowthSummary | null>(
    bootState.offlineSummary,
  );

  // Latest settings snapshot ref for background auto-save
  const saveMetaRef = useRef<{ islandName: string; settings: UserSettingsSave }>({
    islandName,
    settings: {
      audio: audioSettings,
      qualityPreset,
      pixelStrength,
      graphicsSettings,
    },
  });
  saveMetaRef.current = {
    islandName,
    settings: {
      audio: audioSettings,
      qualityPreset,
      pixelStrength,
      graphicsSettings,
    },
  };

  const persistNow = useCallback(() => {
    if (!sceneRef.current) return;
    const snap = sceneRef.current.getSaveSnapshot(
      saveMetaRef.current.islandName,
      saveMetaRef.current.settings,
    );
    writeSaveData(snap);
  }, []);

  // Unlock Web Audio safely on first user gesture anywhere in the app & dispose on unmount
  useEffect(() => {
    const unlock = () => soundManager.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      soundManager.dispose();
    };
  }, [soundManager]);

  // Auto-save every 10 real seconds + page hide / unload
  useEffect(() => {
    const interval = window.setInterval(persistNow, 10_000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        persistNow();
      }
    };
    const onBeforeUnload = () => persistNow();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [persistNow]);

  // Sync audio settings with SoundManager
  useEffect(() => {
    soundManager.updateSettings(audioSettings);
  }, [audioSettings, soundManager]);

  // Fullscreen state listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const showNews = useCallback((msg: string) => {
    setNewsMessage(msg);
    if (newsTimeoutRef.current !== null) {
      window.clearTimeout(newsTimeoutRef.current);
    }
    newsTimeoutRef.current = window.setTimeout(() => {
      setNewsMessage(null);
    }, 3200);
  }, []);

  const handleSelectSpeed = useCallback(
    (spd: TimeSpeed) => {
      soundManager.playUiClick();
      setTimeSpeed(spd);
      sceneRef.current?.setTimeSpeed(spd);
    },
    [soundManager],
  );

  const handleToggleMute = useCallback(() => {
    soundManager.unlock();
    setAudioSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      if (!next.muted) soundManager.playUiClick();
      return next;
    });
  }, [soundManager]);

  const handleToggleFullscreen = useCallback(() => {
    soundManager.playUiClick();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [soundManager]);

  const handleEnterAppreciation = useCallback(() => {
    soundManager.playUiClick();
    setSelectedCat(null);
    setSettingsOpen(false);
    setAppreciationMode(true);
    sceneRef.current?.setAppreciationMode(true);
  }, [soundManager]);

  const handleExitAppreciation = useCallback(() => {
    setAppreciationMode(false);
    sceneRef.current?.setAppreciationMode(false);
  }, []);

  const handlePitchFromOrbit = useCallback((pitchDeg: number) => {
    setGraphicsSettings((prev) =>
      prev.cameraPitchDeg === pitchDeg ? prev : { ...prev, cameraPitchDeg: pitchDeg },
    );
  }, []);

  const handleCatInfoUpdate = useCallback((info: CatInfoCardData) => {
    setSelectedCat((prev) => (prev ? info : null));
  }, []);

  const handleQualityChange = useCallback((preset: QualityPreset) => {
    setQualityPreset(preset);
    setGraphicsSettings((prev) => graphicsFromPresetAndPixel(preset, pixelStrength, prev));
  }, [pixelStrength]);

  const handlePixelStrengthChange = useCallback(
    (val: number) => {
      setPixelStrength(val);
      setGraphicsSettings((prev) => graphicsFromPresetAndPixel(qualityPreset, val, prev));
    },
    [qualityPreset],
  );

  const handleExportSave = useCallback(() => {
    const snap = sceneRef.current
      ? sceneRef.current.getSaveSnapshot(islandName, saveMetaRef.current.settings)
      : bootState.save;
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `najakseom-day${worldInfo.day}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [bootState.save, islandName, worldInfo.day]);

  const handleImportSaveText = useCallback(
    (jsonText: string): boolean => {
      const parsed = parseImportedSaveJson(jsonText);
      if (!parsed) return false;
      writeSaveData(parsed);
      setBootState({ save: parsed, offlineSummary: null });
      setIslandName(parsed.islandName);
      setAudioSettings(parsed.settings.audio);
      setQualityPreset(parsed.settings.qualityPreset);
      setPixelStrength(parsed.settings.pixelStrength);
      setGraphicsSettings(parsed.settings.graphicsSettings);
      setSelectedCat(null);
      setFollowingCat(false);
      setTimeSpeed(1);
      setSessionKey((k) => k + 1);
      setSettingsOpen(false);
      showNews('저장 데이터를 성공적으로 불러왔어요.');
      return true;
    },
    [showNews],
  );

  const handleResetIsland = useCallback(() => {
    clearSaveData();
    const fresh = createDefaultSaveData(202604);
    writeSaveData(fresh);
    setBootState({ save: fresh, offlineSummary: null });
    setIslandName(fresh.islandName);
    setAudioSettings(fresh.settings.audio);
    setQualityPreset(fresh.settings.qualityPreset);
    setPixelStrength(fresh.settings.pixelStrength);
    setGraphicsSettings(fresh.settings.graphicsSettings);
    setSelectedCat(null);
    setFollowingCat(false);
    setTimeSpeed(1);
    setSessionKey((k) => k + 1);
    setSettingsOpen(false);
    showNews('섬이 처음 모습으로 돌아왔어요.');
  }, [showNews]);

  // Global hotkeys
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'Escape') {
        if (appreciationMode) {
          handleExitAppreciation();
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (selectedCat) {
          setSelectedCat(null);
        }
      } else if (e.key === 'g' || e.key === 'G') {
        setDevPanelOpen((prev) => !prev);
      } else if (e.key === 'h' || e.key === 'H') {
        if (appreciationMode) {
          handleExitAppreciation();
        } else {
          toggleHud();
        }
      } else if (e.key === 'r' || e.key === 'R') {
        if (appreciationMode) handleExitAppreciation();
        sceneRef.current?.resetCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appreciationMode, handleExitAppreciation, selectedCat, settingsOpen, toggleHud]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#DCEDE8]">
      <IslandViewport
        seed={bootState.save.seed}
        sessionKey={sessionKey}
        initialSave={bootState.save}
        soundManager={soundManager}
        graphicsSettings={graphicsSettings}
        sceneRef={sceneRef}
        onZoomChange={setZoomLevel}
        onLowResChange={setLowResSize}
        onPitchChange={handlePitchFromOrbit}
        onWorldInfoChange={setWorldInfo}
        onCatClicked={(info) => setSelectedCat(info)}
        onCatInfoUpdate={handleCatInfoUpdate}
        onFollowCatChange={setFollowingCat}
        onIslandNews={showNews}
        onMilestoneSaved={persistNow}
        onContextLost={() => setContextLost(true)}
        onContextRestored={() => setContextLost(false)}
      />

      {contextLost && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#DCEDE8]/95 p-6 text-center">
          <div className="retro-panel max-w-sm rounded-2xl px-6 py-5">
            <p className="text-sm font-semibold text-[#422E1E]">
              3D 그래픽 컨텍스트가 일시 중단되었습니다
            </p>
            <p className="mt-1.5 text-xs text-[#6E533A]">
              잠시 후 자동으로 복구되거나 페이지를 새로고침해 주세요.
            </p>
          </div>
        </div>
      )}

      <MinimalHud
        islandName={islandName}
        worldInfo={worldInfo}
        timeSpeed={timeSpeed}
        muted={audioSettings.muted}
        isFullscreen={isFullscreen}
        appreciationMode={appreciationMode}
        hudVisible={hudVisible}
        onSelectSpeed={handleSelectSpeed}
        onToggleMute={handleToggleMute}
        onOpenSettings={() => {
          soundManager.playUiClick();
          setSettingsOpen(true);
        }}
        onToggleFullscreen={handleToggleFullscreen}
        onResetCamera={() => {
          soundManager.playUiClick();
          sceneRef.current?.resetCamera();
        }}
        onEnterAppreciationMode={handleEnterAppreciation}
        onExitAppreciationMode={handleExitAppreciation}
      />

      {!appreciationMode && hudVisible && (
        <>
          <IslandNewsToast message={newsMessage} />
          <CatInfoCard
            cat={selectedCat}
            following={followingCat}
            onToggleFollow={() => {
              soundManager.playUiClick();
              const next = !followingCat;
              setFollowingCat(next);
              sceneRef.current?.setFollowCat(next);
            }}
            onClose={() => {
              soundManager.playUiClick();
              setSelectedCat(null);
            }}
          />
        </>
      )}

      <SettingsModal
        isOpen={settingsOpen}
        islandName={islandName}
        audio={audioSettings}
        qualityPreset={qualityPreset}
        pixelStrength={pixelStrength}
        onClose={() => setSettingsOpen(false)}
        onChangeIslandName={(nextName) => {
          setIslandName(nextName);
          window.setTimeout(persistNow, 50);
        }}
        onChangeAudio={setAudioSettings}
        onChangeQuality={handleQualityChange}
        onChangePixelStrength={handlePixelStrengthChange}
        onViewWholeIsland={() => sceneRef.current?.viewWholeIsland()}
        onEnterAppreciationMode={handleEnterAppreciation}
        onExportSave={handleExportSave}
        onImportSaveText={handleImportSaveText}
        onResetIsland={handleResetIsland}
      />

      <OfflineLetterModal
        summary={offlineSummary}
        onClose={() => {
          soundManager.unlock();
          soundManager.playUiClick();
          setOfflineSummary(null);
        }}
      />

      <DevGraphicsPanel
        isOpen={devPanelOpen}
        settings={graphicsSettings}
        lowResSize={lowResSize}
        onChange={setGraphicsSettings}
        onClose={() => setDevPanelOpen(false)}
      />
    </main>
  );
}
