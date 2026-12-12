import { useCallback, useState } from 'react';
import type { IslandWorldState } from '../game/types';

const INITIAL_WORLD_STATE: IslandWorldState = {
  seed: 202604,
  islandName: '나작섬',
  dayCount: 1,
  weather: {
    timeOfDay: 'day',
    windStrength: 0.45,
    cloudSpeed: 1.0,
    fogDensity: 0.0062,
  },
  residents: [
    {
      id: 'cheese',
      name: '치즈',
      role: '개척자',
      position: [1.72, 1.62, 1.48],
      state: 'idle',
    },
  ],
  buildings: [
    {
      id: 'camp-tent-1',
      kind: 'tent',
      level: 1,
      position: [0.85, 1.76, 0.65],
      rotationY: Math.PI * 0.22,
    },
    {
      id: 'camp-fire-1',
      kind: 'campfire',
      level: 1,
      position: [2.55, 1.76, 1.85],
      rotationY: 0.3,
    },
  ],
};

export function useIslandState() {
  const [worldState, setWorldState] = useState<IslandWorldState>(INITIAL_WORLD_STATE);
  const [hudVisible, setHudVisible] = useState(true);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [contextLost, setContextLost] = useState(false);

  const toggleHud = useCallback(() => {
    setHudVisible((prev) => !prev);
  }, []);

  return {
    worldState,
    setWorldState,
    hudVisible,
    toggleHud,
    zoomLevel,
    setZoomLevel,
    contextLost,
    setContextLost,
  };
}
