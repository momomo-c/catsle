import { useEffect, useRef } from 'react';
import { IslandScene, type WorldHudInfo } from '../game/IslandScene';
import type { SoundManager } from '../game/audio/soundManager';
import type { CatInfoCardData } from '../game/cat/catTypes';
import type { GraphicsSettings } from '../game/palette';
import type { IslandSaveData } from '../game/save/saveSystem';

interface IslandViewportProps {
  seed: number;
  sessionKey: number;
  initialSave: IslandSaveData;
  soundManager: SoundManager;
  graphicsSettings: GraphicsSettings;
  sceneRef: React.MutableRefObject<IslandScene | null>;
  onZoomChange: (zoom: number) => void;
  onLowResChange: (size: { width: number; height: number }) => void;
  onPitchChange: (pitchDeg: number) => void;
  onWorldInfoChange: (info: WorldHudInfo) => void;
  onCatClicked: (info: CatInfoCardData) => void;
  onCatInfoUpdate: (info: CatInfoCardData) => void;
  onFollowCatChange: (following: boolean) => void;
  onIslandNews: (message: string) => void;
  onMilestoneSaved: () => void;
  onContextLost: () => void;
  onContextRestored: () => void;
}

export function IslandViewport({
  seed,
  sessionKey,
  initialSave,
  soundManager,
  graphicsSettings,
  sceneRef,
  onZoomChange,
  onLowResChange,
  onPitchChange,
  onWorldInfoChange,
  onCatClicked,
  onCatInfoUpdate,
  onFollowCatChange,
  onIslandNews,
  onMilestoneSaved,
  onContextLost,
  onContextRestored,
}: IslandViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const initialSettingsRef = useRef(graphicsSettings);
  const initialSaveRef = useRef(initialSave);
  initialSaveRef.current = initialSave;
  initialSettingsRef.current = graphicsSettings;

  const callbacksRef = useRef({
    onZoomChange,
    onLowResChange,
    onPitchChange,
    onWorldInfoChange,
    onCatClicked,
    onCatInfoUpdate,
    onFollowCatChange,
    onIslandNews,
    onMilestoneSaved,
    onContextLost,
    onContextRestored,
  });
  callbacksRef.current = {
    onZoomChange,
    onLowResChange,
    onPitchChange,
    onWorldInfoChange,
    onCatClicked,
    onCatInfoUpdate,
    onFollowCatChange,
    onIslandNews,
    onMilestoneSaved,
    onContextLost,
    onContextRestored,
  };

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const instance = new IslandScene(
      el,
      seed,
      initialSettingsRef.current,
      {
        onZoomChange: (z) => callbacksRef.current.onZoomChange(z),
        onLowResChange: (s) => callbacksRef.current.onLowResChange(s),
        onPitchChange: (p) => callbacksRef.current.onPitchChange(p),
        onWorldInfoChange: (info) => callbacksRef.current.onWorldInfoChange(info),
        onCatClicked: (info) => callbacksRef.current.onCatClicked(info),
        onCatInfoUpdate: (info) => callbacksRef.current.onCatInfoUpdate(info),
        onFollowCatChange: (f) => callbacksRef.current.onFollowCatChange(f),
        onIslandNews: (msg) => callbacksRef.current.onIslandNews(msg),
        onMilestoneSaved: () => callbacksRef.current.onMilestoneSaved(),
        onContextLost: () => callbacksRef.current.onContextLost(),
        onContextRestored: () => callbacksRef.current.onContextRestored(),
      },
      initialSaveRef.current,
      soundManager,
    );
    sceneRef.current = instance;

    return () => {
      sceneRef.current = null;
      instance.dispose();
    };
  }, [seed, sessionKey, sceneRef, soundManager]);

  useEffect(() => {
    sceneRef.current?.updateGraphicsSettings(graphicsSettings);
  }, [graphicsSettings, sceneRef]);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 h-full w-full cursor-grab active:cursor-grabbing"
      aria-label="나작섬 3D 월드 뷰포트"
    />
  );
}
