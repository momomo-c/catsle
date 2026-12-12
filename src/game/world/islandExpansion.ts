import * as THREE from 'three';
import { createSeededRng, fbm2D } from '../noise';
import { ISLAND_PALETTE } from '../palette';
import type { LowPolyIslandData } from '../lowPolyTerrain';
import type { SeasonKind } from './worldClock';

export type IslandId = 'main' | 'fish' | 'flower' | 'wheat' | 'star';
export type ProjectId =
  | 'plaza'
  | 'bridge_fish'
  | 'bridge_flower'
  | 'bridge_wheat'
  | 'bridge_star';

export interface IslandLandmarkSpot {
  island: IslandId;
  kind:
    | 'plaza'
    | 'pier'
    | 'fishing_hut'
    | 'blossom_tree'
    | 'hammock'
    | 'windmill'
    | 'greenhouse'
    | 'lighthouse'
    | 'telescope'
    | 'shelter';
  x: number;
  z: number;
  facingYaw: number;
}

export interface ConstructionProject {
  id: ProjectId;
  targetIsland: IslandId;
  woodCost: number;
  stoneCost: number;
  woodDelivered: number;
  stoneDelivered: number;
  workX: number;
  workZ: number;
  facingYaw: number;
  completed: boolean;
}

interface BridgeDef {
  projectId: ProjectId;
  islandId: IslandId;
  mainEnd: THREE.Vector2;
  islandEnd: THREE.Vector2;
  group: THREE.Group;
  planks: THREE.Mesh[];
  posts: THREE.Mesh[];
  ropes: THREE.Mesh[];
  builtRatio: number;
}

interface OuterIslandDef {
  id: IslandId;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  maxH: number;
  unlocked: boolean;
  revealProgress: number;
  root: THREE.Group;
  terrainMesh: THREE.Mesh;
  terrainMat: THREE.MeshStandardMaterial;
  foliageMeshes: THREE.Mesh[];
  snowCaps: THREE.Mesh[];
  landmarks: IslandLandmarkSpot[];
  walkableSpots: Array<{ x: number; z: number }>;
  shelterSpots: Array<{ x: number; z: number; yaw: number }>;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  age: number;
  phase: number;
}

/**
 * Manages progressive village expansion without altering the core main island generator:
 * 1. Village Plaza construction near the main campsite path
 * 2. Sequential unlocking of 4 outer themed islands (Fish, Flower Nap, Wheatfield, Starlight)
 * 3. Cat-built wooden bridges between Main Island and each outer island
 * 4. Animated landmarks (windmill blades, waterwheel, rocking boat, lighthouse beacon, chimney smoke)
 */
export class IslandExpansionManager {
  public readonly root = new THREE.Group();
  public readonly plazaCenter = new THREE.Vector2(-1.35, -0.35);

  private baseIsland: LowPolyIslandData;
  private rng: () => number;
  private seed: number;

  private outerIslands: OuterIslandDef[] = [];
  private bridges: BridgeDef[] = [];
  private projects: ConstructionProject[] = [];

  // Plaza visuals & evening glow materials
  private plazaGroup = new THREE.Group();
  private plazaStages: THREE.Object3D[] = [];
  private plazaPegs = new THREE.Group();
  private warmGlowMats: THREE.MeshStandardMaterial[] = [];
  private warmPointLights: THREE.PointLight[] = [];
  private lighthouseBeamPivot: THREE.Group | null = null;
  private lighthouseBeamMat: THREE.MeshBasicMaterial | null = null;
  private windmillBlades: THREE.Group | null = null;
  private waterwheelGroup: THREE.Group | null = null;
  private rowboatGroup: THREE.Group | null = null;
  private hammockGroup: THREE.Group | null = null;
  private smokePuffs: SmokePuff[] = [];

  private shoreUpdateRequested = false;
  private disposables: Array<{ dispose: () => void }> = [];

  // Seasonal color helpers for outer island foliage & terrain
  private currentSeason: SeasonKind = 'spring';
  private outerTerrainTint = new THREE.Color('#FFFFFF');
  private milestoneListener: ((projectId: ProjectId) => void) | null = null;

  constructor(baseIsland: LowPolyIslandData, seed = 202604) {
    this.baseIsland = baseIsland;
    this.seed = seed;
    this.rng = createSeededRng(seed + 5050);

    this.buildVillagePlaza();
    this.buildOuterIslandsAndBridges();
    this.initProjectQueue();
  }

  private track<T extends { dispose: () => void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  // =========================================================================
  // 1. VILLAGE PLAZA (-1.35, -0.35)
  // =========================================================================
  private buildVillagePlaza() {
    const px = this.plazaCenter.x;
    const pz = this.plazaCenter.y;
    const py = this.baseIsland.getHeightAt(px, pz);
    this.plazaGroup.position.set(px, py, pz);
    this.root.add(this.plazaGroup);

    const woodMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#B68B68', roughness: 0.94, metalness: 0 }),
    );
    const stoneMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#D5CFC0',
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
      }),
    );
    const stoneAltMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#C3BDB0',
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
      }),
    );
    const lampGlowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#FFE9B8',
        emissive: new THREE.Color('#FFB968'),
        emissiveIntensity: 0.1,
        roughness: 0.5,
      }),
    );
    this.warmGlowMats.push(lampGlowMat);

    // Guide pegs shown while plaza is under construction
    const pegGeo = this.track(new THREE.CylinderGeometry(0.025, 0.02, 0.24, 6));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const peg = new THREE.Mesh(pegGeo, woodMat);
      peg.position.set(Math.cos(a) * 0.95, 0.08, Math.sin(a) * 0.95);
      peg.castShadow = true;
      this.plazaPegs.add(peg);
    }
    this.plazaGroup.add(this.plazaPegs);

    // Stage 1: Circular pastel stone flagstones
    const stoneStage = new THREE.Group();
    const slabGeo = this.track(new THREE.CylinderGeometry(0.24, 0.26, 0.05, 7));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i === 0 ? 0 : 0.58;
      const slab = new THREE.Mesh(slabGeo, i % 2 === 0 ? stoneMat : stoneAltMat);
      slab.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
      slab.rotation.y = a;
      slab.scale.set(i === 0 ? 1.45 : 1.0, 1, i === 0 ? 1.45 : 0.88);
      slab.receiveShadow = true;
      stoneStage.add(slab);
    }
    stoneStage.visible = false;
    this.plazaGroup.add(stoneStage);
    this.plazaStages.push(stoneStage);

    // Stage 2: Wooden bench + planter
    const benchStage = new THREE.Group();
    const seatGeo = this.track(new THREE.CapsuleGeometry(0.055, 0.62, 4, 7));
    seatGeo.rotateZ(Math.PI / 2);
    const legGeo = this.track(new THREE.CylinderGeometry(0.035, 0.04, 0.2, 6));
    const bench = new THREE.Group();
    bench.position.set(-0.62, 0, -0.45);
    bench.rotation.y = 0.65;
    const seat = new THREE.Mesh(seatGeo, woodMat);
    seat.position.y = 0.19;
    seat.castShadow = true;
    const bLegL = new THREE.Mesh(legGeo, woodMat);
    bLegL.position.set(-0.24, 0.09, 0);
    const bLegR = new THREE.Mesh(legGeo, woodMat);
    bLegR.position.set(0.24, 0.09, 0);
    bench.add(seat, bLegL, bLegR);
    benchStage.add(bench);
    benchStage.visible = false;
    this.plazaGroup.add(benchStage);
    this.plazaStages.push(benchStage);

    // Stage 3: Cozy plaza lantern post (lights up at evening/night!)
    const lampStage = new THREE.Group();
    lampStage.position.set(0.68, 0, -0.52);
    const postGeo = this.track(new THREE.CylinderGeometry(0.038, 0.05, 1.05, 7));
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.y = 0.52;
    post.castShadow = true;
    const armGeo = this.track(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 6));
    armGeo.rotateZ(Math.PI / 2);
    const arm = new THREE.Mesh(armGeo, woodMat);
    arm.position.set(-0.12, 1.0, 0);
    const lantern = new THREE.Mesh(
      this.track(new THREE.IcosahedronGeometry(0.11, 1)),
      lampGlowMat,
    );
    lantern.position.set(-0.24, 0.9, 0);
    const lampLight = new THREE.PointLight('#FFC078', 0, 5.2, 2.0);
    lampLight.position.set(-0.24, 0.9, 0);
    this.warmPointLights.push(lampLight);
    lampStage.add(post, arm, lantern, lampLight);
    lampStage.visible = false;
    this.plazaGroup.add(lampStage);
    this.plazaStages.push(lampStage);
  }

  // =========================================================================
  // 2. FOUR OUTER ISLANDS & CONNECTING WOODEN BRIDGES
  // =========================================================================
  private evalOuterIslandHeight(
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    maxH: number,
    wx: number,
    wz: number,
    hillOffset?: { ox: number; oz: number; r: number; h: number },
  ): number {
    const dx = (wx - cx) / rx;
    const dz = (wz - cz) / rz;
    const d = Math.hypot(dx, dz);
    const coastNoise =
      (fbm2D(wx * 0.16 + cx, wz * 0.16 - cz, this.seed + 19, 3) - 0.5) * 0.28;
    const raw = 1.0 - d + coastNoise;
    if (raw <= 0.05) {
      const seaSlope = Math.max(0, Math.min(1, (raw + 0.3) / 0.35));
      return -1.4 + seaSlope * 1.25;
    }
    const t = Math.max(0, Math.min(1, (raw - 0.05) / 0.52));
    const smoothT = t * t * (3 - 2 * t);
    let h = -0.14 + smoothT * maxH;
    if (hillOffset) {
      const hd = Math.hypot(wx - (cx + hillOffset.ox), wz - (cz + hillOffset.oz));
      if (hd < hillOffset.r) {
        const ht = 1 - hd / hillOffset.r;
        h += ht * ht * (3 - 2 * ht) * hillOffset.h;
      }
    }
    return h;
  }

  private buildOuterIslandMesh(
    id: IslandId,
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    maxH: number,
    hillOffset?: { ox: number; oz: number; r: number; h: number },
  ): { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; evalH: (x: number, z: number) => number } {
    const spanX = rx * 2.55;
    const spanZ = rz * 2.55;
    const cols = 28;
    const rows = 28;
    const dx = spanX / (cols - 1);
    const dz = spanZ / (rows - 1);

    const positions = new Float32Array(cols * rows * 3);
    const colors = new Float32Array(cols * rows * 3);
    const indices: number[] = [];

    const cSand = new THREE.Color(ISLAND_PALETTE.sand);
    const cGrass = new THREE.Color(
      id === 'wheat' ? '#B9D68A' : id === 'flower' ? '#A4D692' : ISLAND_PALETTE.grassBase,
    );
    const cGrassLight = new THREE.Color(ISLAND_PALETTE.grassLight);
    const cRock = new THREE.Color(ISLAND_PALETTE.rock);
    const cSeabed = new THREE.Color('#B5DED4');
    const tmp = new THREE.Color();

    const evalH = (wx: number, wz: number) =>
      this.evalOuterIslandHeight(cx, cz, rx, rz, maxH, wx, wz, hillOffset);

    for (let r = 0; r < rows; r++) {
      const stagger = (r % 2) * (dx * 0.45);
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const wx = cx - spanX * 0.5 + c * dx + stagger;
        const wz = cz - spanZ * 0.5 + r * dz;
        const h = evalH(wx, wz);
        positions[idx * 3] = wx;
        positions[idx * 3 + 1] = h;
        positions[idx * 3 + 2] = wz;

        if (h < -0.05) {
          tmp.copy(cSeabed).lerp(cSand, Math.max(0, (h + 1.2) / 1.2) * 0.65);
        } else if (h < 0.52) {
          tmp.copy(cSand);
        } else if (h < 0.78) {
          tmp.copy(cSand).lerp(cGrass, (h - 0.52) / 0.26);
        } else if (id === 'star' && h > 1.45) {
          tmp.copy(cGrass).lerp(cGrassLight, 0.5);
        } else {
          tmp.copy(cGrass).lerp(cGrassLight, Math.min(0.45, Math.max(0, (h - 0.8) * 0.35)));
        }
        if (h > 0.25 && h < 0.48 && fbm2D(wx * 0.6, wz * 0.6, this.seed + 7, 2) > 0.7) {
          tmp.lerp(cRock, 0.45);
        }
        colors[idx * 3] = tmp.r;
        colors[idx * 3 + 1] = tmp.g;
        colors[idx * 3 + 2] = tmp.b;
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      const even = r % 2 === 0;
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        if (even) {
          indices.push(a, d, b, b, d, e);
        } else {
          indices.push(a, d, e, a, e, b);
        }
      }
    }

    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.0,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return { mesh, mat, evalH };
  }

  private buildBridge(
    projectId: ProjectId,
    islandId: IslandId,
    mainEnd: THREE.Vector2,
    islandEnd: THREE.Vector2,
  ): BridgeDef {
    const group = new THREE.Group();
    this.root.add(group);

    const woodMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#BD926D', roughness: 0.93, metalness: 0 }),
    );
    const postMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#9E7554', roughness: 0.94, metalness: 0 }),
    );
    const ropeMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#E2D0AF', roughness: 0.96, metalness: 0 }),
    );

    const dx = islandEnd.x - mainEnd.x;
    const dz = islandEnd.y - mainEnd.y;
    const dist = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const plankCount = Math.max(7, Math.round(dist / 0.36));

    const plankGeo = this.track(new THREE.CapsuleGeometry(0.055, 0.78, 4, 6));
    plankGeo.rotateZ(Math.PI / 2);
    const postGeo = this.track(new THREE.CylinderGeometry(0.045, 0.055, 0.72, 6));

    const planks: THREE.Mesh[] = [];
    const posts: THREE.Mesh[] = [];
    const ropes: THREE.Mesh[] = [];

    const y0 = Math.max(0.45, this.baseIsland.getHeightAt(mainEnd.x, mainEnd.y));
    const y1 = Math.max(0.45, this.getOuterHeightOnly(islandEnd.x, islandEnd.y));

    for (let i = 0; i < plankCount; i++) {
      const t = i / (plankCount - 1);
      const px = THREE.MathUtils.lerp(mainEnd.x, islandEnd.x, t);
      const pz = THREE.MathUtils.lerp(mainEnd.y, islandEnd.y, t);
      const arch = Math.sin(t * Math.PI) * 0.28;
      const py = THREE.MathUtils.lerp(y0, y1, t) + arch + 0.06;

      const plank = new THREE.Mesh(plankGeo, woodMat);
      plank.position.set(px, py, pz);
      plank.rotation.y = yaw;
      plank.castShadow = true;
      plank.receiveShadow = true;
      plank.visible = false;
      group.add(plank);
      planks.push(plank);

      if (i % 3 === 0 || i === plankCount - 1) {
        for (const side of [-1, 1]) {
          const rx = Math.cos(yaw) * side * 0.46;
          const rz = -Math.sin(yaw) * side * 0.46;
          const post = new THREE.Mesh(postGeo, postMat);
          post.position.set(px + rx, py + 0.02, pz + rz);
          post.castShadow = true;
          post.visible = false;
          group.add(post);
          posts.push(post);
        }
      }
    }

    // Side rope handrails
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const rx = Math.cos(yaw) * side * 0.46;
        const rz = -Math.sin(yaw) * side * 0.46;
        const px = THREE.MathUtils.lerp(mainEnd.x, islandEnd.x, t) + rx;
        const pz = THREE.MathUtils.lerp(mainEnd.y, islandEnd.y, t) + rz;
        const py = THREE.MathUtils.lerp(y0, y1, t) + Math.sin(t * Math.PI) * 0.28 + 0.34;
        pts.push(new THREE.Vector3(px, py, pz));
      }
      const ropeGeo = this.track(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.016, 5, false),
      );
      const rope = new THREE.Mesh(ropeGeo, ropeMat);
      rope.visible = false;
      group.add(rope);
      ropes.push(rope);
    }

    return {
      projectId,
      islandId,
      mainEnd,
      islandEnd,
      group,
      planks,
      posts,
      ropes,
      builtRatio: 0,
    };
  }

  private buildOuterIslandsAndBridges() {
    const woodMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#B68B68', roughness: 0.94, metalness: 0 }),
    );
    const creamMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#FFF6E8', roughness: 0.92, metalness: 0 }),
    );
    const coralMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#EE9E8C', roughness: 0.9, metalness: 0 }),
    );
    const glassMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#CBEFE8',
        roughness: 0.28,
        metalness: 0.05,
        transparent: true,
        opacity: 0.62,
      }),
    );
    const wheatMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#EDD07E', roughness: 0.92, metalness: 0 }),
    );
    const blossomMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#F6C7D4', roughness: 0.92, metalness: 0 }),
    );
    const snowMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#F7FAFC', roughness: 0.94, metalness: 0 }),
    );
    const windowGlowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#FFF0C2',
        emissive: new THREE.Color('#FFBA6A'),
        emissiveIntensity: 0.08,
        roughness: 0.45,
      }),
    );
    this.warmGlowMats.push(windowGlowMat);

    const smokeGeo = this.track(new THREE.IcosahedronGeometry(0.09, 1));
    const smokeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#FFF9F0',
        roughness: 0.98,
        transparent: true,
        opacity: 0.55,
      }),
    );
    const addChimneySmoke = (parent: THREE.Object3D, ox: number, oy: number, oz: number) => {
      for (let i = 0; i < 4; i++) {
        const sm = new THREE.Mesh(smokeGeo, smokeMat);
        sm.position.set(ox, oy + i * 0.25, oz);
        parent.add(sm);
        this.smokePuffs.push({
          mesh: sm,
          origin: new THREE.Vector3(ox, oy, oz),
          age: i * 0.7,
          phase: i * 1.3,
        });
      }
    };

    // ---------------------------------------------------------------------
    // ISLAND 1: 물고기 섬 (Fish Island - East)
    // ---------------------------------------------------------------------
    {
      const cx = 16.8;
      const cz = 2.2;
      const rx = 4.3;
      const rz = 3.7;
      const { mesh, mat, evalH } = this.buildOuterIslandMesh('fish', cx, cz, rx, rz, 1.35);
      const root = new THREE.Group();
      root.add(mesh);
      root.visible = false;
      this.root.add(root);

      const snowCaps: THREE.Mesh[] = [];
      // Fishing Hut (16.4, 1.3) with chimney smoke & glowing window
      const hutY = evalH(16.4, 1.3);
      const hut = new THREE.Group();
      hut.position.set(16.4, hutY, 1.3);
      hut.rotation.y = 0.28;
      const hutBody = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.75, 0.8, 0.72, 4)),
        creamMat,
      );
      hutBody.rotation.y = Math.PI / 4;
      hutBody.position.y = 0.36;
      hutBody.castShadow = true;
      hutBody.receiveShadow = true;
      const hutRoof = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.95, 0.55, 4)),
        coralMat,
      );
      hutRoof.rotation.y = Math.PI / 4;
      hutRoof.position.y = 0.98;
      hutRoof.castShadow = true;
      const hutSnow = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.96, 0.3, 4)),
        snowMat,
      );
      hutSnow.rotation.y = Math.PI / 4;
      hutSnow.position.y = 1.12;
      hutSnow.visible = false;
      snowCaps.push(hutSnow);
      const hutWin = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(0.11, 8, 6)),
        windowGlowMat,
      );
      hutWin.scale.set(1.1, 1.1, 0.3);
      hutWin.position.set(0, 0.42, 0.56);
      const chimney = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.08, 0.09, 0.4, 6)),
        woodMat,
      );
      chimney.position.set(0.32, 1.05, -0.15);
      addChimneySmoke(hut, 0.32, 1.32, -0.15);
      hut.add(hutBody, hutRoof, hutSnow, hutWin, chimney);
      root.add(hut);

      // Large Wooden Pier jutting over calm SE water
      const pier = new THREE.Group();
      pier.position.set(18.0, 0.46, 4.2);
      pier.rotation.y = 0.42;
      const pierDeck = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(1.15, 0.08, 2.35)),
        woodMat,
      );
      pierDeck.castShadow = true;
      pierDeck.receiveShadow = true;
      pier.add(pierDeck);
      const pilingGeo = this.track(new THREE.CylinderGeometry(0.055, 0.06, 0.85, 6));
      for (const px of [-0.48, 0.48]) {
        for (const pz of [-0.8, 0.1, 1.0]) {
          const pil = new THREE.Mesh(pilingGeo, woodMat);
          pil.position.set(px, -0.22, pz);
          pier.add(pil);
        }
      }
      root.add(pier);

      // Rocking wooden rowboat moored beside pier
      const boat = new THREE.Group();
      boat.position.set(19.5, 0.11, 4.5);
      boat.rotation.y = -0.35;
      const hullGeo = this.track(new THREE.SphereGeometry(0.45, 10, 7, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55));
      hullGeo.scale(0.85, 0.55, 1.85);
      const hull = new THREE.Mesh(hullGeo, woodMat);
      hull.position.y = 0.12;
      hull.castShadow = true;
      const benchSeat = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.55, 0.04, 0.18)),
        creamMat,
      );
      benchSeat.position.y = 0.1;
      boat.add(hull, benchSeat);
      root.add(boat);
      this.rowboatGroup = boat;

      // Fish Drying Rack (18.2, 1.8)
      const rackY = evalH(18.2, 1.8);
      const rack = new THREE.Group();
      rack.position.set(18.2, rackY, 1.8);
      rack.rotation.y = -0.35;
      const poleGeo = this.track(new THREE.CylinderGeometry(0.03, 0.035, 0.72, 6));
      const rL = new THREE.Mesh(poleGeo, woodMat);
      rL.position.set(-0.42, 0.35, 0);
      const rR = new THREE.Mesh(poleGeo, woodMat);
      rR.position.set(0.42, 0.35, 0);
      const bar = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.025, 0.025, 0.96, 6)),
        woodMat,
      );
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 0.66;
      const fishDryMat = this.track(
        new THREE.MeshStandardMaterial({ color: '#9CC7DB', roughness: 0.85 }),
      );
      const dryFishGeo = this.track(new THREE.SphereGeometry(0.055, 7, 5));
      dryFishGeo.scale(0.5, 1.5, 0.7);
      for (let i = 0; i < 4; i++) {
        const df = new THREE.Mesh(dryFishGeo, fishDryMat);
        df.position.set(-0.27 + i * 0.18, 0.5, 0);
        rack.add(df);
      }
      rack.add(rL, rR, bar);
      root.add(rack);

      this.outerIslands.push({
        id: 'fish',
        cx,
        cz,
        rx,
        rz,
        maxH: 1.35,
        unlocked: false,
        revealProgress: 0,
        root,
        terrainMesh: mesh,
        terrainMat: mat,
        foliageMeshes: [],
        snowCaps,
        landmarks: [
          { island: 'fish', kind: 'pier', x: 18.0, z: 3.6, facingYaw: 0.42 },
          { island: 'fish', kind: 'fishing_hut', x: 16.4, z: 2.35, facingYaw: Math.PI },
        ],
        walkableSpots: [
          { x: 15.2, z: 2.2 },
          { x: 16.4, z: 2.6 },
          { x: 17.5, z: 2.9 },
          { x: 18.0, z: 3.8 },
        ],
        shelterSpots: [{ x: 16.4, z: 2.15, yaw: 0.28 }],
      });
    }

    // ---------------------------------------------------------------------
    // ISLAND 2: 꽃잠 섬 (Flower Nap Island - South-Southwest)
    // ---------------------------------------------------------------------
    {
      const cx = -6.8;
      const cz = 14.2;
      const rx = 4.1;
      const rz = 3.6;
      const { mesh, mat, evalH } = this.buildOuterIslandMesh('flower', cx, cz, rx, rz, 1.45);
      const root = new THREE.Group();
      root.add(mesh);
      root.visible = false;
      this.root.add(root);

      const foliageMeshes: THREE.Mesh[] = [];
      const snowCaps: THREE.Mesh[] = [];

      // Giant Blossom Tree (-7.0, 14.3)
      const treeY = evalH(-7.0, 14.3);
      const tree = new THREE.Group();
      tree.position.set(-7.0, treeY, 14.3);
      const trunk = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.14, 0.24, 1.55, 8)),
        woodMat,
      );
      trunk.position.y = 0.75;
      trunk.castShadow = true;
      tree.add(trunk);
      const crownOffsets: Array<[number, number, number, number]> = [
        [0, 1.65, 0, 1.05],
        [0.65, 1.42, 0.35, 0.78],
        [-0.68, 1.48, -0.25, 0.82],
        [0.12, 1.98, -0.28, 0.76],
      ];
      for (const [ox, oy, oz, r] of crownOffsets) {
        const puff = new THREE.Mesh(
          this.track(new THREE.IcosahedronGeometry(r, 1)),
          blossomMat,
        );
        puff.scale.set(1.1, 0.78, 1.05);
        puff.position.set(ox, oy, oz);
        puff.castShadow = true;
        tree.add(puff);
        foliageMeshes.push(puff);
      }
      root.add(tree);

      // Swaying Hammock between wooden posts (-5.1, 14.6)
      const hamY = evalH(-5.1, 14.6);
      const hammockSpot = new THREE.Group();
      hammockSpot.position.set(-5.1, hamY, 14.6);
      hammockSpot.rotation.y = 0.45;
      const hPostGeo = this.track(new THREE.CylinderGeometry(0.045, 0.055, 0.85, 6));
      const hpL = new THREE.Mesh(hPostGeo, woodMat);
      hpL.position.set(-0.62, 0.42, 0);
      const hpR = new THREE.Mesh(hPostGeo, woodMat);
      hpR.position.set(0.62, 0.42, 0);
      const hammockCloth = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.24, 0.24, 1.08, 8, 1, true, 0, Math.PI)),
        coralMat,
      );
      hammockCloth.rotation.z = Math.PI / 2;
      hammockCloth.rotation.x = Math.PI / 2;
      hammockCloth.position.y = 0.45;
      hammockCloth.scale.set(0.7, 1, 1);
      this.hammockGroup = new THREE.Group();
      this.hammockGroup.add(hammockCloth);
      hammockSpot.add(hpL, hpR, this.hammockGroup);
      root.add(hammockSpot);

      // Cozy round cat nap cushion under the blossom tree (-7.8, 13.4)
      const cushY = evalH(-7.8, 13.4);
      const cushion = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.38, 0.42, 0.1, 10)),
        creamMat,
      );
      cushion.position.set(-7.8, cushY + 0.04, 13.4);
      cushion.receiveShadow = true;
      root.add(cushion);

      // Wildflowers around the island
      const wfGeo = this.track(new THREE.IcosahedronGeometry(0.09, 0));
      wfGeo.scale(1.2, 0.45, 1.2);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = 1.4 + (i % 3) * 0.55;
        const fx = cx + Math.cos(a) * r;
        const fz = cz + Math.sin(a) * r;
        const fl = new THREE.Mesh(wfGeo, i % 2 === 0 ? blossomMat : wheatMat);
        fl.position.set(fx, evalH(fx, fz) + 0.08, fz);
        root.add(fl);
      }

      this.outerIslands.push({
        id: 'flower',
        cx,
        cz,
        rx,
        rz,
        maxH: 1.45,
        unlocked: false,
        revealProgress: 0,
        root,
        terrainMesh: mesh,
        terrainMat: mat,
        foliageMeshes,
        snowCaps,
        landmarks: [
          { island: 'flower', kind: 'blossom_tree', x: -7.8, z: 13.4, facingYaw: 0.6 },
          { island: 'flower', kind: 'hammock', x: -5.3, z: 13.8, facingYaw: 0.2 },
        ],
        walkableSpots: [
          { x: -6.3, z: 12.6 },
          { x: -7.8, z: 13.4 },
          { x: -5.6, z: 14.0 },
          { x: -7.2, z: 15.3 },
        ],
        shelterSpots: [{ x: -7.5, z: 13.6, yaw: 0.5 }],
      });
    }

    // ---------------------------------------------------------------------
    // ISLAND 3: 밀밭 섬 (Wheatfield Island - North-Northeast)
    // ---------------------------------------------------------------------
    {
      const cx = 9.2;
      const cz = -13.2;
      const rx = 4.4;
      const rz = 3.8;
      const { mesh, mat, evalH } = this.buildOuterIslandMesh('wheat', cx, cz, rx, rz, 1.42);
      const root = new THREE.Group();
      root.add(mesh);
      root.visible = false;
      this.root.add(root);

      const snowCaps: THREE.Mesh[] = [];

      // Rotating Windmill (10.5, -12.6)
      const wmY = evalH(10.5, -12.6);
      const windmill = new THREE.Group();
      windmill.position.set(10.5, wmY, -12.6);
      windmill.rotation.y = -0.45;
      const tower = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.46, 0.66, 1.65, 8)),
        creamMat,
      );
      tower.position.y = 0.82;
      tower.castShadow = true;
      tower.receiveShadow = true;
      const wmRoof = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.58, 0.55, 8)),
        coralMat,
      );
      wmRoof.position.y = 1.9;
      wmRoof.castShadow = true;
      const wmSnow = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.59, 0.28, 8)),
        snowMat,
      );
      wmSnow.position.y = 2.04;
      wmSnow.visible = false;
      snowCaps.push(wmSnow);

      const wmWin = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(0.1, 8, 6)),
        windowGlowMat,
      );
      wmWin.scale.set(1, 1.2, 0.3);
      wmWin.position.set(0, 0.65, 0.56);

      const bladesPivot = new THREE.Group();
      bladesPivot.position.set(0, 1.45, 0.54);
      const sailGeo = this.track(new THREE.BoxGeometry(0.22, 0.82, 0.03));
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI) / 2;
        const sail = new THREE.Mesh(sailGeo, creamMat);
        sail.position.y = 0.48;
        sail.castShadow = true;
        arm.add(sail);
        bladesPivot.add(arm);
      }
      this.windmillBlades = bladesPivot;
      windmill.add(tower, wmRoof, wmSnow, wmWin, bladesPivot);
      root.add(windmill);

      // Pastel Greenhouse (7.8, -12.1)
      const ghY = evalH(7.8, -12.1);
      const gh = new THREE.Group();
      gh.position.set(7.8, ghY, -12.1);
      gh.rotation.y = 0.35;
      const ghFrame = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.95, 0.55, 1.15)),
        glassMat,
      );
      ghFrame.position.y = 0.28;
      const ghRoof = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.48, 0.48, 1.16, 4, 1, false, 0, Math.PI)),
        glassMat,
      );
      ghRoof.rotation.x = Math.PI / 2;
      ghRoof.rotation.z = Math.PI / 4;
      ghRoof.position.y = 0.55;
      gh.add(ghFrame, ghRoof);
      root.add(gh);

      // Golden Wheatfield patches (8.4, -14.2)
      const stalkGeo = this.track(new THREE.ConeGeometry(0.055, 0.36, 4));
      stalkGeo.translate(0, 0.18, 0);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 5; c++) {
          const wx = 7.4 + c * 0.42;
          const wz = -14.6 + r * 0.38;
          const stalk = new THREE.Mesh(stalkGeo, wheatMat);
          stalk.position.set(wx, evalH(wx, wz), wz);
          stalk.rotation.z = Math.sin(c + r) * 0.12;
          root.add(stalk);
        }
      }

      // Turning Waterwheel beside edge (11.6, -14.4)
      const wheelPivot = new THREE.Group();
      wheelPivot.position.set(11.6, 0.45, -14.4);
      wheelPivot.rotation.y = 0.6;
      const rim = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(0.42, 0.045, 6, 12)),
        woodMat,
      );
      wheelPivot.add(rim);
      const paddleGeo = this.track(new THREE.BoxGeometry(0.18, 0.86, 0.04));
      for (let i = 0; i < 4; i++) {
        const pad = new THREE.Mesh(paddleGeo, woodMat);
        pad.rotation.z = (i * Math.PI) / 4;
        wheelPivot.add(pad);
      }
      this.waterwheelGroup = wheelPivot;
      root.add(wheelPivot);

      this.outerIslands.push({
        id: 'wheat',
        cx,
        cz,
        rx,
        rz,
        maxH: 1.42,
        unlocked: false,
        revealProgress: 0,
        root,
        terrainMesh: mesh,
        terrainMat: mat,
        foliageMeshes: [],
        snowCaps,
        landmarks: [
          { island: 'wheat', kind: 'windmill', x: 9.6, z: -12.6, facingYaw: 1.5 },
          { island: 'wheat', kind: 'greenhouse', x: 8.4, z: -11.3, facingYaw: -2.4 },
        ],
        walkableSpots: [
          { x: 8.2, z: -11.2 },
          { x: 9.4, z: -12.8 },
          { x: 8.9, z: -14.0 },
          { x: 10.2, z: -14.2 },
        ],
        shelterSpots: [{ x: 8.2, z: -11.4, yaw: 0.35 }],
      });
    }

    // ---------------------------------------------------------------------
    // ISLAND 4: 별빛 섬 (Starlight Island - Northwest)
    // ---------------------------------------------------------------------
    {
      const cx = -11.6;
      const cz = -12.8;
      const rx = 4.2;
      const rz = 3.7;
      const hill = { ox: -0.9, oz: -0.8, r: 2.3, h: 0.65 };
      const { mesh, mat, evalH } = this.buildOuterIslandMesh('star', cx, cz, rx, rz, 1.38, hill);
      const root = new THREE.Group();
      root.add(mesh);
      root.visible = false;
      this.root.add(root);

      const snowCaps: THREE.Mesh[] = [];

      // White & Coral Striped Lighthouse on hilltop (-12.5, -13.6)
      const lhY = evalH(-12.5, -13.6);
      const lh = new THREE.Group();
      lh.position.set(-12.5, lhY, -13.6);
      const lhBase = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.42, 0.56, 1.15, 10)),
        creamMat,
      );
      lhBase.position.y = 0.58;
      lhBase.castShadow = true;
      const lhStripe = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.38, 0.44, 0.42, 10)),
        coralMat,
      );
      lhStripe.position.y = 1.18;
      const lhTop = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.34, 0.38, 0.36, 10)),
        creamMat,
      );
      lhTop.position.y = 1.56;
      const lhLantern = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.24, 0.24, 0.28, 8)),
        windowGlowMat,
      );
      lhLantern.position.y = 1.88;
      const lhCap = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.32, 0.32, 8)),
        coralMat,
      );
      lhCap.position.y = 2.15;
      const lhSnow = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.33, 0.2, 8)),
        snowMat,
      );
      lhSnow.position.y = 2.24;
      lhSnow.visible = false;
      snowCaps.push(lhSnow);

      // Rotating translucent night lighthouse beam
      const beamPivot = new THREE.Group();
      beamPivot.position.y = 1.88;
      const beamGeo = this.track(new THREE.ConeGeometry(0.75, 4.2, 10, 1, true));
      beamGeo.rotateX(Math.PI / 2);
      beamGeo.translate(0, 0, 2.1);
      const beamMat = this.track(
        new THREE.MeshBasicMaterial({
          color: '#FFF4C8',
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamPivot.add(beamMesh);
      this.lighthouseBeamPivot = beamPivot;
      this.lighthouseBeamMat = beamMat;

      lh.add(lhBase, lhStripe, lhTop, lhLantern, lhCap, lhSnow, beamPivot);
      root.add(lh);

      // Brass/Pastel Telescope (-10.6, -12.2)
      const telY = evalH(-10.6, -12.2);
      const tel = new THREE.Group();
      tel.position.set(-10.6, telY, -12.2);
      tel.rotation.y = 0.7;
      const tripodLegGeo = this.track(new THREE.CylinderGeometry(0.018, 0.02, 0.42, 5));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = new THREE.Mesh(tripodLegGeo, woodMat);
        leg.position.set(Math.cos(a) * 0.08, 0.18, Math.sin(a) * 0.08);
        leg.rotation.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
        tel.add(leg);
      }
      const scopeMat = this.track(
        new THREE.MeshStandardMaterial({ color: '#90BACA', roughness: 0.65 }),
      );
      const scope = new THREE.Mesh(
        this.track(new THREE.CylinderGeometry(0.04, 0.065, 0.48, 8)),
        scopeMat,
      );
      scope.position.y = 0.42;
      scope.rotation.x = -0.65;
      scope.castShadow = true;
      tel.add(scope);
      root.add(tel);

      // Stargazing blanket & lantern (-10.2, -13.6)
      const campY = evalH(-10.2, -13.6);
      const blanket = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(0.85, 0.04, 0.7)),
        coralMat,
      );
      blanket.position.set(-10.2, campY + 0.02, -13.6);
      blanket.rotation.y = 0.35;
      blanket.receiveShadow = true;
      const starLamp = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(0.09, 7, 6)),
        windowGlowMat,
      );
      starLamp.position.set(-9.9, campY + 0.1, -13.4);
      root.add(blanket, starLamp);

      this.outerIslands.push({
        id: 'star',
        cx,
        cz,
        rx,
        rz,
        maxH: 1.38,
        unlocked: false,
        revealProgress: 0,
        root,
        terrainMesh: mesh,
        terrainMat: mat,
        foliageMeshes: [],
        snowCaps,
        landmarks: [
          { island: 'star', kind: 'lighthouse', x: -11.4, z: -13.2, facingYaw: -1.1 },
          { island: 'star', kind: 'telescope', x: -10.3, z: -12.6, facingYaw: 2.5 },
        ],
        walkableSpots: [
          { x: -10.1, z: -11.4 },
          { x: -10.3, z: -12.6 },
          { x: -10.2, z: -13.6 },
          { x: -11.5, z: -12.8 },
        ],
        shelterSpots: [{ x: -11.6, z: -13.2, yaw: 0.4 }],
      });
    }

    // ---------------------------------------------------------------------
    // 3. CONNECTING WOODEN BRIDGES
    // ---------------------------------------------------------------------
    this.bridges.push(
      this.buildBridge('bridge_fish', 'fish', new THREE.Vector2(9.6, 2.0), new THREE.Vector2(13.4, 2.2)),
      this.buildBridge('bridge_flower', 'flower', new THREE.Vector2(-5.2, 8.8), new THREE.Vector2(-6.3, 11.4)),
      this.buildBridge('bridge_wheat', 'wheat', new THREE.Vector2(5.4, -7.2), new THREE.Vector2(7.6, -10.3)),
      this.buildBridge('bridge_star', 'star', new THREE.Vector2(-6.4, -7.5), new THREE.Vector2(-9.1, -10.3)),
    );
  }

  private getOuterHeightOnly(wx: number, wz: number): number {
    let best = -2.0;
    for (const isl of this.outerIslands) {
      const hill = isl.id === 'star' ? { ox: -0.9, oz: -0.8, r: 2.3, h: 0.65 } : undefined;
      const h = this.evalOuterIslandHeight(
        isl.cx,
        isl.cz,
        isl.rx,
        isl.rz,
        isl.maxH,
        wx,
        wz,
        hill,
      );
      if (h > best) best = h;
    }
    return best;
  }

  private initProjectQueue() {
    this.projects = [
      {
        id: 'plaza',
        targetIsland: 'main',
        woodCost: 2,
        stoneCost: 2,
        woodDelivered: 0,
        stoneDelivered: 0,
        workX: this.plazaCenter.x + 1.05,
        workZ: this.plazaCenter.y + 0.4,
        facingYaw: -1.2,
        completed: false,
      },
      {
        id: 'bridge_fish',
        targetIsland: 'fish',
        woodCost: 3,
        stoneCost: 1,
        woodDelivered: 0,
        stoneDelivered: 0,
        workX: 9.4,
        workZ: 2.0,
        facingYaw: Math.PI / 2,
        completed: false,
      },
      {
        id: 'bridge_flower',
        targetIsland: 'flower',
        woodCost: 3,
        stoneCost: 1,
        woodDelivered: 0,
        stoneDelivered: 0,
        workX: -5.1,
        workZ: 8.5,
        facingYaw: Math.PI,
        completed: false,
      },
      {
        id: 'bridge_wheat',
        targetIsland: 'wheat',
        woodCost: 3,
        stoneCost: 2,
        woodDelivered: 0,
        stoneDelivered: 0,
        workX: 5.3,
        workZ: -7.0,
        facingYaw: 0.45,
        completed: false,
      },
      {
        id: 'bridge_star',
        targetIsland: 'star',
        woodCost: 3,
        stoneCost: 2,
        woodDelivered: 0,
        stoneDelivered: 0,
        workX: -6.3,
        workZ: -7.3,
        facingYaw: -0.65,
        completed: false,
      },
    ];
  }

  /**
   * Returns current active construction project (Plaza first, then sequential bridges).
   */
  public getActiveProject(): ConstructionProject | null {
    for (const p of this.projects) {
      if (!p.completed) return p;
    }
    return null;
  }

  public isPlazaCompleted(): boolean {
    return this.projects[0]?.completed ?? false;
  }

  public setMilestoneListener(cb: ((projectId: ProjectId) => void) | null) {
    this.milestoneListener = cb;
  }

  public getUnlockedOuterIslandIds(): IslandId[] {
    return this.outerIslands.filter((o) => o.unlocked).map((o) => o.id);
  }

  public serialize(): {
    projects: Array<{ id: ProjectId; woodDelivered: number; stoneDelivered: number; completed: boolean }>;
    unlockedIslands: IslandId[];
  } {
    return {
      projects: this.projects.map((p) => ({
        id: p.id,
        woodDelivered: p.woodDelivered,
        stoneDelivered: p.stoneDelivered,
        completed: p.completed,
      })),
      unlockedIslands: this.getUnlockedOuterIslandIds(),
    };
  }

  public hydrate(data: {
    projects: Array<{ id: ProjectId; woodDelivered: number; stoneDelivered: number; completed: boolean }>;
    unlockedIslands: IslandId[];
  }) {
    for (const saved of data.projects) {
      const proj = this.projects.find((p) => p.id === saved.id);
      if (!proj) continue;
      proj.woodDelivered = Math.min(proj.woodCost, Math.max(0, saved.woodDelivered));
      proj.stoneDelivered = Math.min(proj.stoneCost, Math.max(0, saved.stoneDelivered));
      proj.completed = Boolean(saved.completed);

      const ratio = (proj.woodDelivered + proj.stoneDelivered) / (proj.woodCost + proj.stoneCost);
      if (proj.id === 'plaza') {
        this.plazaStages[0].visible = ratio >= 0.25 || proj.completed;
        this.plazaStages[1].visible = ratio >= 0.55 || proj.completed;
        this.plazaStages[2].visible = ratio >= 0.99 || proj.completed;
        this.plazaPegs.visible = !proj.completed;
        if (proj.completed) {
          this.unlockIslandImmediate('fish');
        }
      } else {
        const bridge = this.bridges.find((b) => b.projectId === proj.id);
        if (bridge) {
          bridge.builtRatio = proj.completed ? 1 : ratio;
          this.syncBridgeMeshes(bridge);
        }
        if (proj.completed) {
          if (proj.id === 'bridge_fish') this.unlockIslandImmediate('flower');
          else if (proj.id === 'bridge_flower') this.unlockIslandImmediate('wheat');
          else if (proj.id === 'bridge_wheat') this.unlockIslandImmediate('star');
        }
      }
    }

    for (const islId of data.unlockedIslands) {
      this.unlockIslandImmediate(islId);
    }
  }

  private unlockIslandImmediate(id: IslandId) {
    const isl = this.outerIslands.find((o) => o.id === id);
    if (isl && !isl.unlocked) {
      isl.unlocked = true;
      isl.revealProgress = 1;
      isl.root.visible = true;
      isl.root.position.y = 0;
      this.shoreUpdateRequested = true;
    }
  }

  /**
   * Advances active project construction using available resources from VillageStorage.
   */
  public contributeToActiveProject(
    consumeResource: (kind: 'wood' | 'stone', amount: number) => boolean,
  ): boolean {
    const p = this.getActiveProject();
    if (!p) return false;

    let progressed = false;
    if (p.woodDelivered < p.woodCost && consumeResource('wood', 1)) {
      p.woodDelivered++;
      progressed = true;
    } else if (p.stoneDelivered < p.stoneCost && consumeResource('stone', 1)) {
      p.stoneDelivered++;
      progressed = true;
    }

    const totalCost = p.woodCost + p.stoneCost;
    const totalDone = p.woodDelivered + p.stoneDelivered;
    const ratio = totalDone / totalCost;

    if (p.id === 'plaza') {
      this.plazaStages[0].visible = ratio >= 0.25;
      this.plazaStages[1].visible = ratio >= 0.55;
      this.plazaStages[2].visible = ratio >= 0.99;
      if (ratio >= 1 && !p.completed) {
        p.completed = true;
        this.plazaPegs.visible = false;
        // Unlock first outer island (Fish Island) right after Plaza completion!
        this.unlockIsland('fish');
        this.milestoneListener?.('plaza');
      }
    } else {
      const bridge = this.bridges.find((b) => b.projectId === p.id);
      if (bridge) {
        bridge.builtRatio = ratio;
        this.syncBridgeMeshes(bridge);
      }
      if (ratio >= 1 && !p.completed) {
        p.completed = true;
        // Sequentially reveal the next island in the chain!
        if (p.id === 'bridge_fish') this.unlockIsland('flower');
        else if (p.id === 'bridge_flower') this.unlockIsland('wheat');
        else if (p.id === 'bridge_wheat') this.unlockIsland('star');
        this.milestoneListener?.(p.id);
      }
    }

    return progressed;
  }

  private unlockIsland(id: IslandId) {
    const isl = this.outerIslands.find((o) => o.id === id);
    if (isl && !isl.unlocked) {
      isl.unlocked = true;
      isl.root.visible = true;
      isl.root.position.y = -0.8;
      this.shoreUpdateRequested = true;
    }
  }

  private syncBridgeMeshes(bridge: BridgeDef) {
    const count = Math.round(bridge.planks.length * bridge.builtRatio);
    for (let i = 0; i < bridge.planks.length; i++) {
      bridge.planks[i].visible = i < count;
    }
    const postCount = Math.round(bridge.posts.length * bridge.builtRatio);
    for (let i = 0; i < bridge.posts.length; i++) {
      bridge.posts[i].visible = i < postCount;
    }
    const showRopes = bridge.builtRatio >= 0.99;
    for (const r of bridge.ropes) r.visible = showRopes;
  }

  /**
   * Combined ground height across Main Island, unlocked Outer Islands, and completed Bridges/Pier.
   */
  public getHeightAt = (wx: number, wz: number): number => {
    let h = this.baseIsland.getHeightAt(wx, wz);

    for (const isl of this.outerIslands) {
      if (!isl.unlocked) continue;
      const hill = isl.id === 'star' ? { ox: -0.9, oz: -0.8, r: 2.3, h: 0.65 } : undefined;
      const ih = this.evalOuterIslandHeight(isl.cx, isl.cz, isl.rx, isl.rz, isl.maxH, wx, wz, hill);
      if (ih > h) h = ih;
    }

    // Check completed wooden bridges
    for (const b of this.bridges) {
      if (b.builtRatio < 0.99) continue;
      const dx = b.islandEnd.x - b.mainEnd.x;
      const dz = b.islandEnd.y - b.mainEnd.y;
      const lenSq = dx * dx + dz * dz;
      const t = ((wx - b.mainEnd.x) * dx + (wz - b.mainEnd.y) * dz) / lenSq;
      if (t >= -0.05 && t <= 1.05) {
        const clampedT = Math.max(0, Math.min(1, t));
        const projX = b.mainEnd.x + dx * clampedT;
        const projZ = b.mainEnd.y + dz * clampedT;
        const perpDist = Math.hypot(wx - projX, wz - projZ);
        if (perpDist < 0.56) {
          const y0 = Math.max(0.45, this.baseIsland.getHeightAt(b.mainEnd.x, b.mainEnd.y));
          const y1 = Math.max(0.45, this.getOuterHeightOnly(b.islandEnd.x, b.islandEnd.y));
          const deckY =
            THREE.MathUtils.lerp(y0, y1, clampedT) +
            Math.sin(clampedT * Math.PI) * 0.28 +
            0.1;
          if (deckY > h) h = deckY;
        }
      }
    }

    return h;
  };

  public isOnConnectedBridge(wx: number, wz: number): boolean {
    for (const b of this.bridges) {
      if (b.builtRatio < 0.99) continue;
      const dx = b.islandEnd.x - b.mainEnd.x;
      const dz = b.islandEnd.y - b.mainEnd.y;
      const lenSq = dx * dx + dz * dz;
      const t = ((wx - b.mainEnd.x) * dx + (wz - b.mainEnd.y) * dz) / lenSq;
      if (t >= -0.06 && t <= 1.06) {
        const clampedT = Math.max(0, Math.min(1, t));
        const perp = Math.hypot(
          wx - (b.mainEnd.x + dx * clampedT),
          wz - (b.mainEnd.y + dz * clampedT),
        );
        if (perp < 0.62) return true;
      }
    }
    return false;
  }

  public getIslandAt(wx: number, wz: number): IslandId {
    for (const isl of this.outerIslands) {
      if (!isl.unlocked) continue;
      if (Math.hypot((wx - isl.cx) / (isl.rx + 1.2), (wz - isl.cz) / (isl.rz + 1.2)) <= 1.0) {
        return isl.id;
      }
    }
    return 'main';
  }

  public getConnectedOuterIslands(): IslandId[] {
    return this.bridges
      .filter((b) => b.builtRatio >= 0.99)
      .map((b) => b.islandId);
  }

  public getBridgeForIsland(islandId: IslandId): { mainEnd: THREE.Vector2; islandEnd: THREE.Vector2 } | null {
    const b = this.bridges.find((br) => br.islandId === islandId && br.builtRatio >= 0.99);
    if (!b) return null;
    return { mainEnd: b.mainEnd, islandEnd: b.islandEnd };
  }

  public getRandomLandmarkOnConnectedIslands(): IslandLandmarkSpot | null {
    const connected = new Set<IslandId>(this.getConnectedOuterIslands());
    const pool: IslandLandmarkSpot[] = [];
    for (const isl of this.outerIslands) {
      if (connected.has(isl.id)) {
        pool.push(...isl.landmarks);
      }
    }
    if (pool.length === 0) return null;
    return pool[Math.floor(this.rng() * pool.length)];
  }

  public getLandmark(kind: IslandLandmarkSpot['kind']): IslandLandmarkSpot | null {
    if (kind === 'plaza' && this.isPlazaCompleted()) {
      return {
        island: 'main',
        kind: 'plaza',
        x: this.plazaCenter.x + 0.35,
        z: this.plazaCenter.y + 0.35,
        facingYaw: -0.6,
      };
    }
    for (const isl of this.outerIslands) {
      const bridgeDone = this.bridges.some(
        (b) => b.islandId === isl.id && b.builtRatio >= 0.99,
      );
      if (!bridgeDone) continue;
      const found = isl.landmarks.find((l) => l.kind === kind);
      if (found) return found;
    }
    return null;
  }

  public update(
    dt: number,
    elapsed: number,
    nightLightFactor: number,
    season: SeasonKind,
    onShoreChanged?: (data: Uint8Array) => void,
  ) {
    // Smooth island reveal animation when unlocked
    for (const isl of this.outerIslands) {
      if (isl.unlocked && isl.revealProgress < 1) {
        isl.revealProgress = Math.min(1, isl.revealProgress + dt * 0.65);
        const s = isl.revealProgress * isl.revealProgress * (3 - 2 * isl.revealProgress);
        isl.root.position.y = THREE.MathUtils.lerp(-0.9, 0, s);
      }
    }

    // Recompute ocean shore foam map once after an outer island unlocks
    if (this.shoreUpdateRequested && onShoreChanged) {
      this.shoreUpdateRequested = false;
      onShoreChanged(this.rebuildCombinedShoreData());
    }

    // Seasonal outer island foliage & snow tinting
    if (season !== this.currentSeason) {
      this.currentSeason = season;
      for (const isl of this.outerIslands) {
        for (const sc of isl.snowCaps) {
          sc.visible = season === 'winter';
        }
        for (const fm of isl.foliageMeshes) {
          const mat = fm.material as THREE.MeshStandardMaterial;
          if (season === 'spring') mat.color.set('#F6C7D4');
          else if (season === 'summer') mat.color.set('#73B877');
          else if (season === 'autumn') mat.color.set('#E89A58');
          else mat.color.set('#EFF6FA');
        }
      }
    }
    if (season === 'spring') this.outerTerrainTint.set('#FFFFFF');
    else if (season === 'summer') this.outerTerrainTint.set('#F6FCEB');
    else if (season === 'autumn') this.outerTerrainTint.set('#EFE2C6');
    else this.outerTerrainTint.set('#E6EFF5');
    for (const isl of this.outerIslands) {
      isl.terrainMat.color.lerp(this.outerTerrainTint, Math.min(1, dt * 1.5));
    }

    // Evening/Night warm windows, plaza lantern & lighthouse beacon
    for (const mat of this.warmGlowMats) {
      mat.emissiveIntensity = 0.06 + nightLightFactor * 1.25;
    }
    for (const pl of this.warmPointLights) {
      pl.intensity = nightLightFactor * 0.95;
    }
    if (this.lighthouseBeamPivot && this.lighthouseBeamMat) {
      this.lighthouseBeamPivot.rotation.y += dt * 0.85;
      this.lighthouseBeamMat.opacity = nightLightFactor * 0.24;
      this.lighthouseBeamPivot.visible = nightLightFactor > 0.05;
    }

    // Windmill, waterwheel, rowboat, hammock, chimney smoke
    if (this.windmillBlades) {
      this.windmillBlades.rotation.z -= dt * 0.95;
    }
    if (this.waterwheelGroup) {
      this.waterwheelGroup.rotation.z += dt * 0.8;
    }
    if (this.rowboatGroup) {
      this.rowboatGroup.position.y = 0.11 + Math.sin(elapsed * 1.6) * 0.024;
      this.rowboatGroup.rotation.z = Math.sin(elapsed * 1.3) * 0.055;
      this.rowboatGroup.rotation.x = Math.cos(elapsed * 1.1) * 0.035;
    }
    if (this.hammockGroup) {
      this.hammockGroup.rotation.x = Math.sin(elapsed * 1.3) * 0.08;
    }
    for (const sm of this.smokePuffs) {
      sm.age = (sm.age + dt * 0.45) % 1;
      const t = sm.age;
      sm.mesh.position.set(
        sm.origin.x + Math.sin(elapsed * 1.5 + sm.phase) * 0.08 + t * 0.22,
        sm.origin.y + t * 0.95,
        sm.origin.z + Math.cos(elapsed * 1.2 + sm.phase) * 0.06,
      );
      sm.mesh.scale.setScalar(Math.max(0.05, Math.sin(t * Math.PI) * 1.1));
    }
  }

  private rebuildCombinedShoreData(): Uint8Array {
    const texSize = this.baseIsland.shoreTextureSize;
    const worldSpan = this.baseIsland.worldSpan;
    const halfSpan = worldSpan * 0.5;
    const out = new Uint8Array(texSize * texSize * 4);
    const landMask = new Uint8Array(texSize * texSize);
    const heights = new Float32Array(texSize * texSize);

    for (let py = 0; py < texSize; py++) {
      for (let px = 0; px < texSize; px++) {
        const wx = (px / (texSize - 1)) * worldSpan - halfSpan;
        const wz = (py / (texSize - 1)) * worldSpan - halfSpan;
        const h = this.getHeightAt(wx, wz);
        const idx = py * texSize + px;
        heights[idx] = h;
        landMask[idx] = h >= 0.04 ? 1 : 0;
      }
    }

    const distGrid = new Float32Array(texSize * texSize).fill(999);
    const q = new Int32Array(texSize * texSize);
    let qTail = 0;
    for (let i = 0; i < texSize * texSize; i++) {
      if (landMask[i] === 1) {
        distGrid[i] = 0;
        q[qTail++] = i;
      }
    }
    let qHead = 0;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const cellWorld = worldSpan / (texSize - 1);
    while (qHead < qTail) {
      const cur = q[qHead++];
      const cx = cur % texSize;
      const cz = (cur - cx) / texSize;
      const nextD = distGrid[cur] + 1;
      if (nextD > 64) continue;
      for (const [ox, oz] of dirs) {
        const nx = cx + ox;
        const nz = cz + oz;
        if (nx >= 0 && nx < texSize && nz >= 0 && nz < texSize) {
          const ni = nz * texSize + nx;
          if (distGrid[ni] > nextD) {
            distGrid[ni] = nextD;
            q[qTail++] = ni;
          }
        }
      }
    }

    for (let i = 0; i < texSize * texSize; i++) {
      const distWorld = distGrid[i] * cellWorld;
      const h = heights[i];
      const shoreProx = Math.max(0, Math.min(1, 1 - distWorld / 4.2));
      const depthFactor = Math.max(
        0,
        Math.min(1, (distWorld - 0.15) / 9.5 + Math.max(0, -h) * 0.25),
      );
      const p = i * 4;
      out[p] = Math.round(shoreProx * 255);
      out[p + 1] = Math.round(depthFactor * 255);
      out[p + 2] = 0;
      out[p + 3] = 255;
    }

    return out;
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
