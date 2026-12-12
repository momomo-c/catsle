import type * as THREE from 'three';
import type { ResourceKind } from '../resources/resourceTypes';

export type CatPatternKind =
  | 'tabby'
  | 'solid'
  | 'calico'
  | 'tuxedo'
  | 'siamese'
  | 'mackerel';

export type CatEarShape = 'classic' | 'round' | 'folded' | 'tufted';

export type CatOutfitStyle = 'overalls' | 'scarf_only' | 'apron' | 'vest' | 'none';

export interface CatAppearanceProfile {
  id: string;
  displayName: string;
  pattern: CatPatternKind;
  earShape: CatEarShape;
  outfitStyle: CatOutfitStyle;
  colors: {
    baseFur: string;
    stripeFur: string;
    creamFur: string;
    innerEar: string;
    pawPad: string;
    nose: string;
    eye: string;
    eyeHighlight: string;
    blush: string;
    whisker: string;
    outfitPrimary: string;
    outfitSecondary: string;
    button: string;
    scarf: string;
  };
  /** Relative overall height scale (1.0 = ~0.66 world units, ~57% of tent height) */
  scale: number;
  hasHat: boolean;
  hasShoes: boolean;
}

export type CatEmotion =
  | 'happy'
  | 'relaxed'
  | 'curious'
  | 'sleepy'
  | 'surprised';

export type CatAnimState =
  | 'idle'
  | 'walk'
  | 'umbrella_walk'
  | 'run'
  | 'groom'
  | 'loaf'
  | 'nap'
  | 'stretch'
  | 'curious'
  | 'sit'
  | 'carry_walk'
  | 'carry_heavy_walk'
  | 'pickup'
  | 'harvest'
  | 'hammer'
  | 'roast_fish'
  | 'music_bob'
  | 'fish_cast'
  | 'fish_wait'
  | 'fish_bite'
  | 'fish_reel'
  | 'eat'
  | 'in_basket';

export type CatActivity =
  | 'gather_wood'
  | 'gather_stone'
  | 'go_fish'
  | 'gather_berry'
  | 'eat_stored'
  | 'build_project'
  | 'explore_island'
  | 'shelter_rain'
  | 'night_sleep'
  | 'stargaze'
  | 'evening_campfire'
  | 'event_box'
  | 'event_roast'
  | 'event_concert'
  | 'event_festival'
  | 'stroll'
  | 'inspect_tree'
  | 'gaze_sea'
  | 'beach_sit'
  | 'sniff_bush'
  | 'chase_butterfly'
  | 'sun_loaf'
  | 'shade_nap'
  | 'groom'
  | 'stretch'
  | 'zoomies'
  | 'tent_rest'
  | 'log_sit'
  | 'watch_fish'
  | 'in_basket';

export type ActivityCategory = 'work' | 'rest' | 'play';

export interface CatPersonalityProfile {
  /** 0..1: Higher means more playful strolling / zoomies / butterfly chasing */
  energy: number;
  /** 0..1: Higher means more sniffing bushes / inspecting trees / gazing */
  curiosity: number;
  /** 0..1: Higher means more loafing / napping / grooming */
  laziness: number;
  /** 0..1: Higher means higher preference for resource gathering & chores */
  diligence: number;
  /** Preferred walk speed in world units per second */
  walkSpeed: number;
  /** Preferred 4-legged run speed in world units per second */
  runSpeed: number;
  /** Hours offset relative to default 07:00 wake-up */
  wakeHourOffset: number;
  /** Hours offset relative to default 23:00 bedtime */
  sleepHourOffset: number;
  /** Whether the cat prefers staying awake & active during deep night */
  isNocturnal: boolean;
}

export interface CatStatusState {
  energy: number; // 0..100
  fullness: number; // 0..100
  happiness: number; // 0..100
  affinity: number; // 0..100
  currentActivity: CatActivity;
  targetPosition: THREE.Vector3 | null;
  carryingResource: ResourceKind | null;
  personality: CatPersonalityProfile;
  recentActivities: CatActivity[];
  activityDuration: number;
}

export interface CatInfoCardData {
  id: string;
  name: string;
  personalityTitle: string;
  activityLabel: string;
  moodLabel: string;
  favorites: string;
  daysTogether: number;
  affinity: number;
}

export const CHEESE_APPEARANCE: CatAppearanceProfile = {
  id: 'cheese',
  displayName: '치즈',
  pattern: 'tabby',
  earShape: 'classic',
  outfitStyle: 'overalls',
  colors: {
    baseFur: '#F2B875',
    stripeFur: '#D78B48',
    creamFur: '#FFF0D5',
    innerEar: '#F4B7AD',
    pawPad: '#F4B7AD',
    nose: '#E99D94',
    eye: '#41362F',
    eyeHighlight: '#FFFFFF',
    blush: '#F4A6A1',
    whisker: '#F7E7CE',
    outfitPrimary: '#90BACA',
    outfitSecondary: '#7CA6B6',
    button: '#B68B68',
    scarf: '#D87566',
  },
  scale: 1.0,
  hasHat: false,
  hasShoes: false,
};

export const CHEESE_PERSONALITY: CatPersonalityProfile = {
  energy: 0.62,
  curiosity: 0.72,
  laziness: 0.56,
  diligence: 0.68,
  walkSpeed: 0.85,
  runSpeed: 2.15,
  wakeHourOffset: 0.25,
  sleepHourOffset: 0.15,
  isNocturnal: false,
};
