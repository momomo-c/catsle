import * as THREE from 'three';
import { createSeededRng } from '../noise';
import type { LowPolyIslandData } from '../lowPolyTerrain';
import type { ResourceKind, ResourceNode } from '../resources/resourceTypes';
import type { ResourceWorld } from '../resources/resourceWorld';
import type { VillageStorage } from '../resources/villageStorage';
import type { RandomEventManager } from '../world/eventSystem';
import type { IslandExpansionManager } from '../world/islandExpansion';
import type { WeatherSystem } from '../world/weatherSystem';
import type { SeasonKind, WorldClock } from '../world/worldClock';
import { buildCatModel, type CatRig } from './catModel';
import { CatAnimator } from './catAnimator';
import { CatEffectsManager } from './catEffects';
import {
  CHEESE_APPEARANCE,
  CHEESE_PERSONALITY,
  type ActivityCategory,
  type CatActivity,
  type CatAnimState,
  type CatAppearanceProfile,
  type CatEmotion,
  type CatInfoCardData,
  type CatPersonalityProfile,
  type CatStatusState,
} from './catTypes';

export interface CatSoundHooks {
  onStep?: (heavy: boolean) => void;
  onFishCast?: () => void;
  onFishSplash?: () => void;
  onFishCatch?: () => void;
  onPurr?: () => void;
  onMeow?: () => void;
}

const ACTIVITY_LABELS_KO: Record<CatActivity, string> = {
  gather_wood: '통나무를 모으는 중',
  gather_stone: '조약돌을 옮기는 중',
  go_fish: '물고기를 기다리는 중',
  gather_berry: '달콤한 열매를 따는 중',
  eat_stored: '맛있게 식사하는 중',
  build_project: '마을을 열심히 짓는 중',
  explore_island: '새 섬을 탐험하는 중',
  shelter_rain: '나뭇잎 아래 비를 피하는 중',
  night_sleep: '텐트 앞에서 새근새근 자는 중',
  stargaze: '밤하늘의 별을 바라보는 중',
  evening_campfire: '모닥불 앞에서 쉬는 중',
  event_box: '나무 상자에 쏙 들어가 쉬는 중',
  event_roast: '모닥불에 생선을 굽는 중',
  event_concert: '작은 음악에 맞춰 리듬 타는 중',
  event_festival: '마을 축제를 즐기는 중',
  stroll: '섬을 느긋하게 산책하는 중',
  inspect_tree: '나무 아래를 살피는 중',
  gaze_sea: '잔잔한 바다를 바라보는 중',
  beach_sit: '모래사장에 앉아 쉬는 중',
  sniff_bush: '풀숲 냄새를 킁킁 맡는 중',
  chase_butterfly: '나비를 쫓아다니는 중',
  sun_loaf: '햇볕 아래 식빵 굽는 중',
  shade_nap: '나무 그늘에서 낮잠 자는 중',
  groom: '꼼꼼하게 그루밍하는 중',
  stretch: '기지개를 쭉 켜는 중',
  zoomies: '신나서 섬을 뛰어다니는 중',
  tent_rest: '텐트 앞에서 여유 부리는 중',
  log_sit: '통나무 위에 걸터앉은 중',
  watch_fish: '물고기 떼를 구경하는 중',
  in_basket: '바구니에 쏙 들어가 쉬는 중',
};

export interface CatWorldContext {
  worldClock: WorldClock;
  weatherSystem: WeatherSystem;
  expansion: IslandExpansionManager;
  eventManager: RandomEventManager;
}

interface ObstacleCircle {
  x: number;
  z: number;
  r: number;
  kind: string;
}

interface ScenicSpot {
  x: number;
  z: number;
  facingYaw?: number;
}

type ActivityPhase =
  | 'travel'
  | 'pre_action'
  | 'action'
  | 'fish_cast'
  | 'fish_wait'
  | 'fish_bite'
  | 'fish_reel'
  | 'eat_fresh'
  | 'carry_return'
  | 'dropoff'
  | 'post_action';

export class CatResidentController {
  public readonly id: string;
  public readonly appearance: CatAppearanceProfile;
  public readonly personality: CatPersonalityProfile;
  public readonly rig: CatRig;
  public readonly effects: CatEffectsManager;
  public readonly status: CatStatusState;

  private animator: CatAnimator;
  private getHeightAt: (x: number, z: number) => number;
  private resourceWorld: ResourceWorld;
  private villageStorage: VillageStorage;
  private worldContext: CatWorldContext | null = null;
  private rng: () => number;

  private obstacles: ObstacleCircle[] = [];
  private treeSpots: ScenicSpot[] = [];
  private bushFlowerSpots: ScenicSpot[] = [];
  private beachSpots: ScenicSpot[] = [];
  private seaOverlookSpots: ScenicSpot[] = [];
  private tentSpot: ScenicSpot = { x: 1.72, z: 1.48, facingYaw: 0.55 };
  private campfireSpot: ScenicSpot = { x: 2.35, z: 2.35, facingYaw: -2.1 };
  private crateSeatSpot: { approachX: number; approachZ: number; seatX: number; seatZ: number; yaw: number } | null = null;
  private logSeatSpot: { approachX: number; approachZ: number; seatX: number; seatZ: number; yaw: number } | null = null;
  private storagePos = new THREE.Vector2();

  // Spatial state & multi-island bridge waypoint queue
  private pos = new THREE.Vector3();
  private yaw = 0.55;
  private currentSpeed = 0;
  private targetPos = new THREE.Vector3();
  private targetYaw: number | null = null;
  private finalTargetYaw: number | null = null;
  private waypointQueue: THREE.Vector3[] = [];
  private elevatedOffsetY = 0;

  // State machine
  private activity: CatActivity = 'tent_rest';
  private phase: ActivityPhase = 'action';
  private phaseTimer = 2.4;
  private animState: CatAnimState = 'idle';
  private animStateTime = 0;
  private emotion: CatEmotion = 'happy';
  private previousActivity: CatActivity = 'tent_rest';

  // Active reserved resource
  private activeNode: ResourceNode | null = null;
  private carryingResource: ResourceKind | null = null;

  // Mid-task cat quirks (quick groom or butterfly glance without ruining productivity)
  private pauseTimer = 0;
  private pauseAnim: CatAnimState = 'curious';
  private pauseCooldown = 18.0;

  // Stuck detection
  private stuckCheckTimer = 0;
  private stuckCount = 0;
  private lastStuckCheckPos = new THREE.Vector3();

  // Look offsets
  private lookYaw = 0;
  private lookPitch = 0;

  // Zoomies arc
  private zoomiesAngle = 0;
  private zoomiesDir = 1;

  // Sound hooks & purr/step timers (throttled in real time)
  private soundHooks: CatSoundHooks = {};
  private stepSfxTimer = 0;
  private purrSfxTimer = 0;

  constructor(
    islandData: LowPolyIslandData,
    resourceWorld: ResourceWorld,
    villageStorage: VillageStorage,
    appearance: CatAppearanceProfile = CHEESE_APPEARANCE,
    personality: CatPersonalityProfile = CHEESE_PERSONALITY,
    seed = 202604,
    worldContext?: CatWorldContext,
  ) {
    this.id = appearance.id;
    this.appearance = appearance;
    this.personality = personality;
    this.worldContext = worldContext ?? null;
    this.getHeightAt = worldContext ? worldContext.expansion.getHeightAt : islandData.getHeightAt;
    this.resourceWorld = resourceWorld;
    this.villageStorage = villageStorage;
    this.rng = createSeededRng(seed + 777);

    this.rig = buildCatModel(appearance);
    this.animator = new CatAnimator(this.rig);

    this.storagePos.set(
      villageStorage.root.position.x,
      villageStorage.root.position.z,
    );
    this.indexIslandEnvironment(islandData);

    const flowerCoords = islandData.props
      .filter((p) => p.kind === 'flower' && p.x > -8 && p.x < 9 && p.z > -6 && p.z < 8)
      .slice(0, 10)
      .map((p) => ({ x: p.x, z: p.z }));
    this.effects = new CatEffectsManager(this.getHeightAt, flowerCoords);

    // Spawn Cheese neatly in front of the beige camping tent facing outward
    this.pos.set(
      this.tentSpot.x,
      this.getHeightAt(this.tentSpot.x, this.tentSpot.z),
      this.tentSpot.z,
    );
    this.yaw = this.tentSpot.facingYaw ?? 0.55;
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    this.lastStuckCheckPos.copy(this.pos);

    this.status = {
      energy: 82,
      fullness: 76,
      happiness: 84,
      affinity: 15,
      currentActivity: 'tent_rest',
      targetPosition: null,
      carryingResource: null,
      personality,
      recentActivities: ['tent_rest'],
      activityDuration: 0,
    };

    // Short greeting idle before autonomously gathering & living on the island
    this.activity = 'tent_rest';
    this.phase = 'action';
    this.phaseTimer = 2.0;
    this.animState = 'idle';
    this.emotion = 'happy';
  }

  private indexIslandEnvironment(islandData: LowPolyIslandData) {
    const tentProp = islandData.props.find((p) => p.kind === 'tent');
    if (tentProp) {
      const fx = Math.sin(tentProp.rotationY);
      const fz = Math.cos(tentProp.rotationY);
      this.tentSpot = {
        x: tentProp.x + fx * 1.25,
        z: tentProp.z + fz * 1.25,
        facingYaw: tentProp.rotationY,
      };
    }

    // Add village storage depot as an obstacle
    this.obstacles.push({
      x: this.storagePos.x + 0.15,
      z: this.storagePos.y,
      r: 0.62,
      kind: 'storage',
    });

    for (const p of islandData.props) {
      if (p.kind === 'water_rock' || p.kind === 'grass_tuft' || p.kind === 'flower') {
        if (p.kind === 'flower') {
          this.bushFlowerSpots.push({ x: p.x, z: p.z });
        }
        continue;
      }

      let radius = 0.45;
      if (p.kind === 'tent') radius = 1.05;
      else if (p.kind === 'campfire') radius = 0.65;
      else if (p.kind === 'crate') radius = 0.48;
      else if (p.kind === 'logs') radius = 0.58;
      else if (p.kind === 'broadleaf_tree' || p.kind === 'pine_tree') radius = 0.62 * p.scale;
      else if (p.kind === 'boulder') radius = 0.65 * p.scale;
      else if (p.kind === 'bush') radius = 0.44 * p.scale;

      this.obstacles.push({ x: p.x, z: p.z, r: radius, kind: p.kind });

      // Single sitting log near campfire (variant 0)
      if (p.kind === 'logs' && p.variant === 0) {
        const perpX = Math.sin(p.rotationY);
        const perpZ = Math.cos(p.rotationY);
        this.logSeatSpot = {
          approachX: p.x + perpX * 0.55,
          approachZ: p.z + perpZ * 0.55,
          seatX: p.x,
          seatZ: p.z,
          yaw: p.rotationY,
        };
      } else if (p.kind === 'campfire') {
        this.campfireSpot = {
          x: p.x + 0.86,
          z: p.z + 0.48,
          facingYaw: Math.atan2(-0.86, -0.48),
        };
      } else if (p.kind === 'crate' && !this.crateSeatSpot) {
        this.crateSeatSpot = {
          approachX: p.x + 0.52,
          approachZ: p.z + 0.45,
          seatX: p.x,
          seatZ: p.z,
          yaw: p.rotationY,
        };
      }

      if ((p.kind === 'broadleaf_tree' || p.kind === 'pine_tree') && this.isPointWalkable(p.x, p.z, true)) {
        const ang = Math.atan2(-p.z, -p.x) + (this.rng() - 0.5) * 1.4;
        const sx = p.x + Math.cos(ang) * (radius + 0.46);
        const sz = p.z + Math.sin(ang) * (radius + 0.46);
        if (this.isPointWalkable(sx, sz)) {
          this.treeSpots.push({
            x: sx,
            z: sz,
            facingYaw: Math.atan2(p.x - sx, p.z - sz),
          });
        }
      } else if (p.kind === 'bush') {
        const ang = this.rng() * Math.PI * 2;
        const sx = p.x + Math.cos(ang) * (radius + 0.42);
        const sz = p.z + Math.sin(ang) * (radius + 0.42);
        if (this.isPointWalkable(sx, sz)) {
          this.bushFlowerSpots.push({
            x: sx,
            z: sz,
            facingYaw: Math.atan2(p.x - sx, p.z - sz),
          });
        }
      }
    }

    // Discover gentle sandy beach spots & coastal sea overlooks
    for (let i = 0; i < 240; i++) {
      const x = (this.rng() - 0.5) * 24;
      const z = (this.rng() - 0.5) * 22;
      if (!this.isPointWalkable(x, z)) continue;
      const h = this.getHeightAt(x, z);

      const hx = this.getHeightAt(x + 0.6, z) - this.getHeightAt(x - 0.6, z);
      const hz = this.getHeightAt(x, z + 0.6) - this.getHeightAt(x, z - 0.6);
      const seaYaw = Math.atan2(-hx, -hz);

      if (h >= 0.28 && h <= 0.68 && x > 1.0 && z > 0.5) {
        this.beachSpots.push({ x, z, facingYaw: seaYaw });
      } else if (h >= 0.55 && h <= 1.15) {
        this.seaOverlookSpots.push({ x, z, facingYaw: seaYaw });
      }
    }
  }

  public isPointWalkable = (x: number, z: number, ignoreObstacles = false): boolean => {
    if (this.worldContext?.expansion.isOnConnectedBridge(x, z)) {
      return true;
    }
    const islandId = this.worldContext?.expansion.getIslandAt(x, z) ?? 'main';
    if (islandId === 'main' && Math.hypot(x + 1.0, z + 0.5) > 13.8) return false;
    const h = this.getHeightAt(x, z);
    if (h < 0.24) return false;

    const hDx = Math.abs(this.getHeightAt(x + 0.35, z) - this.getHeightAt(x - 0.35, z));
    const hDz = Math.abs(this.getHeightAt(x, z + 0.35) - this.getHeightAt(x, z - 0.35));
    if (Math.hypot(hDx, hDz) > 0.52) return false;

    if (!ignoreObstacles && islandId === 'main') {
      for (const o of this.obstacles) {
        if (Math.hypot(x - o.x, z - o.z) < o.r + 0.24) return false;
      }
    }
    return true;
  };

  private pickRandomWalkablePoint(minDist = 1.8, maxDist = 7.5): THREE.Vector3 {
    for (let i = 0; i < 40; i++) {
      const ang = this.rng() * Math.PI * 2;
      const dist = minDist + this.rng() * (maxDist - minDist);
      const nx = THREE.MathUtils.clamp(this.pos.x + Math.cos(ang) * dist, -10.5, 10.5);
      const nz = THREE.MathUtils.clamp(this.pos.z + Math.sin(ang) * dist, -9.5, 9.5);
      if (this.isPointWalkable(nx, nz)) {
        return new THREE.Vector3(nx, this.getHeightAt(nx, nz), nz);
      }
    }
    return new THREE.Vector3(
      this.tentSpot.x,
      this.getHeightAt(this.tentSpot.x, this.tentSpot.z),
      this.tentSpot.z,
    );
  }

  private releaseActiveNode() {
    if (this.activeNode) {
      this.resourceWorld.releaseReservation(this.activeNode.id, this.id);
      this.activeNode = null;
    }
  }

  private getActivityCategory(act: CatActivity): ActivityCategory {
    switch (act) {
      case 'gather_wood':
      case 'gather_stone':
      case 'go_fish':
      case 'gather_berry':
      case 'eat_stored':
      case 'build_project':
        return 'work';
      case 'sun_loaf':
      case 'shade_nap':
      case 'tent_rest':
      case 'groom':
      case 'stretch':
      case 'log_sit':
      case 'shelter_rain':
      case 'night_sleep':
      case 'evening_campfire':
        return 'rest';
      default:
        return 'play';
    }
  }

  private setDestination(x: number, z: number, finalYaw: number | null = null) {
    this.waypointQueue.length = 0;
    this.finalTargetYaw = finalYaw;

    const exp = this.worldContext?.expansion;
    if (exp) {
      const startIsl = exp.getIslandAt(this.pos.x, this.pos.z);
      const destIsl = exp.getIslandAt(x, z);
      if (startIsl !== destIsl) {
        if (startIsl !== 'main') {
          const bStart = exp.getBridgeForIsland(startIsl);
          if (bStart) {
            this.waypointQueue.push(
              new THREE.Vector3(bStart.islandEnd.x, this.getHeightAt(bStart.islandEnd.x, bStart.islandEnd.y), bStart.islandEnd.y),
              new THREE.Vector3(bStart.mainEnd.x, this.getHeightAt(bStart.mainEnd.x, bStart.mainEnd.y), bStart.mainEnd.y),
            );
          }
        }
        if (destIsl !== 'main') {
          const bDest = exp.getBridgeForIsland(destIsl);
          if (bDest) {
            this.waypointQueue.push(
              new THREE.Vector3(bDest.mainEnd.x, this.getHeightAt(bDest.mainEnd.x, bDest.mainEnd.y), bDest.mainEnd.y),
              new THREE.Vector3(bDest.islandEnd.x, this.getHeightAt(bDest.islandEnd.x, bDest.islandEnd.y), bDest.islandEnd.y),
            );
          }
        }
      }
    }

    this.waypointQueue.push(new THREE.Vector3(x, this.getHeightAt(x, z), z));
    const first = this.waypointQueue.shift()!;
    this.targetPos.copy(first);
    this.targetYaw = this.waypointQueue.length === 0 ? this.finalTargetYaw : null;
  }

  private isRainingOutdoor(): boolean {
    if (!this.worldContext) return false;
    const snap = this.worldContext.worldClock.getSnapshot();
    return this.worldContext.weatherSystem.getRainIntensity() > 0.35 && snap.season !== 'winter';
  }

  private isDeepNight(hourFloat: number): boolean {
    const sleepStart = (23.0 + this.personality.sleepHourOffset + 24) % 24;
    const wakeHour = (5.4 + this.personality.wakeHourOffset + 24) % 24;
    return hourFloat >= sleepStart || hourFloat < wakeHour;
  }

  private triggerEventActivity(req: 'box_cat' | 'group_nap' | 'campfire_fish_roast' | 'cat_concert' | 'cat_festival') {
    if (req === 'box_cat') this.startActivity('event_box');
    else if (req === 'group_nap') this.startActivity('shade_nap');
    else if (req === 'campfire_fish_roast') this.startActivity('event_roast');
    else if (req === 'cat_concert') this.startActivity('event_concert');
    else this.startActivity('event_festival');
  }

  /**
   * Autonomous decision brain targeting ~50% work, ~25% rest, ~25% explore/play,
   * dynamically responsive to time of day, weather, village construction, energy, fullness, happiness, and personality.
   */
  private pickNextActivity() {
    this.releaseActiveNode();

    const catEvent = this.worldContext?.eventManager.consumeCatEvent();
    if (catEvent) {
      this.triggerEventActivity(catEvent);
      return;
    }

    const { energy, fullness, happiness } = this.status;
    const scarce = this.villageStorage.getScarceResource();
    const hasStoredFood =
      this.villageStorage.get('fish') > 0 || this.villageStorage.get('berry') > 0;

    const clockSnap = this.worldContext?.worldClock.getSnapshot();
    const timePhase = clockSnap?.phase ?? 'forenoon';
    const hourFloat = clockSnap?.hourFloat ?? 10.0;
    const isNightSleepTime = this.isDeepNight(hourFloat) && !this.personality.isNocturnal;
    const isRaining = this.isRainingOutdoor();

    const exp = this.worldContext?.expansion;
    const activeProject = exp?.getActiveProject() ?? null;
    const canBuildProject = Boolean(
      activeProject &&
        ((activeProject.woodDelivered < activeProject.woodCost && this.villageStorage.get('wood') >= 1) ||
          (activeProject.stoneDelivered < activeProject.stoneCost && this.villageStorage.get('stone') >= 1)),
    );
    const hasOuterIslands = (exp?.getConnectedOuterIslands().length ?? 0) > 0;

    // 1. Category target multipliers (baseline 50 : 25 : 25)
    let workScale = 1.0 * (0.7 + 0.6 * this.personality.diligence);
    let restScale = 1.0 * (0.7 + 0.6 * this.personality.laziness);
    let playScale =
      1.0 * (0.7 + 0.6 * (this.personality.energy * 0.5 + this.personality.curiosity * 0.5));

    if (energy < 30) {
      restScale *= 3.4;
      workScale *= 0.3;
      playScale *= 0.2;
    } else if (energy < 48) {
      restScale *= 1.65;
      workScale *= 0.85;
    }

    if (fullness < 45) {
      workScale *= 1.9;
      playScale *= 0.45;
    }

    if (happiness < 45) {
      playScale *= 1.75;
    }

    if (isNightSleepTime) {
      restScale *= 4.2;
      workScale *= 0.15;
      playScale *= 0.25;
    } else if (timePhase === 'evening') {
      restScale *= 1.8;
      playScale *= 1.25;
      workScale *= 0.65;
    } else if (timePhase === 'night') {
      playScale *= 1.7;
      restScale *= 1.3;
      workScale *= 0.4;
    }

    // 2. Individual activity candidate weights
    const rawCandidates: Array<{ act: CatActivity; cat: ActivityCategory; w: number }> = [
      // WORK (~50% baseline total)
      {
        act: 'build_project',
        cat: 'work',
        w: canBuildProject && !isNightSleepTime ? (timePhase === 'forenoon' ? 30 : 22) : 0,
      },
      {
        act: 'gather_wood',
        cat: 'work',
        w: this.resourceWorld.hasAvailable('wood') ? (scarce === 'wood' ? 18 : 13) : 0,
      },
      {
        act: 'gather_stone',
        cat: 'work',
        w: this.resourceWorld.hasAvailable('stone') ? (scarce === 'stone' ? 16 : 11) : 0,
      },
      {
        act: 'go_fish',
        cat: 'work',
        w: this.resourceWorld.hasAvailable('fish')
          ? fullness < 50
            ? 28
            : timePhase === 'afternoon'
              ? 19
              : scarce === 'fish'
                ? 17
                : 13
          : 0,
      },
      {
        act: 'gather_berry',
        cat: 'work',
        w: this.resourceWorld.hasAvailable('berry')
          ? fullness < 50
            ? 24
            : scarce === 'berry'
              ? 17
              : 13
          : 0,
      },
      {
        act: 'eat_stored',
        cat: 'work',
        w:
          hasStoredFood &&
          (fullness < 54 || timePhase === 'morning' || timePhase === 'midday' || timePhase === 'evening')
            ? fullness < 54
              ? 28
              : 16
            : 0,
      },

      // REST (~25% baseline total)
      { act: 'night_sleep', cat: 'rest', w: isNightSleepTime ? 52 : 0 },
      { act: 'shelter_rain', cat: 'rest', w: isRaining ? 16 : 0 },
      { act: 'evening_campfire', cat: 'rest', w: timePhase === 'evening' || timePhase === 'night' ? 14 : 0 },
      { act: 'sun_loaf', cat: 'rest', w: isRaining || isNightSleepTime ? 0 : timePhase === 'midday' ? 10 : 5.5 },
      {
        act: 'shade_nap',
        cat: 'rest',
        w: this.treeSpots.length > 0 && !isRaining ? (energy < 45 || timePhase === 'midday' ? 11.0 : 4.5) : 0,
      },
      { act: 'tent_rest', cat: 'rest', w: isNightSleepTime ? 16 : 4.2 },
      { act: 'groom', cat: 'rest', w: 4.0 },
      { act: 'stretch', cat: 'rest', w: timePhase === 'dawn' || timePhase === 'morning' ? 9.5 : 3.0 },
      { act: 'log_sit', cat: 'rest', w: this.logSeatSpot && !isRaining ? 3.8 : 0 },

      // EXPLORE & PLAY (~25% baseline total)
      { act: 'explore_island', cat: 'play', w: hasOuterIslands && !isNightSleepTime ? (timePhase === 'afternoon' ? 14 : 9) : 0 },
      { act: 'stargaze', cat: 'play', w: timePhase === 'night' || (timePhase === 'deep_night' && this.personality.isNocturnal) ? 18 : 0 },
      { act: 'stroll', cat: 'play', w: 5.5 },
      { act: 'inspect_tree', cat: 'play', w: this.treeSpots.length > 0 ? 3.0 : 0 },
      { act: 'gaze_sea', cat: 'play', w: this.seaOverlookSpots.length > 0 ? (timePhase === 'sunset' || timePhase === 'dawn' ? 9.0 : 2.5) : 0 },
      { act: 'beach_sit', cat: 'play', w: this.beachSpots.length > 0 && !isRaining ? (timePhase === 'sunset' ? 8.5 : 2.8) : 0 },
      { act: 'sniff_bush', cat: 'play', w: this.bushFlowerSpots.length > 0 ? 3.2 : 0 },
      { act: 'chase_butterfly', cat: 'play', w: !isRaining && !isNightSleepTime && timePhase !== 'night' ? 3.4 * this.personality.energy : 0 },
      { act: 'zoomies', cat: 'play', w: energy > 45 && !isNightSleepTime ? 2.6 * this.personality.energy : 0 },
      {
        act: 'watch_fish',
        cat: 'play',
        w: this.resourceWorld.hasAvailable('fish') && !isNightSleepTime ? 2.8 : 0,
      },
      { act: 'in_basket', cat: 'play', w: 3.4 },
    ];

    // Natural post-nap stretch / groom bias
    if (
      this.previousActivity === 'shade_nap' ||
      this.previousActivity === 'sun_loaf' ||
      this.previousActivity === 'night_sleep'
    ) {
      for (const c of rawCandidates) {
        if (c.act === 'stretch') c.w *= 3.0;
        if (c.act === 'groom') c.w *= 1.8;
      }
    }

    // Apply category scales & recency penalty
    const weighted = rawCandidates
      .map((c) => {
        if (c.act === this.previousActivity && c.act !== 'night_sleep') {
          return { act: c.act, w: 0 };
        }
        if (c.w <= 0) return { act: c.act, w: 0 };
        const catMult =
          c.cat === 'work' ? workScale : c.cat === 'rest' ? restScale : playScale;
        const recentCount = this.status.recentActivities.filter((r) => r === c.act).length;
        const recencyPenalty = Math.pow(0.45, recentCount);
        return { act: c.act, w: c.w * catMult * recencyPenalty };
      })
      .filter((c) => c.w > 0);

    let total = 0;
    for (const c of weighted) total += c.w;
    if (total <= 0) {
      this.startActivity('stroll');
      return;
    }

    let roll = this.rng() * total;
    let chosen: CatActivity = 'stroll';
    for (const c of weighted) {
      roll -= c.w;
      if (roll <= 0) {
        chosen = c.act;
        break;
      }
    }

    this.startActivity(chosen);
  }

  private startActivity(act: CatActivity) {
    this.releaseActiveNode();
    this.previousActivity = this.activity;
    this.activity = act;
    this.status.currentActivity = act;
    this.status.activityDuration = 0;
    this.status.recentActivities.push(act);
    if (this.status.recentActivities.length > 5) {
      this.status.recentActivities.shift();
    }

    this.targetYaw = null;
    this.finalTargetYaw = null;
    this.waypointQueue.length = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.elevatedOffsetY = 0;
    this.stuckCheckTimer = 0;
    this.stuckCount = 0;
    this.lastStuckCheckPos.copy(this.pos);

    switch (act) {
      case 'gather_wood':
      case 'gather_stone':
      case 'go_fish':
      case 'gather_berry': {
        const kind: ResourceKind =
          act === 'gather_wood'
            ? 'wood'
            : act === 'gather_stone'
              ? 'stone'
              : act === 'go_fish'
                ? 'fish'
                : 'berry';
        const node = this.resourceWorld.findAndReserveNearest(
          kind,
          this.pos.x,
          this.pos.z,
          this.id,
        );
        if (!node) {
          this.startActivity('stroll');
          return;
        }
        this.activeNode = node;
        this.setDestination(node.approachX, node.approachZ, node.facingYaw);
        this.phase = 'travel';
        this.phaseTimer = 28;
        this.emotion = act === 'go_fish' ? 'relaxed' : 'happy';
        break;
      }

      case 'build_project': {
        const proj = this.worldContext?.expansion.getActiveProject();
        if (!proj) {
          this.startActivity('stroll');
          return;
        }
        this.setDestination(proj.workX, proj.workZ, proj.facingYaw);
        this.phase = 'travel';
        this.phaseTimer = 28;
        this.emotion = 'happy';
        break;
      }

      case 'explore_island': {
        const lm = this.worldContext?.expansion.getRandomLandmarkOnConnectedIslands();
        if (!lm) {
          this.startActivity('stroll');
          return;
        }
        this.setDestination(lm.x, lm.z, lm.facingYaw);
        this.phase = 'travel';
        this.phaseTimer = 38;
        this.emotion = 'curious';
        break;
      }

      case 'shelter_rain': {
        const shelter =
          this.worldContext?.expansion.getLandmark('fishing_hut') ??
          this.worldContext?.expansion.getLandmark('blossom_tree') ??
          this.worldContext?.expansion.getLandmark('greenhouse');
        if (shelter && this.rng() < 0.45) {
          this.setDestination(shelter.x, shelter.z, shelter.facingYaw);
          this.phaseTimer = 36;
        } else {
          this.setDestination(this.tentSpot.x, this.tentSpot.z, this.tentSpot.facingYaw ?? 0.55);
          this.phaseTimer = 24;
        }
        this.phase = 'travel';
        this.emotion = 'relaxed';
        break;
      }

      case 'night_sleep': {
        this.setDestination(this.tentSpot.x, this.tentSpot.z, this.tentSpot.facingYaw ?? 0.55);
        this.phase = 'travel';
        this.phaseTimer = 28;
        this.emotion = 'sleepy';
        break;
      }

      case 'stargaze': {
        const scope = this.worldContext?.expansion.getLandmark('telescope');
        if (scope) {
          this.setDestination(scope.x, scope.z, scope.facingYaw);
          this.phaseTimer = 38;
        } else {
          const spot =
            this.seaOverlookSpots[Math.floor(this.rng() * this.seaOverlookSpots.length)] ??
            this.tentSpot;
          this.setDestination(spot.x, spot.z, spot.facingYaw ?? null);
          this.phaseTimer = 24;
        }
        this.phase = 'travel';
        this.emotion = 'curious';
        break;
      }

      case 'evening_campfire': {
        this.setDestination(
          this.campfireSpot.x,
          this.campfireSpot.z,
          this.campfireSpot.facingYaw ?? -2.1,
        );
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'relaxed';
        break;
      }

      case 'event_box': {
        if (this.crateSeatSpot) {
          this.setDestination(
            this.crateSeatSpot.approachX,
            this.crateSeatSpot.approachZ,
            this.crateSeatSpot.yaw,
          );
          this.phase = 'travel';
          this.phaseTimer = 24;
          this.emotion = 'happy';
        } else {
          this.startActivity('in_basket');
          return;
        }
        break;
      }

      case 'event_roast': {
        this.setDestination(
          this.campfireSpot.x,
          this.campfireSpot.z,
          this.campfireSpot.facingYaw ?? -2.1,
        );
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'happy';
        break;
      }

      case 'event_concert':
      case 'event_festival': {
        const plaza = this.worldContext?.expansion.getLandmark('plaza');
        if (plaza) {
          this.setDestination(plaza.x, plaza.z, plaza.facingYaw);
        } else {
          this.setDestination(this.tentSpot.x, this.tentSpot.z, this.tentSpot.facingYaw ?? 0.55);
        }
        this.phase = 'travel';
        this.phaseTimer = 26;
        this.emotion = 'happy';
        break;
      }

      case 'eat_stored': {
        const yaw = Math.atan2(
          this.storagePos.x - this.villageStorage.dropoffPos.x,
          this.storagePos.y - this.villageStorage.dropoffPos.z,
        );
        this.setDestination(this.villageStorage.dropoffPos.x, this.villageStorage.dropoffPos.z, yaw);
        this.phase = 'travel';
        this.phaseTimer = 26;
        this.emotion = 'happy';
        break;
      }

      case 'log_sit': {
        if (!this.logSeatSpot) {
          this.startActivity('tent_rest');
          return;
        }
        this.setDestination(this.logSeatSpot.approachX, this.logSeatSpot.approachZ, this.logSeatSpot.yaw);
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'relaxed';
        break;
      }

      case 'in_basket': {
        const bx = this.villageStorage.emptyBasketPos.x;
        const bz = this.villageStorage.emptyBasketPos.z;
        this.setDestination(bx, bz + 0.46, Math.PI);
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'happy';
        break;
      }

      case 'watch_fish': {
        const spot = this.resourceWorld.findAndReserveNearest(
          'fish',
          this.pos.x,
          this.pos.z,
          this.id,
        );
        if (!spot) {
          this.startActivity('beach_sit');
          return;
        }
        this.resourceWorld.releaseReservation(spot.id, this.id);
        this.setDestination(spot.approachX, spot.approachZ, spot.facingYaw);
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'curious';
        break;
      }

      case 'stroll': {
        const pt = this.pickRandomWalkablePoint(2.2, 7.2);
        this.setDestination(pt.x, pt.z, null);
        this.phase = 'travel';
        this.phaseTimer = 22;
        this.emotion = this.rng() < 0.5 ? 'happy' : 'relaxed';
        break;
      }

      case 'inspect_tree': {
        const spot = this.treeSpots[Math.floor(this.rng() * this.treeSpots.length)];
        this.setDestination(spot.x, spot.z, spot.facingYaw ?? null);
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'curious';
        break;
      }

      case 'gaze_sea': {
        const spot = this.seaOverlookSpots[Math.floor(this.rng() * this.seaOverlookSpots.length)];
        this.setDestination(spot.x, spot.z, spot.facingYaw ?? null);
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'relaxed';
        break;
      }

      case 'beach_sit': {
        const spot = this.beachSpots[Math.floor(this.rng() * this.beachSpots.length)];
        this.setDestination(spot.x, spot.z, spot.facingYaw ?? null);
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'relaxed';
        break;
      }

      case 'sniff_bush': {
        const spot = this.bushFlowerSpots[Math.floor(this.rng() * this.bushFlowerSpots.length)];
        const ang = this.rng() * Math.PI * 2;
        let sx = spot.x + Math.cos(ang) * 0.45;
        let sz = spot.z + Math.sin(ang) * 0.45;
        if (!this.isPointWalkable(sx, sz)) {
          sx = spot.x;
          sz = spot.z;
        }
        this.setDestination(sx, sz, spot.facingYaw ?? Math.atan2(spot.x - sx, spot.z - sz));
        this.phase = 'travel';
        this.phaseTimer = 22;
        this.emotion = 'curious';
        break;
      }

      case 'chase_butterfly': {
        this.phase = 'pre_action';
        this.phaseTimer = 0.8;
        this.emotion = 'curious';
        this.setAnimState('curious');
        break;
      }

      case 'sun_loaf': {
        const pt = this.pickRandomWalkablePoint(1.2, 5.5);
        this.setDestination(pt.x, pt.z, null);
        this.phase = 'travel';
        this.phaseTimer = 20;
        this.emotion = 'relaxed';
        break;
      }

      case 'shade_nap': {
        const blossomSpot = this.worldContext?.expansion.getLandmark('blossom_tree');
        if (blossomSpot && this.rng() < 0.45) {
          this.setDestination(blossomSpot.x, blossomSpot.z, blossomSpot.facingYaw);
          this.phaseTimer = 36;
        } else {
          const spot = this.treeSpots[Math.floor(this.rng() * this.treeSpots.length)] ?? this.tentSpot;
          this.setDestination(spot.x, spot.z, null);
          this.phaseTimer = 24;
        }
        this.phase = 'travel';
        this.emotion = 'sleepy';
        break;
      }

      case 'groom': {
        this.phase = 'action';
        this.phaseTimer = 4.6 + this.rng() * 2.4;
        this.emotion = 'relaxed';
        this.setAnimState('groom');
        break;
      }

      case 'stretch': {
        this.phase = 'action';
        this.phaseTimer = 3.4;
        this.emotion = 'relaxed';
        this.setAnimState('stretch');
        break;
      }

      case 'zoomies': {
        this.phase = 'pre_action';
        this.phaseTimer = 0.55;
        this.emotion = 'surprised';
        this.zoomiesAngle = this.yaw;
        this.zoomiesDir = this.rng() < 0.5 ? 1 : -1;
        this.setAnimState('curious');
        break;
      }

      case 'tent_rest': {
        this.setDestination(
          this.tentSpot.x + (this.rng() - 0.5) * 0.5,
          this.tentSpot.z + (this.rng() - 0.5) * 0.5,
          this.tentSpot.facingYaw ?? 0.55,
        );
        this.phase = 'travel';
        this.phaseTimer = 24;
        this.emotion = 'happy';
        break;
      }
    }

    this.status.targetPosition = this.targetPos.clone();
  }

  private setAnimState(next: CatAnimState) {
    if (this.animState !== next) {
      this.animState = next;
      this.animStateTime = 0;
    }
  }

  private enterActionPhase() {
    this.phase = 'action';
    switch (this.activity) {
      case 'gather_wood':
      case 'gather_stone':
        this.phaseTimer = 1.15;
        this.setAnimState('pickup');
        break;

      case 'gather_berry':
        this.phaseTimer = 2.4;
        this.setAnimState('harvest');
        break;

      case 'go_fish':
        this.phase = 'fish_cast';
        this.phaseTimer = 1.1;
        this.setAnimState('fish_cast');
        this.soundHooks.onFishCast?.();
        break;

      case 'eat_stored': {
        const ateFish = this.villageStorage.consume('fish', 1);
        const ateBerry = ateFish ? false : this.villageStorage.consume('berry', 1);
        if (!ateFish && !ateBerry) {
          this.pickNextActivity();
          return;
        }
        this.phaseTimer = 2.6;
        this.emotion = 'happy';
        this.setAnimState('eat');
        break;
      }

      case 'log_sit':
        this.phaseTimer = 5.2 + this.rng() * 3.0;
        this.setAnimState('sit');
        break;

      case 'in_basket':
        this.phaseTimer = 5.5 + this.rng() * 3.5;
        this.emotion = 'happy';
        this.setAnimState('in_basket');
        break;

      case 'watch_fish':
        this.phaseTimer = 4.5 + this.rng() * 2.5;
        this.lookPitch = -0.42;
        this.setAnimState('curious');
        break;

      case 'stroll':
        this.phaseTimer = 2.0 + this.rng() * 2.0;
        this.setAnimState('idle');
        break;

      case 'inspect_tree':
        this.phaseTimer = 3.8 + this.rng() * 2.4;
        this.lookPitch = 0.85;
        this.setAnimState('curious');
        break;

      case 'gaze_sea':
        this.phaseTimer = 4.2 + this.rng() * 2.8;
        this.setAnimState('idle');
        break;

      case 'beach_sit':
        this.phaseTimer = 6.0 + this.rng() * 4.0;
        this.setAnimState('sit');
        break;

      case 'sniff_bush':
        this.phaseTimer = 3.4 + this.rng() * 2.2;
        this.lookPitch = -0.35;
        this.setAnimState('curious');
        break;

      case 'chase_butterfly':
        this.phaseTimer = 4.5 + this.rng() * 2.2;
        this.emotion = 'happy';
        this.setAnimState('run');
        break;

      case 'sun_loaf':
        this.phaseTimer = 6.8 + this.rng() * 4.0;
        this.emotion = 'sleepy';
        this.setAnimState('loaf');
        break;

      case 'shade_nap':
        this.phaseTimer = 7.8 + this.rng() * 4.5;
        this.emotion = 'sleepy';
        this.setAnimState('nap');
        break;

      case 'tent_rest':
        this.phaseTimer = 5.0 + this.rng() * 3.0;
        this.setAnimState(this.rng() < 0.5 ? 'loaf' : 'sit');
        break;

      case 'zoomies':
        this.phaseTimer = 3.2 + this.rng() * 1.4;
        this.emotion = 'happy';
        this.setAnimState('run');
        break;

      case 'build_project':
        this.phaseTimer = 2.2;
        this.emotion = 'happy';
        this.setAnimState('hammer');
        break;

      case 'explore_island':
        this.phaseTimer = 5.5 + this.rng() * 3.5;
        this.lookPitch = 0.25;
        this.setAnimState(this.rng() < 0.55 ? 'curious' : 'sit');
        break;

      case 'shelter_rain':
        this.phaseTimer = 7.0 + this.rng() * 4.5;
        this.emotion = 'relaxed';
        this.setAnimState(this.rng() < 0.5 ? 'loaf' : 'sit');
        break;

      case 'night_sleep':
        this.phaseTimer = 10.0 + this.rng() * 6.0;
        this.emotion = 'sleepy';
        this.setAnimState('nap');
        break;

      case 'stargaze':
        this.phaseTimer = 6.5 + this.rng() * 3.5;
        this.lookPitch = 0.92;
        this.emotion = 'curious';
        this.setAnimState('curious');
        break;

      case 'evening_campfire':
        this.phaseTimer = 6.8 + this.rng() * 3.5;
        this.emotion = 'relaxed';
        this.setAnimState('sit');
        break;

      case 'event_box':
        this.phaseTimer = 7.5 + this.rng() * 3.0;
        this.emotion = 'happy';
        this.setAnimState('loaf');
        break;

      case 'event_roast':
        this.phaseTimer = 8.0;
        this.emotion = 'happy';
        this.setAnimState('roast_fish');
        break;

      case 'event_concert':
      case 'event_festival':
        this.phaseTimer = 8.5;
        this.emotion = 'happy';
        this.setAnimState('music_bob');
        break;

      default:
        this.phaseTimer = 3.0;
        this.setAnimState('idle');
    }
  }

  private beginCarryReturn(resource: ResourceKind) {
    this.carryingResource = resource;
    this.status.carryingResource = resource;
    const dropYaw = Math.atan2(
      this.storagePos.x - this.villageStorage.dropoffPos.x,
      this.storagePos.y - this.villageStorage.dropoffPos.z,
    );
    this.setDestination(this.villageStorage.dropoffPos.x, this.villageStorage.dropoffPos.z, dropYaw);
    this.status.targetPosition = this.targetPos.clone();
    this.phase = 'carry_return';
    this.phaseTimer = 28;
    this.stuckCheckTimer = 0;
    this.stuckCount = 0;
    this.lastStuckCheckPos.copy(this.pos);
    this.emotion = 'happy';
    this.setAnimState(resource === 'stone' ? 'carry_heavy_walk' : 'carry_walk');
  }

  private steerToward(tx: number, tz: number, speed: number, dt: number): boolean {
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.28) {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      return true;
    }

    let dirX = dx / dist;
    let dirZ = dz / dist;

    const exp = this.worldContext?.expansion;
    const onBridge = Boolean(exp?.isOnConnectedBridge(this.pos.x, this.pos.z) || exp?.isOnConnectedBridge(tx, tz));
    const curIsland = exp?.getIslandAt(this.pos.x, this.pos.z) ?? 'main';

    if (!onBridge && curIsland === 'main') {
      // Ignore storage depot repulsion when delivering right to its front
      const nearStorageTarget =
        Math.hypot(tx - this.villageStorage.dropoffPos.x, tz - this.villageStorage.dropoffPos.z) < 0.5 ||
        Math.hypot(tx - this.villageStorage.emptyBasketPos.x, tz - this.villageStorage.emptyBasketPos.z) < 0.7;

      for (const o of this.obstacles) {
        if (o.kind === 'storage' && nearStorageTarget && dist < 1.35) continue;
        // Also allow approaching close to target tree/bush/log/crate
        if (Math.hypot(tx - o.x, tz - o.z) < o.r + 0.65 && dist < 1.15) continue;

        const ox = this.pos.x - o.x;
        const oz = this.pos.z - o.z;
        const od = Math.hypot(ox, oz);
        const safeDist = o.r + 0.44;
        if (od < safeDist && od > 0.001) {
          const push = ((safeDist - od) / safeDist) * 1.65;
          const nx = ox / od;
          const nz = oz / od;
          dirX += nx * push;
          dirZ += nz * push;
          const cross = dirX * nz - dirZ * nx;
          const sign = cross >= 0 ? 1 : -1;
          dirX += -nz * sign * push * 0.58;
          dirZ += nx * sign * push * 0.58;
        }
      }
    }

    const len = Math.hypot(dirX, dirZ) || 1;
    dirX /= len;
    dirZ /= len;

    const step = speed * dt;
    let nextX = this.pos.x + dirX * step;
    let nextZ = this.pos.z + dirZ * step;
    const probeX = this.pos.x + dirX * Math.max(0.42, step * 3);
    const probeZ = this.pos.z + dirZ * Math.max(0.42, step * 3);

    if (!onBridge && !this.isPointWalkable(probeX, probeZ, true)) {
      if (curIsland === 'main') {
        const cx = -this.pos.x;
        const cz = -this.pos.z;
        const cl = Math.hypot(cx, cz) || 1;
        dirX = cx / cl;
        dirZ = cz / cl;
        nextX = this.pos.x + dirX * step;
        nextZ = this.pos.z + dirZ * step;
      }
    }

    const nextH = this.getHeightAt(nextX, nextZ);
    if (nextH >= 0.2 || exp?.isOnConnectedBridge(nextX, nextZ)) {
      this.pos.x = nextX;
      this.pos.z = nextZ;
    } else {
      return true;
    }

    this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, speed, 9, dt);
    this.rotateTowardYaw(Math.atan2(dirX, dirZ), 7.5, dt);

    // Stuck recovery: first try lateral sidestep, then graceful bailout
    this.stuckCheckTimer += dt;
    if (this.stuckCheckTimer > 1.45) {
      const moved = Math.hypot(
        this.pos.x - this.lastStuckCheckPos.x,
        this.pos.z - this.lastStuckCheckPos.z,
      );
      this.lastStuckCheckPos.copy(this.pos);
      this.stuckCheckTimer = 0;
      if (moved < 0.16) {
        this.stuckCount++;
        const sideX = -dirZ * (this.stuckCount % 2 === 0 ? 0.35 : -0.35);
        const sideZ = dirX * (this.stuckCount % 2 === 0 ? 0.35 : -0.35);
        if (this.isPointWalkable(this.pos.x + sideX, this.pos.z + sideZ, true)) {
          this.pos.x += sideX;
          this.pos.z += sideZ;
        }
        if (this.stuckCount >= 2) {
          return true;
        }
      } else {
        this.stuckCount = 0;
      }
    }

    return false;
  }

  private rotateTowardYaw(desiredYaw: number, turnRate: number, dt: number) {
    let diff = desiredYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * (1 - Math.exp(-turnRate * dt));
  }

  private updateNeeds(dt: number) {
    let energyDelta = -0.35;
    let fullnessDelta = -0.45;
    let happinessDelta = 0.05;

    if (this.phase === 'carry_return' || this.activity === 'gather_wood' || this.activity === 'gather_stone') {
      energyDelta = -1.25;
      fullnessDelta = -0.55;
    } else if (this.activity === 'zoomies' || this.activity === 'chase_butterfly') {
      energyDelta = -1.75;
      fullnessDelta = -0.6;
      happinessDelta = 1.6;
    } else if (this.animState === 'nap') {
      energyDelta = 7.5;
      fullnessDelta = -0.18;
      happinessDelta = 0.6;
    } else if (this.animState === 'loaf' || this.activity === 'tent_rest') {
      energyDelta = 4.6;
      fullnessDelta = -0.22;
      happinessDelta = 0.7;
    } else if (this.animState === 'sit' || this.animState === 'in_basket' || this.animState === 'groom') {
      energyDelta = 3.2;
      fullnessDelta = -0.25;
      happinessDelta = 0.9;
    } else if (this.animState === 'eat') {
      fullnessDelta = 11.0;
      happinessDelta = 3.5;
      energyDelta = 1.5;
    }

    this.status.energy = THREE.MathUtils.clamp(this.status.energy + energyDelta * dt, 8, 100);
    this.status.fullness = THREE.MathUtils.clamp(this.status.fullness + fullnessDelta * dt, 10, 100);
    this.status.happiness = THREE.MathUtils.clamp(this.status.happiness + happinessDelta * dt, 15, 100);
  }

  public update(dt: number, elapsed: number) {
    this.animStateTime += dt;
    this.status.activityDuration += dt;
    this.pauseCooldown = Math.max(0, this.pauseCooldown - dt);

    this.updateNeeds(dt);

    const chasingButterfly =
      this.activity === 'chase_butterfly' &&
      (this.phase === 'pre_action' || this.phase === 'action');

    this.effects.update(dt, elapsed, chasingButterfly);

    const isRaining = this.isRainingOutdoor();

    // Occasional charming mid-task cat pauses (brief curiosity glance or quick groom)
    if (
      this.pauseTimer <= 0 &&
      this.pauseCooldown <= 0 &&
      this.phase === 'travel' &&
      !this.carryingResource &&
      this.activity !== 'eat_stored' &&
      this.waypointQueue.length === 0
    ) {
      this.pauseCooldown = 22.0 + this.rng() * 12.0;
      if (this.rng() < 0.25) {
        this.pauseTimer = 2.2;
        this.pauseAnim = this.rng() < 0.5 ? 'groom' : 'curious';
        this.emotion = this.pauseAnim === 'groom' ? 'relaxed' : 'surprised';
        this.setAnimState(this.pauseAnim);
      }
    }

    if (this.pauseTimer > 0) {
      this.pauseTimer -= dt;
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      if (this.pauseTimer <= 0) {
        this.emotion = 'happy';
        this.setAnimState(isRaining ? 'umbrella_walk' : 'walk');
      }
    } else if (this.phase === 'travel') {
      this.setAnimState(isRaining ? 'umbrella_walk' : 'walk');
      this.phaseTimer -= dt;
      const arrived = this.steerToward(
        this.targetPos.x,
        this.targetPos.z,
        this.personality.walkSpeed,
        dt,
      );
      if (arrived && this.waypointQueue.length > 0) {
        const nextWp = this.waypointQueue.shift()!;
        this.targetPos.copy(nextWp);
        this.targetYaw = this.waypointQueue.length === 0 ? this.finalTargetYaw : null;
        this.stuckCount = 0;
      } else if (arrived || this.phaseTimer <= 0) {
        this.enterActionPhase();
      }
    } else if (this.phase === 'pre_action') {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      this.phaseTimer -= dt;
      if (this.activity === 'chase_butterfly') {
        const bx = this.effects.butterflyPos.x - this.pos.x;
        const bz = this.effects.butterflyPos.z - this.pos.z;
        this.rotateTowardYaw(Math.atan2(bx, bz), 10, dt);
      }
      if (this.phaseTimer <= 0) {
        this.enterActionPhase();
      }
    } else if (this.phase === 'fish_cast') {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      if (this.targetYaw !== null) this.rotateTowardYaw(this.targetYaw, 8, dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'fish_wait';
        this.phaseTimer = 3.2 + this.rng() * 2.4;
        this.setAnimState('fish_wait');
      }
    } else if (this.phase === 'fish_wait') {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      if (this.targetYaw !== null) this.rotateTowardYaw(this.targetYaw, 6, dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'fish_bite';
        this.phaseTimer = 1.25;
        this.emotion = 'surprised';
        this.setAnimState('fish_bite');
        this.soundHooks.onFishSplash?.();
      }
    } else if (this.phase === 'fish_bite') {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'fish_reel';
        this.phaseTimer = 1.3;
        this.emotion = 'happy';
        this.setAnimState('fish_reel');
      }
    } else if (this.phase === 'fish_reel') {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        const caught = this.activeNode
          ? this.resourceWorld.harvestNode(this.activeNode.id, this.id)
          : true;
        this.activeNode = null;
        if (!caught) {
          this.pickNextActivity();
        } else {
          this.soundHooks.onFishCatch?.();
          if (this.status.fullness < 52 || this.rng() < 0.35) {
            this.phase = 'eat_fresh';
            this.phaseTimer = 2.8;
            this.emotion = 'happy';
            this.setAnimState('eat');
          } else {
            this.beginCarryReturn('fish');
          }
        }
      }
    } else if (this.phase === 'eat_fresh') {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.status.happiness = THREE.MathUtils.clamp(this.status.happiness + 8, 0, 100);
        this.pickNextActivity();
      }
    } else if (this.phase === 'carry_return') {
      const carrySpeed =
        this.carryingResource === 'stone'
          ? this.personality.walkSpeed * 0.72
          : this.personality.walkSpeed * 0.92;
      this.setAnimState(this.carryingResource === 'stone' ? 'carry_heavy_walk' : 'carry_walk');
      this.phaseTimer -= dt;
      const arrived = this.steerToward(this.targetPos.x, this.targetPos.z, carrySpeed, dt);
      if (arrived && this.waypointQueue.length > 0) {
        const nextWp = this.waypointQueue.shift()!;
        this.targetPos.copy(nextWp);
        this.targetYaw = this.waypointQueue.length === 0 ? this.finalTargetYaw : null;
        this.stuckCount = 0;
      } else if (arrived || this.phaseTimer <= 0) {
        this.phase = 'dropoff';
        this.phaseTimer = 0.55;
        this.setAnimState('pickup');
      }
    } else if (this.phase === 'dropoff') {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      if (this.targetYaw !== null) this.rotateTowardYaw(this.targetYaw, 8, dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.carryingResource) {
          this.villageStorage.add(this.carryingResource, 1);
          this.status.happiness = THREE.MathUtils.clamp(this.status.happiness + 6, 0, 100);
          this.carryingResource = null;
          this.status.carryingResource = null;
        }
        if (this.rng() < 0.2) {
          this.startActivity('in_basket');
        } else {
          this.pickNextActivity();
        }
      }
    } else if (this.phase === 'action') {
      this.phaseTimer -= dt;

      // Immediately respond to spontaneous cat events if currently just relaxing/strolling
      if (
        this.worldContext &&
        (this.activity === 'stroll' ||
          this.activity === 'sun_loaf' ||
          this.activity === 'tent_rest' ||
          this.activity === 'beach_sit' ||
          this.activity === 'gaze_sea')
      ) {
        const catEvent = this.worldContext.eventManager.consumeCatEvent();
        if (catEvent) {
          this.triggerEventActivity(catEvent);
          return;
        }
      }

      if (this.activity === 'chase_butterfly') {
        const bPos = this.effects.butterflyPos;
        const dist = Math.hypot(bPos.x - this.pos.x, bPos.z - this.pos.z);
        if (dist > 0.65) {
          this.setAnimState('run');
          this.steerToward(bPos.x, bPos.z, this.personality.runSpeed, dt);
          this.effects.spawnDust(this.pos.x, this.pos.y, this.pos.z);
        } else {
          this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
          this.setAnimState('curious');
          this.lookPitch = 0.85;
          this.rotateTowardYaw(Math.atan2(bPos.x - this.pos.x, bPos.z - this.pos.z), 8, dt);
        }
      } else if (this.activity === 'zoomies') {
        this.zoomiesAngle += dt * 1.45 * this.zoomiesDir;
        const aimX = this.pos.x + Math.sin(this.zoomiesAngle) * 1.8;
        const aimZ = this.pos.z + Math.cos(this.zoomiesAngle) * 1.8;
        this.steerToward(aimX, aimZ, this.personality.runSpeed * 1.05, dt);
        this.effects.spawnDust(this.pos.x, this.pos.y, this.pos.z);
      } else {
        this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 10, dt);
        if (this.targetYaw !== null) {
          this.rotateTowardYaw(this.targetYaw, 6.0, dt);
        }

        if (this.activity === 'log_sit' && this.logSeatSpot) {
          this.pos.x = THREE.MathUtils.damp(this.pos.x, this.logSeatSpot.seatX, 6, dt);
          this.pos.z = THREE.MathUtils.damp(this.pos.z, this.logSeatSpot.seatZ, 6, dt);
          this.elevatedOffsetY = THREE.MathUtils.damp(this.elevatedOffsetY, 0.28, 7, dt);
        } else if (this.activity === 'in_basket') {
          this.pos.x = THREE.MathUtils.damp(this.pos.x, this.villageStorage.emptyBasketPos.x, 7, dt);
          this.pos.z = THREE.MathUtils.damp(this.pos.z, this.villageStorage.emptyBasketPos.z, 7, dt);
          this.elevatedOffsetY = THREE.MathUtils.damp(this.elevatedOffsetY, 0.02, 7, dt);
        } else if (this.activity === 'event_box' && this.crateSeatSpot) {
          this.pos.x = THREE.MathUtils.damp(this.pos.x, this.crateSeatSpot.seatX, 6, dt);
          this.pos.z = THREE.MathUtils.damp(this.pos.z, this.crateSeatSpot.seatZ, 6, dt);
          this.elevatedOffsetY = THREE.MathUtils.damp(this.elevatedOffsetY, 0.34, 7, dt);
        }

        if (this.animState === 'nap') {
          this.effects.spawnSleepZ(this.pos.x, this.pos.y, this.pos.z);
        }
      }

      if (this.phaseTimer <= 0) {
        if (
          this.activity === 'gather_wood' ||
          this.activity === 'gather_stone' ||
          this.activity === 'gather_berry'
        ) {
          const kind: ResourceKind =
            this.activity === 'gather_wood'
              ? 'wood'
              : this.activity === 'gather_stone'
                ? 'stone'
                : 'berry';
          const collected = this.activeNode
            ? this.resourceWorld.harvestNode(this.activeNode.id, this.id)
            : false;
          this.activeNode = null;

          if (!collected) {
            this.pickNextActivity();
          } else if (kind === 'berry' && this.status.fullness < 48) {
            this.phase = 'eat_fresh';
            this.phaseTimer = 2.4;
            this.emotion = 'happy';
            this.setAnimState('eat');
          } else {
            this.beginCarryReturn(kind);
          }
        } else if (this.activity === 'build_project') {
          this.worldContext?.expansion.contributeToActiveProject((k, amt) =>
            this.villageStorage.consume(k, amt),
          );
          this.status.happiness = THREE.MathUtils.clamp(this.status.happiness + 9, 0, 100);
          this.pickNextActivity();
        } else if (this.activity === 'log_sit' && this.logSeatSpot) {
          this.pos.x = this.logSeatSpot.approachX;
          this.pos.z = this.logSeatSpot.approachZ;
          this.elevatedOffsetY = 0;
          this.pickNextActivity();
        } else if (this.activity === 'in_basket') {
          this.pos.x = this.villageStorage.emptyBasketPos.x;
          this.pos.z = this.villageStorage.emptyBasketPos.z + 0.46;
          this.elevatedOffsetY = 0;
          this.pickNextActivity();
        } else if (this.activity === 'event_box' && this.crateSeatSpot) {
          this.pos.x = this.crateSeatSpot.approachX;
          this.pos.z = this.crateSeatSpot.approachZ;
          this.elevatedOffsetY = 0;
          this.pickNextActivity();
        } else if (this.activity === 'zoomies' || this.activity === 'chase_butterfly') {
          this.phase = 'post_action';
          this.phaseTimer = 1.4;
          this.emotion = 'happy';
          this.setAnimState('idle');
        } else {
          this.pickNextActivity();
        }
      }
    } else if (this.phase === 'post_action') {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.pickNextActivity();
      }
    }

    // Smooth vertical terrain grounding
    const groundY = this.getHeightAt(this.pos.x, this.pos.z) + this.elevatedOffsetY;
    this.pos.y = THREE.MathUtils.damp(this.pos.y, groundY, 18, dt);

    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;

    // Step & purr ambient SFX hooks
    if (this.currentSpeed > 0.35) {
      this.stepSfxTimer -= dt;
      if (this.stepSfxTimer <= 0) {
        this.soundHooks.onStep?.(this.carryingResource === 'stone');
        this.stepSfxTimer = this.animState === 'run' ? 0.24 : 0.42;
      }
    }
    if (this.animState === 'nap' || this.animState === 'loaf' || this.animState === 'in_basket') {
      this.purrSfxTimer -= dt;
      if (this.purrSfxTimer <= 0) {
        this.soundHooks.onPurr?.();
        this.purrSfxTimer = 6.5 + this.rng() * 5.0;
      }
    }

    const season: SeasonKind = this.worldContext?.worldClock.getSnapshot().season ?? 'spring';
    this.animator.update(dt, elapsed, {
      state: this.animState,
      emotion: this.emotion,
      moveSpeed: this.currentSpeed,
      stateTime: this.animStateTime,
      lookYaw: this.lookYaw,
      lookPitch: this.lookPitch,
      carryingResource: this.carryingResource,
      waterLocalY: 0.09 - this.pos.y,
      season,
    });
  }

  public setSoundHooks(hooks: CatSoundHooks) {
    this.soundHooks = hooks;
  }

  public getWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.pos);
  }

  public onPlayerInteract() {
    this.status.affinity = THREE.MathUtils.clamp(this.status.affinity + 2, 0, 100);
    this.status.happiness = THREE.MathUtils.clamp(this.status.happiness + 4, 0, 100);
    this.emotion = 'happy';
    if (this.animState === 'nap' || this.animState === 'loaf') {
      this.soundHooks.onPurr?.();
    } else {
      this.soundHooks.onMeow?.();
    }
  }

  public getInfoCardData(day: number): CatInfoCardData {
    let moodLabel = '여유로워요';
    if (this.status.fullness < 36) moodLabel = '조금 배고파요';
    else if (this.status.energy < 34 || this.emotion === 'sleepy') moodLabel = '노곤노곤 졸려요';
    else if (this.status.happiness >= 82 || this.emotion === 'happy') moodLabel = '기분 최고예요';
    else if (this.emotion === 'curious' || this.emotion === 'surprised') moodLabel = '호기심이 가득해요';

    return {
      id: this.id,
      name: this.appearance.displayName,
      personalityTitle: '부지런한 개척자',
      activityLabel: ACTIVITY_LABELS_KO[this.activity] ?? '섬을 둘러보는 중',
      moodLabel,
      favorites: '물고기, 햇볕, 나무 상자',
      daysTogether: Math.max(1, day),
      affinity: Math.round(this.status.affinity),
    };
  }

  public serialize(): {
    posX: number;
    posZ: number;
    yaw: number;
    energy: number;
    fullness: number;
    happiness: number;
    affinity: number;
    activity: CatActivity;
  } {
    return {
      posX: Number(this.pos.x.toFixed(3)),
      posZ: Number(this.pos.z.toFixed(3)),
      yaw: Number(this.yaw.toFixed(3)),
      energy: Number(this.status.energy.toFixed(1)),
      fullness: Number(this.status.fullness.toFixed(1)),
      happiness: Number(this.status.happiness.toFixed(1)),
      affinity: Number(this.status.affinity.toFixed(1)),
      activity: this.activity,
    };
  }

  public hydrate(data: {
    posX: number;
    posZ: number;
    yaw: number;
    energy: number;
    fullness: number;
    happiness: number;
    affinity: number;
    activity: CatActivity;
  }) {
    if (this.isPointWalkable(data.posX, data.posZ, true)) {
      this.pos.set(data.posX, this.getHeightAt(data.posX, data.posZ), data.posZ);
    } else {
      this.pos.set(this.tentSpot.x, this.getHeightAt(this.tentSpot.x, this.tentSpot.z), this.tentSpot.z);
    }
    this.yaw = data.yaw;
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    this.lastStuckCheckPos.copy(this.pos);

    this.status.energy = THREE.MathUtils.clamp(data.energy, 10, 100);
    this.status.fullness = THREE.MathUtils.clamp(data.fullness, 15, 100);
    this.status.happiness = THREE.MathUtils.clamp(data.happiness, 20, 100);
    this.status.affinity = THREE.MathUtils.clamp(data.affinity, 0, 100);
    this.activity = data.activity ?? 'tent_rest';
    this.status.currentActivity = this.activity;
    this.phase = 'action';
    this.phaseTimer = 2.0;
    this.setAnimState('idle');
  }

  public dispose() {
    this.releaseActiveNode();
    this.rig.dispose();
    this.effects.dispose();
  }
}
