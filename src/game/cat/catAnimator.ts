import * as THREE from 'three';
import type { ResourceKind } from '../resources/resourceTypes';
import type { SeasonKind } from '../world/worldClock';
import type { CatRig } from './catModel';
import type { CatAnimState, CatEmotion } from './catTypes';

export interface CatAnimationInput {
  state: CatAnimState;
  emotion: CatEmotion;
  /** Current horizontal movement speed in world units/sec */
  moveSpeed: number;
  /** Elapsed time inside the current animation state (seconds) */
  stateTime: number;
  /** Head look offset toward an interest target (-1..+1 yaw/pitch) */
  lookYaw: number;
  lookPitch: number;
  /** Resource currently carried in paws (toggles 3D prop visibility) */
  carryingResource: ResourceKind | null;
  /** World water level Y minus cat root Y (for positioning fishing bobber on water) */
  waterLocalY: number;
  /** Active world season for straw hat (summer) & cozy scarf (winter) */
  season?: SeasonKind;
}

interface PoseTarget {
  bodyY: number;
  bodyZ: number;
  bodyPitch: number;
  bodyRoll: number;
  headX: number;
  headY: number;
  headZ: number;
  headPosY: number;
  headPosZ: number;
  lArmX: number;
  lArmY: number;
  lArmZ: number;
  rArmX: number;
  rArmY: number;
  rArmZ: number;
  lLegX: number;
  lLegY: number;
  lLegZ: number;
  rLegX: number;
  rLegY: number;
  rLegZ: number;
  tailX: [number, number, number, number];
  tailY: [number, number, number, number];
  lEarX: number;
  lEarY: number;
  lEarZ: number;
  rEarX: number;
  rEarY: number;
  rEarZ: number;
  eyelidAngle: number;
  happyEyes: boolean;
  yawnOpen: boolean;
  shadowScale: number;
}

const DEFAULT_POSE: PoseTarget = {
  bodyY: 0.21,
  bodyZ: 0,
  bodyPitch: 0,
  bodyRoll: 0,
  headX: 0,
  headY: 0,
  headZ: 0,
  headPosY: 0.232,
  headPosZ: 0.008,
  lArmX: 0.06,
  lArmY: 0,
  lArmZ: 0.14,
  rArmX: 0.06,
  rArmY: 0,
  rArmZ: -0.14,
  lLegX: 0,
  lLegY: 0,
  lLegZ: 0.02,
  rLegX: 0,
  rLegY: 0,
  rLegZ: -0.02,
  tailX: [0.22, 0.35, 0.32, 0.22],
  tailY: [0, 0, 0, 0],
  lEarX: 0.14,
  lEarY: -0.18,
  lEarZ: -0.34,
  rEarX: 0.14,
  rEarY: 0.18,
  rEarZ: 0.34,
  eyelidAngle: -Math.PI * 0.52,
  happyEyes: false,
  yawnOpen: false,
  shadowScale: 1.0,
};

// Pre-allocated helpers for fishing line geometry alignment (zero GC)
const _tipLocal = new THREE.Vector3();
const _bobberLocal = new THREE.Vector3();
const _lineDelta = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

/**
 * Procedural low-poly cat animator with smooth exponential damping,
 * irregular blinking, ear twitches, emotion overlays, carried resource props,
 * and fishing rod/bobber animation.
 */
export class CatAnimator {
  private rig: CatRig;
  private pose: PoseTarget = {
    ...DEFAULT_POSE,
    tailX: [...DEFAULT_POSE.tailX],
    tailY: [...DEFAULT_POSE.tailY],
  };

  private walkPhase = 0;
  private blinkTimer = 2.4;
  private blinkProgress = 0;
  private earTwitchTimer = 3.1;
  private earTwitchSide: 1 | -1 = 1;
  private earTwitchProgress = 0;

  constructor(rig: CatRig) {
    this.rig = rig;
  }

  public update(dt: number, elapsed: number, input: CatAnimationInput) {
    const p = this.pose;

    // Reset target pose values before evaluating active state
    p.bodyY = DEFAULT_POSE.bodyY;
    p.bodyZ = 0;
    p.bodyPitch = 0;
    p.bodyRoll = 0;
    p.headX = 0;
    p.headY = 0;
    p.headZ = 0;
    p.headPosY = DEFAULT_POSE.headPosY;
    p.headPosZ = DEFAULT_POSE.headPosZ;
    p.lArmX = DEFAULT_POSE.lArmX;
    p.lArmY = 0;
    p.lArmZ = DEFAULT_POSE.lArmZ;
    p.rArmX = DEFAULT_POSE.rArmX;
    p.rArmY = 0;
    p.rArmZ = DEFAULT_POSE.rArmZ;
    p.lLegX = 0;
    p.lLegY = 0;
    p.lLegZ = 0.02;
    p.rLegX = 0;
    p.rLegY = 0;
    p.rLegZ = -0.02;
    p.tailX[0] = 0.25;
    p.tailX[1] = 0.36;
    p.tailX[2] = 0.32;
    p.tailX[3] = 0.2;
    p.tailY[0] = 0;
    p.tailY[1] = 0;
    p.tailY[2] = 0;
    p.tailY[3] = 0;
    p.lEarX = DEFAULT_POSE.lEarX;
    p.lEarY = DEFAULT_POSE.lEarY;
    p.lEarZ = DEFAULT_POSE.lEarZ;
    p.rEarX = DEFAULT_POSE.rEarX;
    p.rEarY = DEFAULT_POSE.rEarY;
    p.rEarZ = DEFAULT_POSE.rEarZ;
    p.eyelidAngle = DEFAULT_POSE.eyelidAngle;
    p.happyEyes = false;
    p.yawnOpen = false;
    p.shadowScale = 1.0;

    // ---------------------------------------------------------------------
    // 1. Evaluate active animation state
    // ---------------------------------------------------------------------
    switch (input.state) {
      case 'idle': {
        const breath = Math.sin(elapsed * 2.1);
        p.bodyY = 0.21 + breath * 0.004;
        const lookWave = Math.sin(elapsed * 0.65) * 0.14;
        p.headY = lookWave + input.lookYaw * 0.28;
        p.headX = Math.sin(elapsed * 0.9) * 0.04 + input.lookPitch * 0.18;
        p.headZ = Math.sin(elapsed * 0.55) * 0.055;
        p.lArmZ = 0.14 + breath * 0.015;
        p.rArmZ = -0.14 - breath * 0.015;
        p.tailX[0] = 0.28;
        p.tailX[1] = 0.34;
        p.tailX[2] = 0.26;
        p.tailX[3] = 0.16;
        p.tailY[0] = Math.sin(elapsed * 1.45) * 0.18;
        p.tailY[1] = Math.sin(elapsed * 1.45 - 0.6) * 0.24;
        p.tailY[2] = Math.sin(elapsed * 1.45 - 1.2) * 0.28;
        p.tailY[3] = Math.sin(elapsed * 1.45 - 1.8) * 0.24;
        break;
      }

      case 'walk': {
        const speedNorm = THREE.MathUtils.clamp(input.moveSpeed / 0.85, 0.4, 1.8);
        this.walkPhase += dt * 7.8 * speedNorm;
        const s = Math.sin(this.walkPhase);
        const c = Math.cos(this.walkPhase);
        const bounce = Math.abs(s);

        p.bodyY = 0.21 + bounce * 0.022;
        p.bodyPitch = 0.07;
        p.bodyRoll = c * 0.055;
        p.headX = -0.04 + bounce * 0.03 + input.lookPitch * 0.12;
        p.headY = input.lookYaw * 0.22;
        p.headZ = -c * 0.04;

        p.lLegX = s * 0.58;
        p.rLegX = -s * 0.58;
        p.lArmX = -s * 0.48 + 0.08;
        p.rArmX = s * 0.48 + 0.08;
        p.lArmZ = 0.2;
        p.rArmZ = -0.2;

        p.tailX[0] = 0.52;
        p.tailX[1] = 0.48;
        p.tailX[2] = 0.35;
        p.tailX[3] = -0.25;
        p.tailY[0] = c * 0.2;
        p.tailY[1] = c * 0.26;
        p.tailY[2] = s * 0.22;
        p.tailY[3] = s * 0.18;

        p.lEarX = 0.14 + bounce * 0.08;
        p.rEarX = 0.14 + bounce * 0.08;
        break;
      }

      case 'umbrella_walk': {
        const speedNorm = THREE.MathUtils.clamp(input.moveSpeed / 0.82, 0.4, 1.7);
        this.walkPhase += dt * 7.4 * speedNorm;
        const s = Math.sin(this.walkPhase);
        const c = Math.cos(this.walkPhase);
        const bounce = Math.abs(s);

        p.bodyY = 0.21 + bounce * 0.018;
        p.bodyPitch = 0.05;
        p.bodyRoll = c * 0.048;
        p.headX = -0.02 + bounce * 0.025 + input.lookPitch * 0.12;
        p.headY = input.lookYaw * 0.2;
        p.headZ = -c * 0.035;

        p.lLegX = s * 0.54;
        p.rLegX = -s * 0.54;
        p.lArmX = -s * 0.38 + 0.06;
        p.lArmZ = 0.18;
        // Raise right paw steadily overhead holding the big green leaf umbrella!
        p.rArmX = -2.65 + bounce * 0.04;
        p.rArmY = 0.06;
        p.rArmZ = -0.14 + c * 0.03;

        p.tailX[0] = 0.44;
        p.tailX[1] = 0.4;
        p.tailX[2] = 0.28;
        p.tailY[0] = c * 0.18;
        p.tailY[1] = c * 0.22;
        break;
      }

      case 'carry_walk': {
        // Holding log, basket, or fish with both front paws while walking proudly
        const speedNorm = THREE.MathUtils.clamp(input.moveSpeed / 0.78, 0.4, 1.6);
        this.walkPhase += dt * 7.2 * speedNorm;
        const s = Math.sin(this.walkPhase);
        const c = Math.cos(this.walkPhase);
        const bounce = Math.abs(s);

        p.bodyY = 0.208 + bounce * 0.018;
        p.bodyPitch = 0.05;
        p.bodyRoll = c * 0.06;
        p.headX = -0.06 + bounce * 0.025;
        p.headZ = -c * 0.03;

        p.lLegX = s * 0.52;
        p.rLegX = -s * 0.52;
        // Both front arms tucked forward cradling carried item
        p.lArmX = -0.95;
        p.rArmX = -0.95;
        p.lArmY = -0.26;
        p.rArmY = 0.26;
        p.lArmZ = 0.06;
        p.rArmZ = -0.06;

        p.tailX[0] = 0.48;
        p.tailX[1] = 0.42;
        p.tailX[2] = 0.28;
        p.tailX[3] = -0.18;
        p.tailY[0] = c * 0.2;
        p.tailY[1] = c * 0.25;
        p.tailY[2] = s * 0.2;
        break;
      }

      case 'carry_heavy_walk': {
        // Waddling side-to-side carrying a heavy round stone!
        const speedNorm = THREE.MathUtils.clamp(input.moveSpeed / 0.62, 0.35, 1.5);
        this.walkPhase += dt * 6.4 * speedNorm;
        const s = Math.sin(this.walkPhase);
        const c = Math.cos(this.walkPhase);
        const bounce = Math.abs(s);

        p.bodyY = 0.202 + bounce * 0.014;
        p.bodyPitch = -0.04; // Leaning slightly back to balance stone weight
        p.bodyRoll = c * 0.14; // Cute pronounced waddle!
        p.headX = 0.05;
        p.headZ = -c * 0.09;

        p.lLegX = s * 0.44;
        p.rLegX = -s * 0.44;
        p.lLegZ = 0.08;
        p.rLegZ = -0.08;
        p.lArmX = -1.04;
        p.rArmX = -1.04;
        p.lArmY = -0.3;
        p.rArmY = 0.3;

        p.tailX[0] = 0.25;
        p.tailX[1] = 0.28;
        p.tailY[0] = -c * 0.24;
        p.tailY[1] = -c * 0.28;
        p.lEarZ = -0.4;
        p.rEarZ = 0.4;
        break;
      }

      case 'pickup': {
        // Crouch forward & scoop up wood/stone from ground
        const t = THREE.MathUtils.clamp(input.stateTime / 1.1, 0, 1);
        const dip = Math.sin(t * Math.PI);
        p.bodyY = 0.21 - dip * 0.048;
        p.bodyPitch = dip * 0.56;
        p.headX = dip * 0.22;
        p.lLegX = -dip * 0.32;
        p.rLegX = -dip * 0.32;
        p.lArmX = -dip * 1.1;
        p.rArmX = -dip * 1.1;
        p.lArmY = -0.22;
        p.rArmY = 0.22;
        p.tailX[0] = 0.45;
        p.tailY[0] = Math.sin(elapsed * 4.0) * 0.16;
        break;
      }

      case 'harvest': {
        // Stand up and reach front paws toward berry bush / low branches
        const wave = Math.sin(input.stateTime * 6.5);
        p.bodyY = 0.215 + Math.max(0, wave) * 0.012;
        p.bodyPitch = 0.12;
        p.headX = -0.18;
        p.headY = Math.sin(input.stateTime * 2.5) * 0.12;
        p.lArmX = -1.55 + wave * 0.22;
        p.rArmX = -1.45 - wave * 0.22;
        p.lArmZ = 0.06;
        p.rArmZ = -0.06;
        p.tailX[0] = 0.5;
        p.tailX[1] = 0.38;
        p.tailY[1] = Math.sin(elapsed * 4.5) * 0.22;
        p.lEarX = 0.26;
        p.rEarX = 0.26;
        break;
      }

      case 'fish_cast': {
        const t = THREE.MathUtils.clamp(input.stateTime / 1.1, 0, 1);
        const swing = t < 0.4 ? Math.sin((t / 0.4) * Math.PI * 0.5) * 0.55 : Math.cos(((t - 0.4) / 0.6) * Math.PI * 0.5) * 0.55 - 0.65;
        p.bodyY = 0.195;
        p.bodyPitch = t < 0.4 ? -0.12 : 0.14;
        p.rArmX = swing;
        p.rArmZ = -0.08;
        p.lArmX = -0.22;
        p.headX = -0.06;
        p.tailX[0] = 0.36;
        break;
      }

      case 'fish_wait': {
        // Seated or steady crouch at shoreline holding rod over water
        const breath = Math.sin(elapsed * 1.6);
        p.bodyY = 0.148 + breath * 0.003;
        p.bodyPitch = 0.06;
        p.lLegX = -1.25;
        p.rLegX = -1.25;
        p.lLegY = 0.22;
        p.rLegY = -0.22;
        p.lArmX = -0.35;
        p.lArmZ = 0.15;
        p.rArmX = -0.58 + breath * 0.03;
        p.rArmY = 0.08;
        p.rArmZ = -0.06;
        p.headX = 0.1 + breath * 0.02;
        p.headZ = 0.06;
        p.tailX[0] = 0.1;
        p.tailY[0] = 0.3;
        p.tailY[1] = 0.28 + Math.sin(elapsed * 1.2) * 0.12;
        p.tailY[2] = 0.2 + Math.sin(elapsed * 2.2) * 0.18;
        p.shadowScale = 1.08;
        break;
      }

      case 'fish_bite': {
        // Excited bobber tug! Ears forward, body alert, tail flicking!
        const tug = Math.sin(elapsed * 18.0);
        p.bodyY = 0.162;
        p.bodyPitch = 0.14;
        p.lLegX = -1.05;
        p.rLegX = -1.05;
        p.lArmX = -0.55;
        p.rArmX = -0.68 + tug * 0.08;
        p.headX = 0.06;
        p.lEarX = 0.34;
        p.rEarX = 0.34;
        p.tailX[0] = 0.32;
        p.tailY[1] = Math.sin(elapsed * 9.0) * 0.28;
        p.tailY[2] = Math.sin(elapsed * 11.0) * 0.36;
        p.shadowScale = 1.08;
        break;
      }

      case 'fish_reel': {
        // Pull rod high & celebrate catch!
        const t = THREE.MathUtils.clamp(input.stateTime / 1.3, 0, 1);
        const pull = Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.5);
        p.bodyY = 0.2 + pull * 0.02;
        p.bodyPitch = -0.18 * pull;
        p.rArmX = -0.6 - pull * 0.72;
        p.lArmX = -0.55;
        p.headX = -0.14 * pull;
        p.happyEyes = true;
        p.tailX[0] = 0.55;
        p.tailY[1] = Math.sin(elapsed * 7.5) * 0.28;
        break;
      }

      case 'eat': {
        // Seated happily nibbling caught fish or snack!
        const chew = Math.sin(elapsed * 10.5);
        p.bodyY = 0.145;
        p.bodyPitch = 0.14;
        p.lLegX = -1.28;
        p.rLegX = -1.28;
        p.lLegY = 0.22;
        p.rLegY = -0.22;
        p.lArmX = -0.85;
        p.rArmX = -0.85;
        p.lArmY = -0.28;
        p.rArmY = 0.28;
        p.headX = 0.34 + chew * 0.08;
        p.happyEyes = true;
        p.tailX[0] = 0.12;
        p.tailY[0] = 0.25 + Math.sin(elapsed * 3.5) * 0.2;
        p.tailY[1] = 0.24 + Math.sin(elapsed * 3.5 - 0.5) * 0.22;
        p.shadowScale = 1.08;
        break;
      }

      case 'in_basket': {
        // Cozily tucked inside the empty depot basket with head & paws resting on rim!
        const breath = Math.sin(elapsed * 1.7);
        p.bodyY = 0.148 + breath * 0.004;
        p.bodyPitch = 0.08;
        p.lLegX = -1.45;
        p.rLegX = -1.45;
        p.lArmX = -0.65;
        p.rArmX = -0.65;
        p.lArmZ = 0.18;
        p.rArmZ = -0.18;
        p.headX = 0.02 + Math.sin(elapsed * 0.7) * 0.05;
        p.headY = Math.sin(elapsed * 0.5) * 0.22;
        p.headZ = Math.sin(elapsed * 0.4) * 0.06;
        p.tailX[0] = 0.45;
        p.tailX[1] = 0.42;
        p.tailY[1] = Math.sin(elapsed * 2.0) * 0.22;
        p.tailY[2] = Math.sin(elapsed * 2.0 - 0.7) * 0.26;
        p.shadowScale = 0.01; // Basket already casts its own shadow
        break;
      }

      case 'run': {
        const speedNorm = THREE.MathUtils.clamp(input.moveSpeed / 2.1, 0.7, 1.5);
        this.walkPhase += dt * 13.5 * speedNorm;
        const s = Math.sin(this.walkPhase);
        const c = Math.cos(this.walkPhase);
        const gallopLift = Math.max(0, s);

        p.bodyY = 0.175 + gallopLift * 0.036;
        p.bodyPitch = 0.64 + c * 0.14;
        p.bodyRoll = Math.sin(this.walkPhase * 0.5) * 0.04;
        p.headX = -0.48 - c * 0.1;
        p.headY = input.lookYaw * 0.18;
        p.headPosY = 0.218;
        p.headPosZ = 0.042;

        const frontWave = Math.sin(this.walkPhase);
        const backWave = Math.sin(this.walkPhase + Math.PI * 0.82);
        p.lArmX = -0.78 + frontWave * 0.56;
        p.rArmX = -0.78 + Math.sin(this.walkPhase + 0.35) * 0.56;
        p.lArmZ = 0.08;
        p.rArmZ = -0.08;
        p.lLegX = -0.25 + backWave * 0.65;
        p.rLegX = -0.25 + Math.sin(this.walkPhase + Math.PI * 0.82 + 0.35) * 0.65;

        p.tailX[0] = -0.32;
        p.tailX[1] = 0.14;
        p.tailX[2] = 0.18;
        p.tailX[3] = 0.12;
        p.tailY[0] = c * 0.24;
        p.tailY[1] = c * 0.28;
        p.tailY[2] = s * 0.25;
        p.tailY[3] = s * 0.2;

        p.lEarX = -0.08;
        p.rEarX = -0.08;
        p.lEarZ = -0.46;
        p.rEarZ = 0.46;
        p.shadowScale = 1.12;
        break;
      }

      case 'sit': {
        p.bodyY = 0.142;
        p.bodyPitch = 0.06;
        p.lLegX = -1.28;
        p.rLegX = -1.28;
        p.lLegY = 0.22;
        p.rLegY = -0.22;
        p.lArmX = -0.28;
        p.rArmX = -0.28;
        p.lArmZ = 0.12;
        p.rArmZ = -0.12;

        p.headX = 0.04 + Math.sin(elapsed * 0.8) * 0.04 + input.lookPitch * 0.15;
        p.headY = Math.sin(elapsed * 0.55) * 0.16 + input.lookYaw * 0.25;
        p.headZ = Math.sin(elapsed * 0.45) * 0.05;

        p.tailX[0] = 0.08;
        p.tailX[1] = 0.12;
        p.tailX[2] = 0.18;
        p.tailX[3] = 0.22;
        const wag = Math.sin(elapsed * 1.9);
        p.tailY[0] = 0.35 + wag * 0.22;
        p.tailY[1] = 0.32 + wag * 0.26;
        p.tailY[2] = 0.28 + wag * 0.22;
        p.tailY[3] = 0.22 + wag * 0.18;
        p.shadowScale = 1.08;
        break;
      }

      case 'groom': {
        const cycle = (input.stateTime % 3.2) / 3.2;
        p.bodyY = 0.142;
        p.bodyPitch = 0.12;
        p.lLegX = -1.3;
        p.rLegX = -1.3;
        p.lLegY = 0.24;
        p.rLegY = -0.24;
        p.lArmX = -0.25;
        p.lArmZ = 0.15;

        if (cycle < 0.45) {
          const lick = Math.sin((cycle / 0.45) * Math.PI * 3);
          p.rArmX = -1.35 + lick * 0.14;
          p.rArmY = 0.38;
          p.rArmZ = 0.22;
          p.headX = 0.24 + lick * 0.05;
          p.headY = -0.14;
          p.headZ = 0.1;
        } else {
          const wipe = Math.sin(((cycle - 0.45) / 0.55) * Math.PI * 2);
          p.rArmX = -1.95 + wipe * 0.26;
          p.rArmY = 0.24;
          p.rArmZ = 0.18 - wipe * 0.1;
          p.headX = 0.08;
          p.headY = -0.22;
          p.headZ = 0.22 + wipe * 0.08;
          p.rEarZ = 0.65 + wipe * 0.15;
          p.rEarX = -0.15;
        }

        p.happyEyes = true;
        p.tailX[0] = 0.08;
        p.tailY[0] = 0.45 + Math.sin(elapsed * 1.1) * 0.1;
        p.tailY[1] = 0.42;
        p.tailY[2] = 0.35;
        p.shadowScale = 1.08;
        break;
      }

      case 'loaf': {
        const breath = Math.sin(elapsed * 1.45);
        p.bodyY = 0.122 + breath * 0.003;
        p.bodyPitch = 0.28;
        p.lArmX = -1.25;
        p.lArmY = -0.35;
        p.lArmZ = 0.42;
        p.rArmX = -1.25;
        p.rArmY = 0.35;
        p.rArmZ = -0.42;
        p.lLegX = -1.48;
        p.lLegZ = 0.2;
        p.rLegX = -1.48;
        p.rLegZ = -0.2;
        p.headX = -0.22 + breath * 0.025;
        p.headY = Math.sin(elapsed * 0.35) * 0.08;
        p.headPosY = 0.205;
        p.headPosZ = 0.032;

        p.tailX[0] = 0.04;
        p.tailX[1] = 0.05;
        p.tailX[2] = 0.05;
        p.tailX[3] = 0.04;
        p.tailY[0] = 0.58;
        p.tailY[1] = 0.65;
        p.tailY[2] = 0.62;
        p.tailY[3] = 0.48 + Math.sin(elapsed * 0.9) * 0.06;
        p.eyelidAngle = -0.24;
        p.shadowScale = 1.24;
        break;
      }

      case 'nap': {
        const breath = Math.sin(elapsed * 1.25);
        p.bodyY = 0.118 + breath * 0.004;
        p.bodyPitch = 0.48;
        p.bodyRoll = 0.28;
        p.lArmX = -1.32;
        p.rArmX = -1.1;
        p.lArmZ = 0.32;
        p.rArmZ = -0.22;
        p.lLegX = -1.45;
        p.rLegX = -1.35;

        p.headX = -0.18;
        p.headY = 0.45;
        p.headZ = -0.32 + breath * 0.03;
        p.headPosY = 0.195;
        p.headPosZ = 0.035;

        p.tailX[0] = 0.05;
        p.tailX[1] = 0.06;
        p.tailX[2] = 0.06;
        p.tailX[3] = 0.04;
        p.tailY[0] = 0.62;
        p.tailY[1] = 0.68;
        p.tailY[2] = 0.68;
        p.tailY[3] = 0.56;

        p.lEarZ = -0.52;
        p.rEarZ = 0.52;
        p.happyEyes = true;
        p.shadowScale = 1.3;
        break;
      }

      case 'stretch': {
        const t = THREE.MathUtils.clamp(input.stateTime / 3.4, 0, 1);
        const curve = Math.sin(t * Math.PI);
        p.bodyY = 0.175 + curve * 0.015;
        p.bodyZ = -curve * 0.03;
        p.bodyPitch = curve * 0.72;
        p.headX = -curve * 0.52;
        p.headPosY = 0.222;
        p.headPosZ = 0.032;
        p.lArmX = -curve * 1.48;
        p.rArmX = -curve * 1.48;
        p.lArmZ = 0.08;
        p.rArmZ = -0.08;
        p.lLegX = -curve * 0.45;
        p.rLegX = -curve * 0.45;

        p.tailX[0] = curve * 0.75;
        p.tailX[1] = curve * 0.45;
        p.tailX[2] = curve * 0.25;
        p.tailX[3] = -curve * 0.2;
        p.tailY[3] = Math.sin(elapsed * 11.0) * 0.12 * curve;

        if (t > 0.28 && t < 0.72) {
          p.happyEyes = true;
          p.yawnOpen = true;
          p.lEarZ = -0.52;
          p.rEarZ = 0.52;
        }
        p.shadowScale = 1.18;
        break;
      }

      case 'curious': {
        p.bodyY = 0.185;
        p.bodyPitch = 0.22;
        p.headX = -0.14 + input.lookPitch * 0.2;
        p.headY = input.lookYaw * 0.35;
        p.headZ = 0.26;
        p.lLegX = -0.26;
        p.rLegX = -0.26;
        p.lArmX = -0.16;
        p.rArmX = -0.16;
        p.lArmZ = 0.18;
        p.rArmZ = -0.18;
        p.lEarX = 0.34;
        p.rEarX = 0.34;
        p.lEarZ = -0.22;
        p.rEarZ = 0.22;

        p.tailX[0] = 0.22;
        p.tailX[1] = 0.3;
        p.tailX[2] = 0.25;
        p.tailX[3] = 0.2;
        p.tailY[0] = Math.sin(elapsed * 2.2) * 0.1;
        p.tailY[1] = Math.sin(elapsed * 4.0) * 0.16;
        p.tailY[2] = Math.sin(elapsed * 7.5) * 0.26;
        p.tailY[3] = Math.sin(elapsed * 10.5) * 0.36;
        p.shadowScale = 1.06;
        break;
      }

      case 'hammer': {
        const tap = Math.sin(elapsed * 11.5);
        p.bodyY = 0.198 + Math.max(0, tap) * 0.014;
        p.bodyPitch = 0.16 + tap * 0.08;
        p.headX = 0.1 + tap * 0.06;
        p.lArmX = -0.35;
        p.lArmZ = 0.16;
        p.rArmX = -1.35 + tap * 0.58;
        p.rArmZ = -0.06;
        p.tailX[0] = 0.42;
        p.tailY[1] = Math.sin(elapsed * 5.0) * 0.22;
        p.lEarX = 0.22;
        p.rEarX = 0.22;
        break;
      }

      case 'roast_fish': {
        const breath = Math.sin(elapsed * 1.8);
        p.bodyY = 0.146 + breath * 0.003;
        p.bodyPitch = 0.08;
        p.lLegX = -1.26;
        p.rLegX = -1.26;
        p.lLegY = 0.22;
        p.rLegY = -0.22;
        p.lArmX = -0.32;
        p.lArmZ = 0.14;
        p.rArmX = -0.78 + Math.sin(elapsed * 2.4) * 0.07;
        p.rArmY = 0.12;
        p.rArmZ = -0.05;
        p.headX = 0.08 + breath * 0.03;
        p.headZ = Math.sin(elapsed * 1.1) * 0.06;
        p.happyEyes = true;
        p.tailX[0] = 0.1;
        p.tailY[0] = 0.32 + Math.sin(elapsed * 2.2) * 0.16;
        p.tailY[1] = 0.28 + Math.sin(elapsed * 2.2 - 0.5) * 0.18;
        p.shadowScale = 1.08;
        break;
      }

      case 'music_bob': {
        const sway = Math.sin(elapsed * 4.4);
        const bounce = Math.abs(Math.sin(elapsed * 4.4));
        p.bodyY = 0.15 + bounce * 0.015;
        p.bodyRoll = sway * 0.09;
        p.lLegX = -1.22;
        p.rLegX = -1.22;
        p.lLegY = 0.2;
        p.rLegY = -0.2;
        p.lArmX = -0.68 + sway * 0.35;
        p.rArmX = -0.68 - sway * 0.35;
        p.lArmZ = 0.24;
        p.rArmZ = -0.24;
        p.headZ = sway * 0.16;
        p.headY = sway * 0.18;
        p.happyEyes = true;
        p.tailX[0] = 0.36;
        p.tailY[0] = sway * 0.28;
        p.tailY[1] = sway * 0.34;
        p.shadowScale = 1.08;
        break;
      }
    }

    // ---------------------------------------------------------------------
    // 2. Apply emotion modifiers
    // ---------------------------------------------------------------------
    switch (input.emotion) {
      case 'happy':
        p.tailY[1] += Math.sin(elapsed * 4.5) * 0.12;
        p.tailY[2] += Math.sin(elapsed * 4.5 - 0.5) * 0.15;
        break;
      case 'relaxed':
        if (input.state === 'idle' || input.state === 'sit') {
          p.eyelidAngle = Math.max(p.eyelidAngle, -0.42);
        }
        break;
      case 'curious':
        p.lEarX += 0.12;
        p.rEarX += 0.12;
        break;
      case 'sleepy':
        if (!p.happyEyes) {
          p.eyelidAngle = Math.max(p.eyelidAngle, -0.18);
        }
        p.lEarZ -= 0.1;
        p.rEarZ += 0.1;
        break;
      case 'surprised':
        p.lEarX += 0.2;
        p.rEarX += 0.2;
        p.lEarZ += 0.1;
        p.rEarZ -= 0.1;
        p.tailX[0] = 0.72;
        p.tailX[1] = 0.4;
        p.tailX[2] = 0.2;
        p.eyelidAngle = -Math.PI * 0.62;
        break;
    }

    // ---------------------------------------------------------------------
    // 3. Irregular natural eye blinking & single-ear twitching
    // ---------------------------------------------------------------------
    if (!p.happyEyes && input.state !== 'nap') {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0 && this.blinkProgress === 0) {
        this.blinkProgress = 0.001;
        this.blinkTimer = Math.random() < 0.22 ? 0.35 : 2.5 + Math.random() * 3.8;
      }
      if (this.blinkProgress > 0) {
        this.blinkProgress += dt * 7.2;
        const blinkAmt = Math.sin(Math.min(1, this.blinkProgress) * Math.PI);
        p.eyelidAngle = THREE.MathUtils.lerp(p.eyelidAngle, 0.48, blinkAmt);
        if (this.blinkProgress >= 1) {
          this.blinkProgress = 0;
        }
      }
    }

    this.earTwitchTimer -= dt;
    if (this.earTwitchTimer <= 0 && this.earTwitchProgress === 0) {
      this.earTwitchProgress = 0.001;
      this.earTwitchSide = Math.random() < 0.5 ? 1 : -1;
      this.earTwitchTimer = 2.6 + Math.random() * 4.5;
    }
    if (this.earTwitchProgress > 0) {
      this.earTwitchProgress += dt * 6.5;
      const flick = Math.sin(Math.min(1, this.earTwitchProgress) * Math.PI * 2) * 0.28;
      if (this.earTwitchSide > 0) {
        p.lEarZ -= flick;
        p.lEarX += flick * 0.5;
      } else {
        p.rEarZ += flick;
        p.rEarX += flick * 0.5;
      }
      if (this.earTwitchProgress >= 1) {
        this.earTwitchProgress = 0;
      }
    }

    // ---------------------------------------------------------------------
    // 4. Smooth damped interpolation onto Three.js rig
    // ---------------------------------------------------------------------
    const dampSpeed = input.state === 'run' ? 16 : 10;
    const damp = (cur: number, target: number, s = dampSpeed) =>
      THREE.MathUtils.damp(cur, target, s, dt);

    this.rig.bodyGroup.position.y = damp(this.rig.bodyGroup.position.y, p.bodyY);
    this.rig.bodyGroup.position.z = damp(this.rig.bodyGroup.position.z, p.bodyZ);
    this.rig.bodyGroup.rotation.x = damp(this.rig.bodyGroup.rotation.x, p.bodyPitch);
    this.rig.bodyGroup.rotation.z = damp(this.rig.bodyGroup.rotation.z, p.bodyRoll);

    this.rig.headGroup.position.y = damp(this.rig.headGroup.position.y, p.headPosY);
    this.rig.headGroup.position.z = damp(this.rig.headGroup.position.z, p.headPosZ);
    this.rig.headGroup.rotation.x = damp(this.rig.headGroup.rotation.x, p.headX);
    this.rig.headGroup.rotation.y = damp(this.rig.headGroup.rotation.y, p.headY);
    this.rig.headGroup.rotation.z = damp(this.rig.headGroup.rotation.z, p.headZ);

    this.rig.leftArm.rotation.x = damp(this.rig.leftArm.rotation.x, p.lArmX);
    this.rig.leftArm.rotation.y = damp(this.rig.leftArm.rotation.y, p.lArmY);
    this.rig.leftArm.rotation.z = damp(this.rig.leftArm.rotation.z, p.lArmZ);
    this.rig.rightArm.rotation.x = damp(this.rig.rightArm.rotation.x, p.rArmX);
    this.rig.rightArm.rotation.y = damp(this.rig.rightArm.rotation.y, p.rArmY);
    this.rig.rightArm.rotation.z = damp(this.rig.rightArm.rotation.z, p.rArmZ);

    this.rig.leftLeg.rotation.x = damp(this.rig.leftLeg.rotation.x, p.lLegX);
    this.rig.leftLeg.rotation.y = damp(this.rig.leftLeg.rotation.y, p.lLegY);
    this.rig.leftLeg.rotation.z = damp(this.rig.leftLeg.rotation.z, p.lLegZ);
    this.rig.rightLeg.rotation.x = damp(this.rig.rightLeg.rotation.x, p.rLegX);
    this.rig.rightLeg.rotation.y = damp(this.rig.rightLeg.rotation.y, p.rLegY);
    this.rig.rightLeg.rotation.z = damp(this.rig.rightLeg.rotation.z, p.rLegZ);

    for (let i = 0; i < this.rig.tailSegments.length; i++) {
      const seg = this.rig.tailSegments[i];
      seg.rotation.x = damp(seg.rotation.x, p.tailX[i], 11);
      seg.rotation.y = damp(seg.rotation.y, p.tailY[i], 11);
    }

    this.rig.leftEar.rotation.x = damp(this.rig.leftEar.rotation.x, p.lEarX, 14);
    this.rig.leftEar.rotation.y = damp(this.rig.leftEar.rotation.y, p.lEarY, 14);
    this.rig.leftEar.rotation.z = damp(this.rig.leftEar.rotation.z, p.lEarZ, 14);
    this.rig.rightEar.rotation.x = damp(this.rig.rightEar.rotation.x, p.rEarX, 14);
    this.rig.rightEar.rotation.y = damp(this.rig.rightEar.rotation.y, p.rEarY, 14);
    this.rig.rightEar.rotation.z = damp(this.rig.rightEar.rotation.z, p.rEarZ, 14);

    const breeze =
      Math.sin(elapsed * 2.6) * 0.04 +
      (input.moveSpeed > 0.3 ? Math.sin(this.walkPhase) * 0.08 : 0);
    this.rig.scarfEnds.rotation.x = damp(
      this.rig.scarfEnds.rotation.x,
      -0.05 - input.moveSpeed * 0.14 + breeze,
      9,
    );
    this.rig.scarfEnds.rotation.z = damp(this.rig.scarfEnds.rotation.z, breeze * 0.6, 9);

    this.rig.leftEyelid.rotation.x = damp(this.rig.leftEyelid.rotation.x, p.eyelidAngle, 24);
    this.rig.rightEyelid.rotation.x = damp(this.rig.rightEyelid.rotation.x, p.eyelidAngle, 24);
    this.rig.leftHappyLid.visible = p.happyEyes;
    this.rig.rightHappyLid.visible = p.happyEyes;
    this.rig.leftEye.children[0].visible = !p.happyEyes;
    this.rig.leftEye.children[1].visible = !p.happyEyes;
    this.rig.leftEyelid.visible = !p.happyEyes;
    this.rig.rightEye.children[0].visible = !p.happyEyes;
    this.rig.rightEye.children[1].visible = !p.happyEyes;
    this.rig.rightEyelid.visible = !p.happyEyes;

    this.rig.mouthNormal.visible = !p.yawnOpen;
    this.rig.mouthYawn.visible = p.yawnOpen;

    const shScale = damp(this.rig.contactShadow.scale.x, p.shadowScale, 8);
    this.rig.contactShadow.scale.setScalar(shScale);

    // ---------------------------------------------------------------------
    // 5. Carried Resource Props, Seasonal Accessories & Fishing/Event Visuals
    // ---------------------------------------------------------------------
    const season = input.season ?? 'spring';
    this.rig.strawHatGroup.visible = season === 'summer';
    this.rig.winterScarfGroup.visible = season === 'winter';
    this.rig.accessoriesGroup.visible = season !== 'winter';

    this.rig.leafUmbrellaGroup.visible = input.state === 'umbrella_walk';
    this.rig.hammerGroup.visible = input.state === 'hammer';
    this.rig.roastStickGroup.visible = input.state === 'roast_fish';
    this.rig.musicNotesGroup.visible = input.state === 'music_bob';
    if (this.rig.musicNotesGroup.visible) {
      this.rig.musicNotesGroup.position.y = 0.2 + Math.sin(elapsed * 3.8) * 0.032;
      this.rig.musicNotesGroup.rotation.z = Math.sin(elapsed * 2.6) * 0.12;
    }

    const isEating = input.state === 'eat';
    this.rig.carryLog.visible = !isEating && input.carryingResource === 'wood';
    this.rig.carryStone.visible = !isEating && input.carryingResource === 'stone';
    this.rig.carryBasket.visible = !isEating && input.carryingResource === 'berry';
    this.rig.carryFish.visible = !isEating && input.carryingResource === 'fish';
    this.rig.eatSnack.visible = isEating;

    const isFishing =
      input.state === 'fish_cast' ||
      input.state === 'fish_wait' ||
      input.state === 'fish_bite' ||
      input.state === 'fish_reel';

    this.rig.fishingRodGroup.visible = isFishing;
    this.rig.fishingLineMesh.visible = isFishing;
    this.rig.fishingBobber.visible = isFishing;
    this.rig.caughtFishMesh.visible = input.state === 'fish_reel';
    this.rig.fishRippleMesh.visible =
      input.state === 'fish_wait' || input.state === 'fish_bite';

    if (isFishing) {
      this.rig.root.updateMatrixWorld(true);
      this.rig.rodTipAnchor.getWorldPosition(_tipLocal);
      this.rig.root.worldToLocal(_tipLocal);

      const waterY = input.waterLocalY;
      if (input.state === 'fish_cast') {
        const t = THREE.MathUtils.clamp(input.stateTime / 1.1, 0, 1);
        const arc = Math.sin(t * Math.PI) * 0.42;
        _bobberLocal.set(
          -0.06,
          THREE.MathUtils.lerp(_tipLocal.y - 0.1, waterY, t) + arc,
          THREE.MathUtils.lerp(_tipLocal.z, 1.32, t),
        );
      } else if (input.state === 'fish_wait') {
        _bobberLocal.set(-0.06, waterY + Math.sin(elapsed * 3.0) * 0.015, 1.32);
        this.rig.fishRippleMesh.position.set(-0.06, waterY + 0.01, 1.32);
        const rp = 0.85 + Math.sin(elapsed * 2.4) * 0.25;
        this.rig.fishRippleMesh.scale.setScalar(rp);
      } else if (input.state === 'fish_bite') {
        _bobberLocal.set(-0.06, waterY + Math.sin(elapsed * 22.0) * 0.048, 1.32);
        this.rig.fishRippleMesh.position.set(-0.06, waterY + 0.012, 1.32);
        const rp = 1.15 + Math.abs(Math.sin(elapsed * 14.0)) * 0.65;
        this.rig.fishRippleMesh.scale.setScalar(rp);
      } else {
        // fish_reel: lift caught fish cleanly under rod tip!
        const t = THREE.MathUtils.clamp(input.stateTime / 1.3, 0, 1);
        _bobberLocal.set(
          -0.06,
          THREE.MathUtils.lerp(waterY, _tipLocal.y - 0.24, t),
          THREE.MathUtils.lerp(1.32, _tipLocal.z, t),
        );
        this.rig.caughtFishMesh.position.set(
          _bobberLocal.x,
          _bobberLocal.y - 0.08,
          _bobberLocal.z,
        );
        this.rig.caughtFishMesh.rotation.y = Math.sin(elapsed * 16.0) * 0.35;
      }

      this.rig.fishingBobber.position.copy(_bobberLocal);

      // Align thin line cylinder between rod tip and bobber
      _lineDelta.subVectors(_bobberLocal, _tipLocal);
      const lineLen = Math.max(0.02, _lineDelta.length());
      this.rig.fishingLineMesh.position.copy(_tipLocal).addScaledVector(_lineDelta, 0.5);
      this.rig.fishingLineMesh.scale.set(1, lineLen, 1);
      _lineDelta.normalize();
      this.rig.fishingLineMesh.quaternion.setFromUnitVectors(_upVec, _lineDelta);
    }
  }
}
