import * as THREE from 'three';
import { createSeededRng } from '../noise';
import type { LowPolyPropPlacement } from '../lowPolyTerrain';
import type { SeasonKind } from './worldClock';

interface FallingParticle {
  x: number;
  y: number;
  z: number;
  vy: number;
  driftPhase: number;
  rotSpeed: number;
}

/**
 * Controls seasonal material tints and seasonal low-poly props/particles
 * WITHOUT regenerating terrain geometry:
 * - Spring: cherry blossom pink trees, falling petals
 * - Summer: deep lush green trees, sunflowers
 * - Autumn: warm orange/gold autumn leaves, falling leaves, pumpkins & acorns
 * - Winter: frost-tinted grass & snowy tree canopies, falling snowflakes, cozy snowman
 */
export class SeasonSystem {
  public readonly root = new THREE.Group();

  private currentSeason: SeasonKind = 'spring';
  private rng: () => number;

  // References to main island & prop materials for smooth zero-rebuild tinting
  private terrainMat: THREE.MeshStandardMaterial | null = null;
  private foliageMats: {
    light: THREE.MeshStandardMaterial;
    mid: THREE.MeshStandardMaterial;
    deep: THREE.MeshStandardMaterial;
  } | null = null;

  // Seasonal groups toggled by active season
  private summerGroup = new THREE.Group();
  private autumnGroup = new THREE.Group();
  private winterGroup = new THREE.Group();

  // Pooled falling seasonal particles (cherry petals, autumn leaves, snowflakes)
  private particleMesh: THREE.InstancedMesh;
  private particleMat: THREE.MeshStandardMaterial;
  private particles: FallingParticle[] = [];
  private particleDummy = new THREE.Object3D();
  private disposables: Array<{ dispose: () => void }> = [];

  // Target color states for smooth seasonal blending
  private targetTerrainTint = new THREE.Color('#FFFFFF');
  private targetFoliageLight = new THREE.Color('#B8DFA1');
  private targetFoliageMid = new THREE.Color('#86BE91');
  private targetFoliageDeep = new THREE.Color('#73A985');

  constructor(
    placements: LowPolyPropPlacement[],
    getHeightAt: (x: number, z: number) => number,
    seed = 202604,
  ) {
    this.rng = createSeededRng(seed + 2424);

    this.root.add(this.summerGroup, this.autumnGroup, this.winterGroup);
    this.buildSeasonalProps(placements, getHeightAt);

    // Pooled seasonal falling particle mesh (re-tinted per season!)
    const pGeo = new THREE.IcosahedronGeometry(0.065, 0);
    pGeo.scale(1.15, 0.35, 0.85);
    this.particleMat = new THREE.MeshStandardMaterial({
      color: '#FAD0DC',
      roughness: 0.9,
      metalness: 0,
    });
    this.disposables.push(pGeo, this.particleMat);

    const count = 75;
    this.particleMesh = new THREE.InstancedMesh(pGeo, this.particleMat, count);
    this.particleMesh.frustumCulled = false;
    this.root.add(this.particleMesh);

    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: (this.rng() - 0.5) * 32,
        y: 1.5 + this.rng() * 11,
        z: (this.rng() - 0.5) * 28,
        vy: 0.55 + this.rng() * 0.45,
        driftPhase: this.rng() * Math.PI * 2,
        rotSpeed: (this.rng() - 0.5) * 2.5,
      });
    }

    this.applySeasonImmediate('spring');
  }

  private track<T extends { dispose: () => void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  public bindSceneMaterials(sceneRoot: THREE.Object3D) {
    // Locate terrain material and foliage materials cleanly without touching their generators
    const mats = new Set<THREE.MeshStandardMaterial>();
    sceneRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = (obj as THREE.Mesh).material;
        if (m instanceof THREE.MeshStandardMaterial) {
          mats.add(m);
        }
      }
    });

    let light: THREE.MeshStandardMaterial | null = null;
    let mid: THREE.MeshStandardMaterial | null = null;
    let deep: THREE.MeshStandardMaterial | null = null;

    for (const m of mats) {
      if (m.vertexColors && !this.terrainMat && m.roughness > 0.9 && m.color.getHex() === 0xffffff) {
        this.terrainMat = m;
      } else {
        const hex = '#' + m.color.getHexString().toUpperCase();
        if (hex === '#B8DFA1') light = m;
        else if (hex === '#86BE91') mid = m;
        else if (hex === '#73A985') deep = m;
      }
    }

    if (light && mid && deep) {
      this.foliageMats = { light, mid, deep };
    }
  }

  private buildSeasonalProps(
    placements: LowPolyPropPlacement[],
    getHeightAt: (x: number, z: number) => number,
  ) {
    // 1. Summer Sunflowers
    const stemMat = this.track(new THREE.MeshStandardMaterial({ color: '#6DA668', roughness: 0.92 }));
    const petalMat = this.track(new THREE.MeshStandardMaterial({ color: '#F7D259', roughness: 0.88 }));
    const centerMat = this.track(new THREE.MeshStandardMaterial({ color: '#78563E', roughness: 0.92 }));
    const stemGeo = this.track(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 5));
    stemGeo.translate(0, 0.21, 0);
    const petalGeo = this.track(new THREE.IcosahedronGeometry(0.11, 0));
    petalGeo.scale(1.0, 0.28, 1.0);
    const centerGeo = this.track(new THREE.SphereGeometry(0.055, 7, 6));
    centerGeo.scale(1, 0.45, 1);

    const flowerSpots = placements.filter((p) => p.kind === 'flower').slice(0, 14);
    for (const f of flowerSpots) {
      const sg = new THREE.Group();
      sg.position.set(f.x + 0.14, getHeightAt(f.x + 0.14, f.z - 0.12), f.z - 0.12);
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.castShadow = true;
      const head = new THREE.Group();
      head.position.set(0, 0.43, 0);
      head.rotation.x = 0.55;
      const petals = new THREE.Mesh(petalGeo, petalMat);
      const center = new THREE.Mesh(centerGeo, centerMat);
      center.position.y = 0.02;
      head.add(petals, center);
      sg.add(stem, head);
      this.summerGroup.add(sg);
    }

    // 2. Autumn Pumpkins & Acorns
    const pumpkinMat = this.track(new THREE.MeshStandardMaterial({ color: '#EB8C49', roughness: 0.88 }));
    const acornCapMat = this.track(new THREE.MeshStandardMaterial({ color: '#8C6245', roughness: 0.92 }));
    const acornBodyMat = this.track(new THREE.MeshStandardMaterial({ color: '#CBA06E', roughness: 0.9 }));
    const pumpkinGeo = this.track(new THREE.SphereGeometry(0.14, 9, 7));
    pumpkinGeo.scale(1.15, 0.82, 1.15);
    const acornGeo = this.track(new THREE.SphereGeometry(0.052, 7, 6));
    acornGeo.scale(0.85, 1.15, 0.85);
    const acornCapGeo = this.track(new THREE.SphereGeometry(0.056, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5));

    for (let i = 0; i < 8; i++) {
      const px = (this.rng() - 0.5) * 14;
      const pz = (this.rng() - 0.5) * 12;
      const py = getHeightAt(px, pz);
      if (py < 0.9) continue;
      const pk = new THREE.Group();
      pk.position.set(px, py + 0.09, pz);
      const body = new THREE.Mesh(pumpkinGeo, pumpkinMat);
      body.castShadow = true;
      const stalk = new THREE.Mesh(stemGeo, acornCapMat);
      stalk.scale.set(0.6, 0.2, 0.6);
      stalk.position.y = 0.09;
      pk.add(body, stalk);
      this.autumnGroup.add(pk);
    }

    const trees = placements.filter((p) => p.kind === 'broadleaf_tree').slice(0, 10);
    for (const t of trees) {
      const ax = t.x + (this.rng() - 0.5) * 1.1;
      const az = t.z + (this.rng() - 0.5) * 1.1;
      const ay = getHeightAt(ax, az);
      if (ay < 0.7) continue;
      const ac = new THREE.Group();
      ac.position.set(ax, ay + 0.05, az);
      ac.rotation.z = 0.45;
      const b = new THREE.Mesh(acornGeo, acornBodyMat);
      const c = new THREE.Mesh(acornCapGeo, acornCapMat);
      c.position.y = 0.02;
      ac.add(b, c);
      this.autumnGroup.add(ac);
    }

    // 3. Winter Snowman & Tent Snow-Cap
    const snowMat = this.track(new THREE.MeshStandardMaterial({ color: '#F7FAFC', roughness: 0.94 }));
    const carrotMat = this.track(new THREE.MeshStandardMaterial({ color: '#EB8F58', roughness: 0.88 }));
    const scarfMat = this.track(new THREE.MeshStandardMaterial({ color: '#D87566', roughness: 0.92 }));
    const coalMat = this.track(new THREE.MeshStandardMaterial({ color: '#41362F', roughness: 0.85 }));

    const snowman = new THREE.Group();
    const smX = 0.25;
    const smZ = 2.65;
    snowman.position.set(smX, getHeightAt(smX, smZ), smZ);
    snowman.rotation.y = 0.4;

    const bot = new THREE.Mesh(this.track(new THREE.IcosahedronGeometry(0.24, 1)), snowMat);
    bot.position.y = 0.2;
    bot.castShadow = true;
    const mid = new THREE.Mesh(this.track(new THREE.IcosahedronGeometry(0.17, 1)), snowMat);
    mid.position.y = 0.48;
    mid.castShadow = true;
    const smScarf = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.13, 0.032, 6, 12)), scarfMat);
    smScarf.rotation.x = Math.PI / 2;
    smScarf.position.y = 0.58;
    const nose = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.025, 0.11, 5)), carrotMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.48, 0.18);
    const eyeL = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.02, 6, 5)), coalMat);
    eyeL.position.set(0.06, 0.52, 0.15);
    const eyeR = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.02, 6, 5)), coalMat);
    eyeR.position.set(-0.06, 0.52, 0.15);
    snowman.add(bot, mid, smScarf, nose, eyeL, eyeR);
    this.winterGroup.add(snowman);

    // Tent snow roof accent
    const tent = placements.find((p) => p.kind === 'tent');
    if (tent) {
      const snowCap = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.16, 0.52, 0.36, 6)),
        snowMat,
      );
      snowCap.scale.set(1.1, 0.45, 2.2);
      snowCap.position.set(tent.x, tent.y + 1.06, tent.z);
      snowCap.rotation.y = tent.rotationY;
      this.winterGroup.add(snowCap);
    }
  }

  private applySeasonImmediate(season: SeasonKind) {
    this.currentSeason = season;
    this.summerGroup.visible = season === 'summer';
    this.autumnGroup.visible = season === 'autumn';
    this.winterGroup.visible = season === 'winter';

    switch (season) {
      case 'spring':
        this.targetTerrainTint.set('#FFFFFF');
        this.targetFoliageLight.set('#F5C8D6'); // Soft cherry blossom canopy
        this.targetFoliageMid.set('#9FD096');
        this.targetFoliageDeep.set('#75AD87');
        this.particleMat.color.set('#F9D3DF');
        break;
      case 'summer':
        this.targetTerrainTint.set('#F6FCEB');
        this.targetFoliageLight.set('#88CC7A');
        this.targetFoliageMid.set('#5FA86B');
        this.targetFoliageDeep.set('#478A5D');
        this.particleMat.color.set('#FFF8D8');
        break;
      case 'autumn':
        this.targetTerrainTint.set('#EFE2C6');
        this.targetFoliageLight.set('#F0C86E');
        this.targetFoliageMid.set('#E29258');
        this.targetFoliageDeep.set('#BA6E4A');
        this.particleMat.color.set('#E88F54');
        break;
      case 'winter':
        this.targetTerrainTint.set('#E6EFF5');
        this.targetFoliageLight.set('#F4F8FB'); // Snow-dusted crowns
        this.targetFoliageMid.set('#CBE1DF');
        this.targetFoliageDeep.set('#7A9E9D');
        this.particleMat.color.set('#FFFFFF');
        break;
    }
  }

  public update(dt: number, elapsed: number, season: SeasonKind, petalWindActive: boolean) {
    if (season !== this.currentSeason) {
      this.applySeasonImmediate(season);
    }

    const lerpRate = Math.min(1, dt * 1.6);
    if (this.terrainMat) {
      this.terrainMat.color.lerp(this.targetTerrainTint, lerpRate);
    }
    if (this.foliageMats) {
      this.foliageMats.light.color.lerp(this.targetFoliageLight, lerpRate);
      this.foliageMats.mid.color.lerp(this.targetFoliageMid, lerpRate);
      this.foliageMats.deep.color.lerp(this.targetFoliageDeep, lerpRate);
    }

    // Falling particles: spring petals, autumn leaves, winter snow (summer only if petalWind event)
    const showParticles = season !== 'summer' || petalWindActive;
    this.particleMesh.visible = showParticles;
    if (showParticles) {
      const windX = petalWindActive ? 2.4 : 0.42;
      const activeCount = petalWindActive ? this.particles.length : 45;
      this.particleMesh.count = activeCount;
      if (petalWindActive) {
        this.particleMat.color.set('#FAD4E0');
      }

      for (let i = 0; i < activeCount; i++) {
        const p = this.particles[i];
        p.y -= p.vy * dt;
        p.x += (windX + Math.sin(elapsed * 1.4 + p.driftPhase) * 0.45) * dt;
        p.z += Math.cos(elapsed * 1.1 + p.driftPhase) * 0.35 * dt;

        if (p.y < 0.25 || p.x > 18) {
          p.y = 10.5 + this.rng() * 3.0;
          p.x = -16 + this.rng() * 32;
          p.z = -14 + this.rng() * 28;
        }

        this.particleDummy.position.set(p.x, p.y, p.z);
        this.particleDummy.rotation.set(
          elapsed * p.rotSpeed,
          elapsed * p.rotSpeed * 0.7,
          Math.sin(elapsed + p.driftPhase) * 0.5,
        );
        const s = season === 'winter' && !petalWindActive ? 0.75 : 1.05;
        this.particleDummy.scale.setScalar(s);
        this.particleDummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.particleDummy.matrix);
      }
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public getSeason(): SeasonKind {
    return this.currentSeason;
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
