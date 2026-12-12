import type { AudioSettings } from '../audio/soundManager';
import { DEFAULT_AUDIO_SETTINGS } from '../audio/soundManager';
import type { CatActivity } from '../cat/catTypes';
import { DEFAULT_GRAPHICS_SETTINGS, type GraphicsSettings } from '../palette';
import type { ResourceCounts } from '../resources/resourceTypes';
import type { IslandId, ProjectId } from '../world/islandExpansion';
import type { WeatherKind } from '../world/weatherSystem';

export const SAVE_STORAGE_KEY = 'najakseom_save_v1';
const MAX_OFFLINE_REAL_SECONDS = 8 * 3600; // Max 8 real hours

export type QualityPreset = 'low' | 'medium' | 'high';

export interface ProjectProgressSave {
  id: ProjectId;
  woodDelivered: number;
  stoneDelivered: number;
  completed: boolean;
}

export interface CatSaveData {
  posX: number;
  posZ: number;
  yaw: number;
  energy: number;
  fullness: number;
  happiness: number;
  affinity: number;
  activity: CatActivity;
}

export interface UserSettingsSave {
  audio: AudioSettings;
  qualityPreset: QualityPreset;
  pixelStrength: number; // 0..100 (higher = chunkier retro pixelation & stronger dither)
  graphicsSettings: GraphicsSettings;
}

export interface IslandSaveData {
  version: 1;
  islandName: string;
  seed: number;
  lastSavedAt: number;
  totalGameMinutes: number;
  weather: WeatherKind;
  nextWeatherGameMinute: number;
  resources: ResourceCounts;
  projects: ProjectProgressSave[];
  unlockedIslands: IslandId[];
  cat: CatSaveData;
  settings: UserSettingsSave;
}

export interface OfflineGrowthSummary {
  elapsedRealSeconds: number;
  elapsedGameHours: number;
  lines: string[];
}

export function createDefaultProjects(): ProjectProgressSave[] {
  return [
    { id: 'plaza', woodDelivered: 0, stoneDelivered: 0, completed: false },
    { id: 'bridge_fish', woodDelivered: 0, stoneDelivered: 0, completed: false },
    { id: 'bridge_flower', woodDelivered: 0, stoneDelivered: 0, completed: false },
    { id: 'bridge_wheat', woodDelivered: 0, stoneDelivered: 0, completed: false },
    { id: 'bridge_star', woodDelivered: 0, stoneDelivered: 0, completed: false },
  ];
}

export function graphicsFromPresetAndPixel(
  qualityPreset: QualityPreset,
  pixelStrength: number,
  prev: GraphicsSettings = DEFAULT_GRAPHICS_SETTINGS,
): GraphicsSettings {
  const p = Math.max(0, Math.min(100, pixelStrength)) / 100;
  const maxScale = qualityPreset === 'low' ? 0.6 : qualityPreset === 'medium' ? 0.8 : 1.0;
  const minScale = qualityPreset === 'low' ? 0.25 : 0.3;
  const resolutionScale = Number((maxScale - p * (maxScale - minScale)).toFixed(2));
  const ditherStrength = Number((0.06 + p * 0.22).toFixed(2));
  const shadowIntensity =
    qualityPreset === 'low' ? 0.0 : qualityPreset === 'medium' ? 0.85 : 1.0;
  return {
    ...prev,
    resolutionScale,
    ditherStrength,
    shadowIntensity,
    antialiasing: false,
  };
}

export function createDefaultSaveData(seed = 202604): IslandSaveData {
  const qualityPreset: QualityPreset = 'medium';
  const pixelStrength = 55;
  return {
    version: 1,
    islandName: '나작섬',
    seed,
    lastSavedAt: Date.now(),
    totalGameMinutes: 8 * 60, // Day 1 08:00
    weather: 'sunny',
    nextWeatherGameMinute: 8 * 60 + 300,
    resources: { wood: 0, stone: 0, fish: 0, berry: 0 },
    projects: createDefaultProjects(),
    unlockedIslands: [],
    cat: {
      posX: 1.72,
      posZ: 1.48,
      yaw: 0.55,
      energy: 82,
      fullness: 76,
      happiness: 84,
      affinity: 15,
      activity: 'tent_rest',
    },
    settings: {
      audio: { ...DEFAULT_AUDIO_SETTINGS },
      qualityPreset,
      pixelStrength,
      graphicsSettings: graphicsFromPresetAndPixel(qualityPreset, pixelStrength),
    },
  };
}

function sanitizeSave(raw: unknown): IslandSaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<IslandSaveData>;
  if (obj.version !== 1 || typeof obj.totalGameMinutes !== 'number') return null;

  const fallback = createDefaultSaveData(typeof obj.seed === 'number' ? obj.seed : 202604);
  const qualityPreset: QualityPreset =
    obj.settings?.qualityPreset === 'low' ||
    obj.settings?.qualityPreset === 'medium' ||
    obj.settings?.qualityPreset === 'high'
      ? obj.settings.qualityPreset
      : fallback.settings.qualityPreset;
  const pixelStrength =
    typeof obj.settings?.pixelStrength === 'number'
      ? Math.max(0, Math.min(100, obj.settings.pixelStrength))
      : fallback.settings.pixelStrength;

  return {
    version: 1,
    islandName:
      typeof obj.islandName === 'string' && obj.islandName.trim().length > 0
        ? obj.islandName.trim().slice(0, 16)
        : fallback.islandName,
    seed: typeof obj.seed === 'number' ? obj.seed : fallback.seed,
    lastSavedAt: typeof obj.lastSavedAt === 'number' ? obj.lastSavedAt : Date.now(),
    totalGameMinutes: Math.max(480, obj.totalGameMinutes),
    weather:
      obj.weather === 'sunny' ||
      obj.weather === 'cloudy' ||
      obj.weather === 'rain' ||
      obj.weather === 'fog'
        ? obj.weather
        : 'sunny',
    nextWeatherGameMinute:
      typeof obj.nextWeatherGameMinute === 'number'
        ? obj.nextWeatherGameMinute
        : Math.max(480, obj.totalGameMinutes) + 240,
    resources: {
      wood: Math.max(0, Math.floor(obj.resources?.wood ?? 0)),
      stone: Math.max(0, Math.floor(obj.resources?.stone ?? 0)),
      fish: Math.max(0, Math.floor(obj.resources?.fish ?? 0)),
      berry: Math.max(0, Math.floor(obj.resources?.berry ?? 0)),
    },
    projects:
      Array.isArray(obj.projects) && obj.projects.length === 5
        ? obj.projects.map((p, idx) => ({
            id: fallback.projects[idx].id,
            woodDelivered: Math.max(0, Math.floor(p?.woodDelivered ?? 0)),
            stoneDelivered: Math.max(0, Math.floor(p?.stoneDelivered ?? 0)),
            completed: Boolean(p?.completed),
          }))
        : fallback.projects,
    unlockedIslands: Array.isArray(obj.unlockedIslands)
      ? obj.unlockedIslands.filter(
          (id): id is IslandId =>
            id === 'fish' || id === 'flower' || id === 'wheat' || id === 'star',
        )
      : [],
    cat: {
      posX: typeof obj.cat?.posX === 'number' ? obj.cat.posX : fallback.cat.posX,
      posZ: typeof obj.cat?.posZ === 'number' ? obj.cat.posZ : fallback.cat.posZ,
      yaw: typeof obj.cat?.yaw === 'number' ? obj.cat.yaw : fallback.cat.yaw,
      energy: Math.max(10, Math.min(100, obj.cat?.energy ?? fallback.cat.energy)),
      fullness: Math.max(15, Math.min(100, obj.cat?.fullness ?? fallback.cat.fullness)),
      happiness: Math.max(20, Math.min(100, obj.cat?.happiness ?? fallback.cat.happiness)),
      affinity: Math.max(0, Math.min(100, obj.cat?.affinity ?? fallback.cat.affinity)),
      activity: obj.cat?.activity ?? 'tent_rest',
    },
    settings: {
      audio: {
        bgmVolume: Math.max(0, Math.min(1, obj.settings?.audio?.bgmVolume ?? DEFAULT_AUDIO_SETTINGS.bgmVolume)),
        ambienceVolume: Math.max(
          0,
          Math.min(1, obj.settings?.audio?.ambienceVolume ?? DEFAULT_AUDIO_SETTINGS.ambienceVolume),
        ),
        sfxVolume: Math.max(0, Math.min(1, obj.settings?.audio?.sfxVolume ?? DEFAULT_AUDIO_SETTINGS.sfxVolume)),
        muted: Boolean(obj.settings?.audio?.muted),
      },
      qualityPreset,
      pixelStrength,
      graphicsSettings: {
        ...DEFAULT_GRAPHICS_SETTINGS,
        ...(obj.settings?.graphicsSettings ?? {}),
      },
    },
  };
}

export function loadSaveData(): { data: IslandSaveData; isExisting: boolean } {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return { data: createDefaultSaveData(), isExisting: false };
    const parsed = sanitizeSave(JSON.parse(raw));
    if (!parsed) return { data: createDefaultSaveData(), isExisting: false };
    return { data: parsed, isExisting: true };
  } catch {
    return { data: createDefaultSaveData(), isExisting: false };
  }
}

export function writeSaveData(data: IslandSaveData): void {
  try {
    const payload: IslandSaveData = {
      ...data,
      lastSavedAt: Date.now(),
    };
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearSaveData(): void {
  try {
    window.localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function parseImportedSaveJson(text: string): IslandSaveData | null {
  try {
    return sanitizeSave(JSON.parse(text));
  } catch {
    return null;
  }
}

const PROJECT_COSTS: Record<ProjectId, { wood: number; stone: number; completeLabel: string; unlockOnComplete?: IslandId }> = {
  plaza: {
    wood: 2,
    stone: 2,
    completeLabel: '마을 광장이 완성됐어요.',
    unlockOnComplete: 'fish',
  },
  bridge_fish: {
    wood: 3,
    stone: 1,
    completeLabel: '물고기 섬으로 가는 나무 다리가 놓였어요.',
    unlockOnComplete: 'flower',
  },
  bridge_flower: {
    wood: 3,
    stone: 1,
    completeLabel: '꽃잠 섬으로 가는 나무 다리가 놓였어요.',
    unlockOnComplete: 'wheat',
  },
  bridge_wheat: {
    wood: 3,
    stone: 2,
    completeLabel: '밀밭 섬으로 가는 나무 다리가 놓였어요.',
    unlockOnComplete: 'star',
  },
  bridge_star: {
    wood: 3,
    stone: 2,
    completeLabel: '별빛 섬으로 가는 나무 다리가 완성됐어요.',
  },
};

/**
 * Lightweight summary calculation for offline time (capped at 8 real hours).
 * 1 real hour = 60 game hours (3600 game minutes).
 * Mutates `save` in place and returns factual welcome-back letter lines if meaningful changes happened.
 */
export function applyOfflineGrowth(
  save: IslandSaveData,
  nowMs: number = Date.now(),
): OfflineGrowthSummary | null {
  const rawElapsedSec = Math.max(0, (nowMs - save.lastSavedAt) / 1000);
  const elapsedRealSec = Math.min(MAX_OFFLINE_REAL_SECONDS, rawElapsedSec);

  // Advance clock (1 real sec = 1 game min)
  const elapsedGameMinutes = elapsedRealSec;
  save.totalGameMinutes += elapsedGameMinutes;
  save.lastSavedAt = nowMs;

  // Catch up weather timer if overdue
  if (save.totalGameMinutes >= save.nextWeatherGameMinute) {
    const weathers: WeatherKind[] = ['sunny', 'sunny', 'cloudy', 'rain', 'fog'];
    const idx = Math.floor((save.totalGameMinutes / 197) % weathers.length);
    save.weather = weathers[idx];
    save.nextWeatherGameMinute = save.totalGameMinutes + 240;
  }

  // Only show offline summary letter when away >= 60 real seconds (= 1+ game hours)
  if (elapsedRealSec < 60) {
    return null;
  }

  const elapsedGameHours = elapsedGameMinutes / 60;
  // Cat spends ~65% of waking hours gathering/tending & ~35% resting
  const activeHours = elapsedGameHours * 0.65;

  const fishGained = Math.floor(activeHours * 1.15);
  const woodGained = Math.floor(activeHours * 0.95);
  const stoneGained = Math.floor(activeHours * 0.72);
  const berryGained = Math.floor(activeHours * 0.85);

  save.resources.fish += fishGained;
  save.resources.wood += woodGained;
  save.resources.stone += stoneGained;
  save.resources.berry += berryGained;

  // Gentle food consumption over elapsed game hours
  const meals = Math.floor(elapsedGameHours * 0.28);
  let remainingMeals = meals;
  if (remainingMeals > 0 && save.resources.berry > 0) {
    const eatB = Math.min(save.resources.berry, Math.ceil(remainingMeals * 0.5));
    save.resources.berry -= eatB;
    remainingMeals -= eatB;
  }
  if (remainingMeals > 0 && save.resources.fish > 0) {
    const eatF = Math.min(save.resources.fish, remainingMeals);
    save.resources.fish -= eatF;
  }

  // Apply stockpiled wood & stone toward sequential incomplete construction projects
  const completedLabels: string[] = [];
  const unlockedSet = new Set<IslandId>(save.unlockedIslands);

  for (const proj of save.projects) {
    if (proj.completed) continue;
    const cost = PROJECT_COSTS[proj.id];
    const needW = Math.max(0, cost.wood - proj.woodDelivered);
    const needS = Math.max(0, cost.stone - proj.stoneDelivered);

    const usedW = Math.min(save.resources.wood, needW);
    const usedS = Math.min(save.resources.stone, needS);
    proj.woodDelivered += usedW;
    proj.stoneDelivered += usedS;
    save.resources.wood -= usedW;
    save.resources.stone -= usedS;

    if (proj.woodDelivered >= cost.wood && proj.stoneDelivered >= cost.stone) {
      proj.completed = true;
      completedLabels.push(cost.completeLabel);
      if (cost.unlockOnComplete) {
        unlockedSet.add(cost.unlockOnComplete);
      }
    } else {
      // Sequential queue: stop at the first incomplete project
      break;
    }
  }
  save.unlockedIslands = Array.from(unlockedSet);

  // Settle Cheese's needs & affinity comfortably
  save.cat.energy = Math.min(96, Math.max(68, save.cat.energy + 12));
  save.cat.fullness = Math.min(92, Math.max(64, save.cat.fullness + 8));
  save.cat.happiness = Math.min(98, Math.max(76, save.cat.happiness + 10));
  save.cat.affinity = Math.min(100, save.cat.affinity + Math.min(8, Math.floor(elapsedGameHours * 0.35)));

  const lines: string[] = [];
  if (fishGained > 0) lines.push(`치즈가 물고기를 ${fishGained}마리 잡았어요.`);
  if (woodGained > 0 && stoneGained > 0) {
    lines.push(`목재 ${woodGained}개와 돌 ${stoneGained}개를 모아왔어요.`);
  } else if (woodGained > 0) {
    lines.push(`목재를 ${woodGained}개 모아왔어요.`);
  } else if (stoneGained > 0) {
    lines.push(`조약돌을 ${stoneGained}개 모아왔어요.`);
  }
  if (berryGained > 0) lines.push(`숲에서 열매를 ${berryGained}개 땄어요.`);
  for (const label of completedLabels) {
    lines.push(label);
  }

  if (lines.length === 0) return null;

  return {
    elapsedRealSeconds: elapsedRealSec,
    elapsedGameHours,
    lines,
  };
}
