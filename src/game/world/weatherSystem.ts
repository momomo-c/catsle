import * as THREE from 'three';
import { createSeededRng } from '../noise';
import type { SeasonKind, WorldTimeSnapshot } from './worldClock';

export type WeatherKind = 'sunny' | 'cloudy' | 'rain' | 'fog';

export const WEATHER_LABELS: Record<WeatherKind, string> = {
  sunny: '맑음',
  cloudy: '구름 많음',
  rain: '가벼운 비',
  fog: '옅은 안개',
};

interface RainDrop {
  x: number;
  y: number;
  z: number;
  speed: number;
}

interface WaterRipple {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  active: boolean;
}

/**
 * Dynamic island weather system changing every 3~8 game hours:
 * - Sunny 50%, Cloudy 25%, Light Rain 15% (slightly higher in summer), Light Fog 10%
 * - Pooled low-poly rain streaks & concentric water surface ripples during rain
 * - Emits post-rain rainbow trigger when rain clears to sunny/cloudy
 */
export class WeatherSystem {
  public readonly root = new THREE.Group();

  private rng: () => number;
  private currentWeather: WeatherKind = 'sunny';
  private nextChangeGameMinute: number;
  private rainIntensity = 0;
  private cloudCover = 0.25;
  private fogBoost = 0;
  private pendingRainbow = false;

  private rainInstanced: THREE.InstancedMesh;
  private rainDrops: RainDrop[] = [];
  private rainMat: THREE.MeshBasicMaterial;
  private rainDummy = new THREE.Object3D();

  private ripples: WaterRipple[] = [];
  private rippleCooldown = 0;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(seed = 202604, initialGameMinutes = 480) {
    this.rng = createSeededRng(seed + 1313);
    // Initial sunny morning for 4~7 game hours before first transition
    this.nextChangeGameMinute = initialGameMinutes + 240 + this.rng() * 180;

    // Pooled rain streaks
    const dropCount = 140;
    const dropGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.42, 4);
    dropGeo.rotateZ(0.09);
    this.rainMat = new THREE.MeshBasicMaterial({
      color: '#DCF0F5',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.disposables.push(dropGeo, this.rainMat);

    this.rainInstanced = new THREE.InstancedMesh(dropGeo, this.rainMat, dropCount);
    this.rainInstanced.frustumCulled = false;
    this.rainInstanced.visible = false;
    this.root.add(this.rainInstanced);

    for (let i = 0; i < dropCount; i++) {
      this.rainDrops.push({
        x: (this.rng() - 0.5) * 42,
        y: 0.5 + this.rng() * 14,
        z: (this.rng() - 0.5) * 38,
        speed: 13 + this.rng() * 5,
      });
    }

    // Pooled concentric water surface ripples
    const rippleGeo = new THREE.RingGeometry(0.1, 0.145, 14);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: '#F6FCFD',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposables.push(rippleGeo, rippleMat);

    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(rippleGeo, rippleMat);
      m.visible = false;
      m.renderOrder = 3;
      this.root.add(m);
      this.ripples.push({ mesh: m, age: 0, maxAge: 0.9, active: false });
    }
  }

  private pickNextWeather(season: SeasonKind): WeatherKind {
    // Base probabilities: sunny 50%, cloudy 25%, rain 15%, fog 10%
    // Summer has slightly higher sudden shower probability
    const rainChance = season === 'summer' ? 0.22 : season === 'winter' ? 0.08 : 0.15;
    const sunnyChance = season === 'summer' ? 0.48 : 0.50;
    const cloudyChance = 0.25;

    const r = this.rng();
    if (r < sunnyChance) return 'sunny';
    if (r < sunnyChance + cloudyChance) return 'cloudy';
    if (r < sunnyChance + cloudyChance + rainChance) return 'rain';
    return 'fog';
  }

  public update(dt: number, clockSnap: WorldTimeSnapshot) {
    if (clockSnap.totalGameMinutes >= this.nextChangeGameMinute) {
      const prev = this.currentWeather;
      let next = this.pickNextWeather(clockSnap.season);
      // Avoid very rare double-fog back-to-back
      if (next === prev && next !== 'sunny' && this.rng() < 0.55) {
        next = 'sunny';
      }
      this.currentWeather = next;
      // 3 to 8 game hours = 180 to 480 game minutes
      this.nextChangeGameMinute =
        clockSnap.totalGameMinutes + 180 + this.rng() * 300;

      if (prev === 'rain' && (next === 'sunny' || next === 'cloudy') && this.rng() < 0.65) {
        this.pendingRainbow = true;
      }
    }

    const targetRain = this.currentWeather === 'rain' ? 1 : 0;
    const targetCloud =
      this.currentWeather === 'cloudy'
        ? 1.0
        : this.currentWeather === 'rain'
          ? 0.92
          : this.currentWeather === 'fog'
            ? 0.55
            : 0.2;
    const targetFog =
      this.currentWeather === 'fog' ? 1.0 : this.currentWeather === 'rain' ? 0.42 : 0.0;

    this.rainIntensity = THREE.MathUtils.damp(this.rainIntensity, targetRain, 1.4, dt);
    this.cloudCover = THREE.MathUtils.damp(this.cloudCover, targetCloud, 0.9, dt);
    this.fogBoost = THREE.MathUtils.damp(this.fogBoost, targetFog, 1.1, dt);

    // Update rain streaks (disabled visually in winter since SeasonSystem renders snowflakes!)
    const showRain = this.rainIntensity > 0.04 && clockSnap.season !== 'winter';
    this.rainInstanced.visible = showRain;
    if (showRain) {
      this.rainMat.opacity = 0.46 * this.rainIntensity;
      for (let i = 0; i < this.rainDrops.length; i++) {
        const d = this.rainDrops[i];
        d.y -= d.speed * dt;
        d.x -= 1.2 * dt;
        if (d.y < 0.1) {
          d.y = 13.5 + this.rng() * 2.5;
          d.x = (this.rng() - 0.5) * 42;
          d.z = (this.rng() - 0.5) * 38;
        }
        this.rainDummy.position.set(d.x, d.y, d.z);
        this.rainDummy.scale.set(1, 0.7 + this.rainIntensity * 0.5, 1);
        this.rainDummy.updateMatrix();
        this.rainInstanced.setMatrixAt(i, this.rainDummy.matrix);
      }
      this.rainInstanced.instanceMatrix.needsUpdate = true;

      // Spawn water surface ripples during rain
      this.rippleCooldown -= dt;
      if (this.rippleCooldown <= 0) {
        this.rippleCooldown = 0.09;
        for (const rp of this.ripples) {
          if (!rp.active) {
            rp.active = true;
            rp.age = 0;
            rp.maxAge = 0.75 + this.rng() * 0.35;
            rp.mesh.position.set(
              (this.rng() - 0.5) * 36,
              0.11,
              (this.rng() - 0.5) * 32,
            );
            rp.mesh.scale.setScalar(0.3);
            rp.mesh.visible = true;
            break;
          }
        }
      }
    }

    for (const rp of this.ripples) {
      if (!rp.active) continue;
      rp.age += dt;
      if (rp.age >= rp.maxAge) {
        rp.active = false;
        rp.mesh.visible = false;
        continue;
      }
      const t = rp.age / rp.maxAge;
      rp.mesh.scale.setScalar(0.4 + t * 2.6);
    }
  }

  public consumeRainbowTrigger(): boolean {
    if (!this.pendingRainbow) return false;
    this.pendingRainbow = false;
    return true;
  }

  public getWeather(): WeatherKind {
    return this.currentWeather;
  }

  public getRainIntensity(): number {
    return this.rainIntensity;
  }

  public getCloudCover(): number {
    return this.cloudCover;
  }

  public getFogBoost(): number {
    return this.fogBoost;
  }

  public serialize(): { weather: WeatherKind; nextChangeGameMinute: number } {
    return {
      weather: this.currentWeather,
      nextChangeGameMinute: this.nextChangeGameMinute,
    };
  }

  public hydrate(weather: WeatherKind, nextChangeGameMinute: number) {
    this.currentWeather = weather;
    this.nextChangeGameMinute = nextChangeGameMinute;
    this.rainIntensity = weather === 'rain' ? 1 : 0;
    this.cloudCover =
      weather === 'cloudy' ? 1 : weather === 'rain' ? 0.92 : weather === 'fog' ? 0.55 : 0.2;
    this.fogBoost = weather === 'fog' ? 1 : weather === 'rain' ? 0.42 : 0;
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
