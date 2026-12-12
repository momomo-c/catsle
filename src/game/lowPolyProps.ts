import * as THREE from 'three';
import { createSeededRng } from './noise';
import { ISLAND_PALETTE } from './palette';
import type { LowPolyPropPlacement } from './lowPolyTerrain';

export interface SwayingTreeHandle {
  canopyGroup: THREE.Group;
  phase: number;
}

export interface LowPolyPropsHandle {
  root: THREE.Group;
  swayingTrees: SwayingTreeHandle[];
  campfireEmbers: THREE.Mesh[];
  campfireLights: THREE.PointLight[];
  clouds: Array<{ group: THREE.Group; speed: number; baseY: number; phase: number }>;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(65, 102, 92, 0.38)');
  grad.addColorStop(0.55, 'rgba(72, 112, 102, 0.16)');
  grad.addColorStop(1.0, 'rgba(72, 112, 102, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a softly curved, catenary-draped low-poly canvas tent roof mesh
 * with natural fabric sag, flared skirt, and subtle fold creases.
 */
function createDrapedTentCanopyGeometry(): THREE.BufferGeometry {
  const uSegs = 12; // across width (-1 to +1)
  const vSegs = 10; // along length (-0.82 to +0.82)
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cMain = new THREE.Color(ISLAND_PALETTE.tent);
  const cShade = new THREE.Color('#DFBD90');
  const cTrim = new THREE.Color(ISLAND_PALETTE.accent);
  const cCream = new THREE.Color('#F8E7CA');
  const tmp = new THREE.Color();

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    const z = (v - 0.5) * 1.64;
    // Slight ridge sag in the middle of the tent
    const ridgeSag = Math.sin(v * Math.PI) * 0.045;

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const s = u * 2 - 1; // -1 (left) .. 0 (ridge) .. +1 (right)
      const absS = Math.abs(s);

      // Soft rounded ridge peak + gently flared catenary skirt
      const x = s * 0.84 + Math.sign(s) * Math.pow(absS, 2.2) * 0.08;
      const baseSlopeY = (1 - absS) * 1.08 + 0.06;
      const catenarySag = -Math.sin(absS * Math.PI) * 0.085 * (0.65 + 0.35 * Math.sin(v * Math.PI));
      const foldWave = Math.sin(v * Math.PI * 4.0) * 0.012 * absS;
      const y = baseSlopeY + catenarySag - ridgeSag * (1 - absS) + foldWave;

      positions.push(x, y, z);

      // Soft fabric shading & coral accent stripe near lower hem
      if (absS > 0.86) {
        tmp.copy(cTrim);
      } else if (absS < 0.14) {
        tmp.copy(cCream);
      } else {
        const foldShade = 0.5 + 0.5 * Math.sin(v * Math.PI * 4.0);
        tmp.copy(cMain).lerp(cShade, foldShade * 0.28 + absS * 0.18);
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
  }

  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * (uSegs + 1) + iu;
      const b = a + 1;
      const c = a + (uSegs + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a rounded low-poly rock/boulder geometry by perturbing an Icosahedron.
 */
function createRoundedRockGeometry(radius: number, seed: number, rng: () => number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  const rx = 0.85 + rng() * 0.35;
  const ry = 0.62 + rng() * 0.25;
  const rz = 0.85 + rng() * 0.35;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.82 + 0.32 * Math.sin(x * 3.7 + seed) * Math.cos(z * 3.1 - seed);
    pos.setXYZ(i, x * rx * n, Math.max(-radius * 0.35, y * ry * n), z * rz * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a gently curved, tapered low-poly tree trunk using TubeGeometry.
 */
function createBentTrunkGeometry(height: number, baseR: number, topR: number, leanX: number, leanZ: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(leanX * 0.35, height * 0.35, leanZ * 0.35),
    new THREE.Vector3(leanX * 0.85, height * 0.7, leanZ * 0.85),
    new THREE.Vector3(leanX, height, leanZ),
  ]);
  const geo = new THREE.TubeGeometry(curve, 6, baseR, 6, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y / height));
    const scale = THREE.MathUtils.lerp(1.0, topR / baseR, t);
    const center = curve.getPointAt(t);
    pos.setX(i, center.x + (pos.getX(i) - center.x) * scale);
    pos.setZ(i, center.z + (pos.getZ(i) - center.z) * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildLowPolyProps(
  placements: LowPolyPropPlacement[],
  seed = 202604,
): LowPolyPropsHandle {
  const rng = createSeededRng(seed + 42);
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const shadowTex = createContactShadowTexture();
  disposables.push(shadowTex);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowDiscGeo = new THREE.CircleGeometry(1, 14);
  shadowDiscGeo.rotateX(-Math.PI / 2);
  disposables.push(contactShadowMat, shadowDiscGeo);

  const addContactShadow = (parent: THREE.Object3D, radius: number, yOffset = 0.025) => {
    const disc = new THREE.Mesh(shadowDiscGeo, contactShadowMat);
    disc.scale.setScalar(radius);
    disc.position.y = yOffset;
    disc.renderOrder = 1;
    parent.add(disc);
  };

  // Shared matte pastel materials (low saturation, milky, zero metalness)
  const woodMat = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.wood,
    roughness: 0.94,
    metalness: 0.0,
  });
  const woodEndMat = new THREE.MeshStandardMaterial({
    color: '#E7CFA8',
    roughness: 0.92,
    metalness: 0.0,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: '#D5C2A1',
    roughness: 0.96,
    metalness: 0.0,
  });
  const foliageLightMat = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.grassLight,
    roughness: 0.93,
    metalness: 0.0,
  });
  const foliageMidMat = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.foliage,
    roughness: 0.93,
    metalness: 0.0,
  });
  const foliageDeepMat = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.grassShadow,
    roughness: 0.94,
    metalness: 0.0,
  });
  const fruitMat = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.accent,
    roughness: 0.82,
    metalness: 0.0,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.rock,
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });
  const rockWarmMat = new THREE.MeshStandardMaterial({
    color: '#C7C1B4',
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });
  disposables.push(
    woodMat,
    woodEndMat,
    ropeMat,
    foliageLightMat,
    foliageMidMat,
    foliageDeepMat,
    fruitMat,
    rockMat,
    rockWarmMat,
  );

  const campfireEmbers: THREE.Mesh[] = [];
  const campfireLights: THREE.PointLight[] = [];
  const swayingTrees: SwayingTreeHandle[] = [];

  // =========================================================================
  // 1. SOFT DRAPED CAMPING TENT + PROPS
  // =========================================================================
  const createTent = (): THREE.Group => {
    const g = new THREE.Group();
    addContactShadow(g, 1.35, 0.02);

    // Draped fabric canopy
    const canopyGeo = createDrapedTentCanopyGeometry();
    const canopyMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    disposables.push(canopyGeo, canopyMat);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    g.add(canopy);

    // Back triangular fabric closure (softly curved)
    const backGeo = new THREE.ConeGeometry(0.84, 1.08, 4, 1);
    backGeo.scale(1.0, 1.0, 0.14);
    const backMat = new THREE.MeshStandardMaterial({
      color: '#E5C69B',
      roughness: 0.95,
      metalness: 0.0,
    });
    disposables.push(backGeo, backMat);
    const backPanel = new THREE.Mesh(backGeo, backMat);
    backPanel.position.set(0, 0.56, -0.78);
    backPanel.rotation.y = Math.PI / 4;
    backPanel.castShadow = true;
    backPanel.receiveShadow = true;
    g.add(backPanel);

    // Folded front entrance curtains
    const flapGeo = new THREE.ConeGeometry(0.18, 0.82, 6);
    disposables.push(flapGeo);
    const leftFlap = new THREE.Mesh(flapGeo, backMat);
    leftFlap.position.set(-0.56, 0.44, 0.79);
    leftFlap.rotation.z = -0.35;
    leftFlap.castShadow = true;
    const rightFlap = new THREE.Mesh(flapGeo, backMat);
    rightFlap.position.set(0.56, 0.44, 0.79);
    rightFlap.rotation.z = 0.35;
    rightFlap.castShadow = true;
    g.add(leftFlap, rightFlap);

    // Wooden ridge pole & upright posts
    const poleGeo = new THREE.CylinderGeometry(0.032, 0.036, 1.92, 7);
    poleGeo.rotateX(Math.PI / 2);
    const uprightGeo = new THREE.CylinderGeometry(0.03, 0.038, 1.18, 7);
    disposables.push(poleGeo, uprightGeo);
    const ridgePole = new THREE.Mesh(poleGeo, woodMat);
    ridgePole.position.set(0, 1.11, 0);
    ridgePole.castShadow = true;
    const frontPost = new THREE.Mesh(uprightGeo, woodMat);
    frontPost.position.set(0, 0.58, 0.84);
    frontPost.castShadow = true;
    const backPost = new THREE.Mesh(uprightGeo, woodMat);
    backPost.position.set(0, 0.58, -0.84);
    backPost.castShadow = true;
    g.add(ridgePole, frontPost, backPost);

    // Corner wooden pegs + support guy-ropes
    const pegGeo = new THREE.CylinderGeometry(0.022, 0.016, 0.18, 6);
    disposables.push(pegGeo);
    const corners: Array<[number, number]> = [
      [-1.08, 0.72],
      [1.08, 0.72],
      [-1.08, -0.72],
      [1.08, -0.72],
    ];
    for (const [px, pz] of corners) {
      const peg = new THREE.Mesh(pegGeo, woodMat);
      peg.position.set(px, 0.06, pz);
      peg.rotation.z = Math.sign(px) * 0.35;
      peg.castShadow = true;
      g.add(peg);

      const ropeCurve = new THREE.LineCurve3(
        new THREE.Vector3(Math.sign(px) * 0.82, 0.2, pz * 0.95),
        new THREE.Vector3(px, 0.11, pz),
      );
      const ropeGeo = new THREE.TubeGeometry(ropeCurve, 2, 0.01, 4, false);
      disposables.push(ropeGeo);
      const rope = new THREE.Mesh(ropeGeo, ropeMat);
      g.add(rope);
    }

    // Cozy interior sleeping mat & pillow + small mug near entrance
    const matGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.95, 8);
    matGeo.rotateX(Math.PI / 2);
    matGeo.scale(1.0, 0.16, 1.0);
    const matMat = new THREE.MeshStandardMaterial({ color: ISLAND_PALETTE.accent, roughness: 0.95 });
    const pillowGeo = new THREE.SphereGeometry(0.18, 8, 6);
    pillowGeo.scale(1.25, 0.45, 0.85);
    const pillowMat = new THREE.MeshStandardMaterial({ color: ISLAND_PALETTE.cloud, roughness: 0.95 });
    disposables.push(matGeo, matMat, pillowGeo, pillowMat);

    const sleepingMat = new THREE.Mesh(matGeo, matMat);
    sleepingMat.position.set(-0.08, 0.06, -0.08);
    const pillow = new THREE.Mesh(pillowGeo, pillowMat);
    pillow.position.set(-0.08, 0.12, -0.44);
    g.add(sleepingMat, pillow);

    // Small ceramic mug + rolled blanket prop right outside entrance
    const mugGeo = new THREE.CylinderGeometry(0.055, 0.05, 0.09, 8);
    const mugMat = new THREE.MeshStandardMaterial({ color: '#FFF9ED', roughness: 0.8 });
    const rollGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.34, 8);
    rollGeo.rotateZ(Math.PI / 2);
    const rollMat = new THREE.MeshStandardMaterial({ color: '#96C2A3', roughness: 0.95 });
    disposables.push(mugGeo, mugMat, rollGeo, rollMat);

    const mug = new THREE.Mesh(mugGeo, mugMat);
    mug.position.set(0.42, 0.045, 0.98);
    mug.castShadow = true;
    const roll = new THREE.Mesh(rollGeo, rollMat);
    roll.position.set(-0.42, 0.09, 0.95);
    roll.rotation.y = 0.25;
    roll.castShadow = true;
    g.add(mug, roll);

    // Warm hanging lantern at entrance peak
    const lanternGeo = new THREE.SphereGeometry(0.075, 8, 6);
    const lanternMat = new THREE.MeshStandardMaterial({
      color: '#FFE6B0',
      emissive: new THREE.Color('#FFB86B'),
      emissiveIntensity: 0.7,
      roughness: 0.5,
    });
    disposables.push(lanternGeo, lanternMat);
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.position.set(0, 0.95, 0.92);
    g.add(lantern);

    return g;
  };

  // =========================================================================
  // 2. CAMPFIRE STONE RING & LOGS
  // =========================================================================
  const createCampfire = (): THREE.Group => {
    const g = new THREE.Group();
    addContactShadow(g, 0.72, 0.02);

    // Soft ash mound
    const ashGeo = new THREE.SphereGeometry(0.36, 10, 6);
    ashGeo.scale(1, 0.22, 1);
    const ashMat = new THREE.MeshStandardMaterial({ color: '#7D7974', roughness: 0.98 });
    disposables.push(ashGeo, ashMat);
    const ash = new THREE.Mesh(ashGeo, ashMat);
    ash.position.y = 0.02;
    ash.receiveShadow = true;
    g.add(ash);

    // Ring of 10 irregular rounded low-poly stones
    const stoneCount = 10;
    for (let i = 0; i < stoneCount; i++) {
      const a = (i / stoneCount) * Math.PI * 2;
      const stoneGeo = createRoundedRockGeometry(0.11 + (i % 3) * 0.02, i * 1.7, rng);
      disposables.push(stoneGeo);
      const stone = new THREE.Mesh(stoneGeo, i % 2 === 0 ? rockMat : rockWarmMat);
      stone.position.set(Math.cos(a) * 0.43, 0.06, Math.sin(a) * 0.43);
      stone.rotation.y = a + i * 0.4;
      stone.castShadow = true;
      stone.receiveShadow = true;
      g.add(stone);
    }

    // Crossed cylindrical firewood logs
    const logGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.56, 7);
    disposables.push(logGeo);
    const logAngles = [0.2, 1.4, 2.5, 3.8];
    for (let i = 0; i < logAngles.length; i++) {
      const log = new THREE.Mesh(logGeo, woodMat);
      log.position.set(Math.cos(logAngles[i]) * 0.08, 0.11 + i * 0.02, Math.sin(logAngles[i]) * 0.08);
      log.rotation.z = Math.PI / 2 - 0.25;
      log.rotation.y = logAngles[i];
      log.castShadow = true;
      g.add(log);
    }

    // Subtle warm glowing ember core
    const emberGeo = new THREE.DodecahedronGeometry(0.12, 0);
    emberGeo.scale(1.2, 0.65, 1.2);
    const emberMat = new THREE.MeshStandardMaterial({
      color: ISLAND_PALETTE.accent,
      emissive: new THREE.Color('#FF8F59'),
      emissiveIntensity: 0.65,
      roughness: 0.6,
    });
    disposables.push(emberGeo, emberMat);
    const ember = new THREE.Mesh(emberGeo, emberMat);
    ember.position.y = 0.1;
    g.add(ember);
    campfireEmbers.push(ember);

    const light = new THREE.PointLight('#FFAE6D', 0.65, 4.8, 2.0);
    light.position.set(0, 0.42, 0);
    g.add(light);
    campfireLights.push(light);

    return g;
  };

  // =========================================================================
  // 3. SOFT LOW-POLY WOODEN CRATE & CYLINDRICAL LOGS
  // =========================================================================
  const createCrate = (): THREE.Group => {
    const g = new THREE.Group();
    addContactShadow(g, 0.55, 0.02);

    // Beveled wooden box body using ExtrudeGeometry
    const s = 0.26;
    const shape = new THREE.Shape();
    shape.moveTo(-s, -s);
    shape.lineTo(s, -s);
    shape.lineTo(s, s);
    shape.lineTo(-s, s);
    shape.closePath();

    const crateGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 2,
    });
    crateGeo.rotateX(-Math.PI / 2);
    const crateMat = new THREE.MeshStandardMaterial({ color: '#C89E79', roughness: 0.92 });
    disposables.push(crateGeo, crateMat);

    const body = new THREE.Mesh(crateGeo, crateMat);
    body.position.y = 0.035;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Wooden rim frame slats
    const slatGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.58, 6);
    slatGeo.rotateZ(Math.PI / 2);
    disposables.push(slatGeo);
    for (const zOff of [-0.28, 0.28]) {
      const slat = new THREE.Mesh(slatGeo, woodMat);
      slat.position.set(0, 0.45, zOff);
      slat.castShadow = true;
      g.add(slat);
    }

    // Small coral fruit & folded cloth on top
    const clothGeo = new THREE.SphereGeometry(0.14, 8, 6);
    clothGeo.scale(1.2, 0.35, 0.9);
    const clothMat = new THREE.MeshStandardMaterial({ color: ISLAND_PALETTE.cloud, roughness: 0.95 });
    const appleGeo = new THREE.IcosahedronGeometry(0.055, 1);
    disposables.push(clothGeo, clothMat, appleGeo);

    const cloth = new THREE.Mesh(clothGeo, clothMat);
    cloth.position.set(-0.06, 0.5, -0.04);
    const apple = new THREE.Mesh(appleGeo, fruitMat);
    apple.position.set(0.12, 0.53, 0.08);
    g.add(cloth, apple);

    return g;
  };

  const createLogs = (variant: number): THREE.Group => {
    const g = new THREE.Group();
    addContactShadow(g, variant === 0 ? 0.72 : 0.56, 0.02);

    const addLog = (x: number, y: number, z: number, len: number, r: number) => {
      const geo = new THREE.CylinderGeometry(r, r * 0.96, len, 8);
      geo.rotateZ(Math.PI / 2);
      const capGeo = new THREE.CircleGeometry(r * 0.78, 8);
      disposables.push(geo, capGeo);

      const m = new THREE.Mesh(geo, woodMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);

      const capL = new THREE.Mesh(capGeo, woodEndMat);
      capL.position.set(x - len * 0.5 - 0.004, y, z);
      capL.rotation.y = -Math.PI / 2;
      const capR = new THREE.Mesh(capGeo, woodEndMat);
      capR.position.set(x + len * 0.5 + 0.004, y, z);
      capR.rotation.y = Math.PI / 2;
      g.add(capL, capR);
    };

    if (variant === 0) {
      addLog(0, 0.16, 0, 1.32, 0.15);
    } else {
      addLog(0, 0.11, -0.2, 0.85, 0.105);
      addLog(0, 0.11, 0, 0.88, 0.105);
      addLog(0, 0.11, 0.2, 0.85, 0.105);
      addLog(0, 0.28, -0.1, 0.84, 0.105);
      addLog(0, 0.28, 0.1, 0.84, 0.105);
      addLog(0, 0.45, 0, 0.82, 0.105);
    }
    return g;
  };

  // =========================================================================
  // 4. ORGANIC LOW-POLY TREES (Curved Trunks, Layered Canopies, Fruits)
  // =========================================================================
  const createBroadleafTree = (variant: number): { group: THREE.Group; canopyGroup: THREE.Group } => {
    const group = new THREE.Group();
    addContactShadow(group, 0.78, 0.025);

    const leanX = (variant - 1) * 0.18;
    const leanZ = (variant % 2 === 0 ? 1 : -1) * 0.12;
    const trunkH = 1.05 + (variant % 2) * 0.15;

    const trunkGeo = createBentTrunkGeometry(trunkH, 0.14, 0.075, leanX, leanZ);
    const branchGeo = createBentTrunkGeometry(0.45, 0.06, 0.03, 0.25, 0.12);
    disposables.push(trunkGeo, branchGeo);

    const trunk = new THREE.Mesh(trunkGeo, woodMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    const branch = new THREE.Mesh(branchGeo, woodMat);
    branch.position.set(leanX * 0.65, trunkH * 0.62, leanZ * 0.65);
    branch.rotation.y = variant * 1.4;
    branch.castShadow = true;
    group.add(branch);

    const canopyGroup = new THREE.Group();
    canopyGroup.position.set(leanX, trunkH * 0.88, leanZ);
    group.add(canopyGroup);

    const puffs: Array<[number, number, number, number, THREE.Material]> = [
      [0, 0.34, 0, 0.68, foliageMidMat],
      [0.34, 0.22, 0.22, 0.5, foliageDeepMat],
      [-0.36, 0.26, -0.18, 0.52, foliageMidMat],
      [-0.14, 0.46, 0.3, 0.48, foliageLightMat],
      [0.18, 0.58, -0.1, 0.46, foliageLightMat],
    ];
    for (const [px, py, pz, r, mat] of puffs) {
      const geo = new THREE.IcosahedronGeometry(r, 1);
      geo.scale(1.08, 0.86, 1.04);
      disposables.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.rotation.set(rng() * 0.5, rng() * Math.PI, rng() * 0.5);
      m.castShadow = true;
      m.receiveShadow = true;
      canopyGroup.add(m);
    }

    // Small pastel fruits nestled in canopy
    if (variant !== 2) {
      const fGeo = new THREE.IcosahedronGeometry(0.075, 1);
      disposables.push(fGeo);
      const fPositions: Array<[number, number, number]> = [
        [0.44, 0.25, 0.42],
        [-0.35, 0.42, 0.32],
        [0.2, 0.64, 0.24],
      ];
      for (const [fx, fy, fz] of fPositions) {
        const fruit = new THREE.Mesh(fGeo, fruitMat);
        fruit.position.set(fx, fy, fz);
        canopyGroup.add(fruit);
      }
    }

    return { group, canopyGroup };
  };

  const createPineTree = (variant: number): { group: THREE.Group; canopyGroup: THREE.Group } => {
    const group = new THREE.Group();
    addContactShadow(group, 0.7, 0.025);

    const leanX = (variant - 1) * 0.08;
    const trunkGeo = createBentTrunkGeometry(0.88, 0.12, 0.06, leanX, 0.05);
    disposables.push(trunkGeo);
    const trunk = new THREE.Mesh(trunkGeo, woodMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    const canopyGroup = new THREE.Group();
    canopyGroup.position.set(leanX * 0.8, 0.65, 0.04);
    group.add(canopyGroup);

    // 3 stacked rounded soft low-poly cones via LatheGeometry
    const tierCount = variant === 2 ? 4 : 3;
    const mats = [foliageDeepMat, foliageMidMat, foliageLightMat, foliageLightMat];
    for (let t = 0; t < tierCount; t++) {
      const r = 0.72 - t * 0.16;
      const h = 0.78 - t * 0.1;
      const pts = [
        new THREE.Vector2(0.01, h),
        new THREE.Vector2(r * 0.32, h * 0.78),
        new THREE.Vector2(r * 0.78, h * 0.35),
        new THREE.Vector2(r, 0.06),
        new THREE.Vector2(r * 0.65, 0),
        new THREE.Vector2(0, 0),
      ];
      const tierGeo = new THREE.LatheGeometry(pts, 8);
      disposables.push(tierGeo);
      const tier = new THREE.Mesh(tierGeo, mats[t % mats.length]);
      tier.position.y = t * 0.44;
      tier.rotation.y = t * 0.5;
      tier.castShadow = true;
      tier.receiveShadow = true;
      canopyGroup.add(tier);
    }

    return { group, canopyGroup };
  };

  // =========================================================================
  // 5. INSTANCED BUSHES, GRASS TUFTS, WILDFLOWERS & BOULDERS
  // =========================================================================
  const bushGeo = new THREE.IcosahedronGeometry(0.32, 1);
  bushGeo.scale(1.15, 0.82, 1.08);
  bushGeo.translate(0, 0.22, 0);
  disposables.push(bushGeo);

  // Thin low-poly curved grass blades tuft
  const grassBladeGeo = new THREE.ConeGeometry(0.045, 0.28, 3);
  grassBladeGeo.translate(0, 0.14, 0);
  disposables.push(grassBladeGeo);

  // Wildflower bloom (white, yellow, pink)
  const petalGeo = new THREE.IcosahedronGeometry(0.075, 0);
  petalGeo.scale(1.2, 0.45, 1.2);
  petalGeo.translate(0, 0.17, 0);
  const stemGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.17, 4);
  stemGeo.translate(0, 0.085, 0);
  disposables.push(petalGeo, stemGeo);

  const flowerMats = [
    new THREE.MeshStandardMaterial({ color: '#FFF9ED', roughness: 0.9 }), // white
    new THREE.MeshStandardMaterial({ color: '#F6E29B', roughness: 0.9 }), // pastel yellow
    new THREE.MeshStandardMaterial({ color: ISLAND_PALETTE.accent, roughness: 0.9 }), // soft pink-coral
  ];
  const stemMat = new THREE.MeshStandardMaterial({ color: ISLAND_PALETTE.grassShadow, roughness: 0.94 });
  disposables.push(...flowerMats, stemMat);

  const boulderGeos = [0, 1, 2].map((v) => {
    const g = createRoundedRockGeometry(0.38, v * 3.1 + 1.2, rng);
    disposables.push(g);
    return g;
  });

  const bushItems: LowPolyPropPlacement[] = [];
  const grassItems: LowPolyPropPlacement[] = [];
  const flowerBuckets: LowPolyPropPlacement[][] = [[], [], []];
  const boulderItems: LowPolyPropPlacement[] = [];

  for (const p of placements) {
    switch (p.kind) {
      case 'tent': {
        const tent = createTent();
        tent.position.set(p.x, p.y, p.z);
        tent.rotation.y = p.rotationY;
        tent.scale.setScalar(p.scale);
        root.add(tent);
        break;
      }
      case 'campfire': {
        const fire = createCampfire();
        fire.position.set(p.x, p.y, p.z);
        fire.rotation.y = p.rotationY;
        fire.scale.setScalar(p.scale);
        root.add(fire);
        break;
      }
      case 'crate': {
        const crate = createCrate();
        crate.position.set(p.x, p.y, p.z);
        crate.rotation.y = p.rotationY;
        crate.scale.setScalar(p.scale);
        root.add(crate);
        break;
      }
      case 'logs': {
        const logs = createLogs(p.variant);
        logs.position.set(p.x, p.y, p.z);
        logs.rotation.y = p.rotationY;
        logs.scale.setScalar(p.scale);
        root.add(logs);
        break;
      }
      case 'broadleaf_tree': {
        const { group, canopyGroup } = createBroadleafTree(p.variant);
        group.position.set(p.x, p.y, p.z);
        group.rotation.y = p.rotationY;
        group.scale.setScalar(p.scale);
        root.add(group);
        swayingTrees.push({ canopyGroup, phase: rng() * Math.PI * 2 });
        break;
      }
      case 'pine_tree': {
        const { group, canopyGroup } = createPineTree(p.variant);
        group.position.set(p.x, p.y, p.z);
        group.rotation.y = p.rotationY;
        group.scale.setScalar(p.scale);
        root.add(group);
        swayingTrees.push({ canopyGroup, phase: rng() * Math.PI * 2 });
        break;
      }
      case 'bush':
        bushItems.push(p);
        break;
      case 'grass_tuft':
        grassItems.push(p);
        break;
      case 'flower':
        flowerBuckets[p.variant % 3].push(p);
        break;
      case 'boulder':
      case 'water_rock':
        boulderItems.push(p);
        break;
    }
  }

  const dummy = new THREE.Object3D();

  // Instanced bushes (with twin overlapping lobes)
  if (bushItems.length > 0) {
    const im = new THREE.InstancedMesh(bushGeo, foliageMidMat, bushItems.length * 2);
    im.castShadow = true;
    im.receiveShadow = true;
    for (let i = 0; i < bushItems.length; i++) {
      const p = bushItems[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotationY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      im.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(p.x + Math.cos(p.rotationY) * 0.22 * p.scale, p.y - 0.03, p.z + Math.sin(p.rotationY) * 0.22 * p.scale);
      dummy.scale.setScalar(p.scale * 0.72);
      dummy.updateMatrix();
      im.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    root.add(im);
  }

  // Instanced thin grass blades (3 splayed blades per tuft)
  if (grassItems.length > 0) {
    const im = new THREE.InstancedMesh(grassBladeGeo, foliageLightMat, grassItems.length * 3);
    im.receiveShadow = true;
    for (let i = 0; i < grassItems.length; i++) {
      const p = grassItems[i];
      for (let b = 0; b < 3; b++) {
        const a = p.rotationY + b * 2.1;
        dummy.position.set(p.x + Math.cos(a) * 0.04, p.y, p.z + Math.sin(a) * 0.04);
        dummy.rotation.set(0.18, a, 0.14);
        dummy.scale.setScalar(p.scale * (0.85 + b * 0.12));
        dummy.updateMatrix();
        im.setMatrixAt(i * 3 + b, dummy.matrix);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    root.add(im);
  }

  // Instanced wildflowers (stem + bloom)
  for (let v = 0; v < 3; v++) {
    const items = flowerBuckets[v];
    if (items.length === 0) continue;
    const stemIm = new THREE.InstancedMesh(stemGeo, stemMat, items.length);
    const bloomIm = new THREE.InstancedMesh(petalGeo, flowerMats[v], items.length);
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0.08, p.rotationY, 0.06);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      stemIm.setMatrixAt(i, dummy.matrix);
      bloomIm.setMatrixAt(i, dummy.matrix);
    }
    stemIm.instanceMatrix.needsUpdate = true;
    bloomIm.instanceMatrix.needsUpdate = true;
    stemIm.computeBoundingSphere();
    bloomIm.computeBoundingSphere();
    root.add(stemIm, bloomIm);
  }

  // Boulders & shallow water rocks
  for (let i = 0; i < boulderItems.length; i++) {
    const p = boulderItems[i];
    const geo = boulderGeos[p.variant % boulderGeos.length];
    const m = new THREE.Mesh(geo, i % 2 === 0 ? rockMat : rockWarmMat);
    m.position.set(p.x, p.y, p.z);
    m.rotation.y = p.rotationY;
    m.scale.setScalar(p.scale);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }

  // =========================================================================
  // 6. PUFFY ROUNDED LOW-POLY CLOUDS (#FFF9ED)
  // =========================================================================
  const cloudMat = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.cloud,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: 0.88,
  });
  const cloudPuffGeo = new THREE.IcosahedronGeometry(1.0, 1);
  disposables.push(cloudMat, cloudPuffGeo);

  const clouds: Array<{ group: THREE.Group; speed: number; baseY: number; phase: number }> = [];
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group();
    const puffOffsets: Array<[number, number, number, number, number]> = [
      [0, 0, 0, 1.35, 0.68],
      [-1.05, -0.1, 0.15, 0.95, 0.56],
      [1.05, -0.08, -0.1, 1.0, 0.58],
      [0.15, 0.35, 0.08, 0.88, 0.52],
    ];
    for (const [px, py, pz, sx, sy] of puffOffsets) {
      const puff = new THREE.Mesh(cloudPuffGeo, cloudMat);
      puff.position.set(px, py, pz);
      puff.scale.set(sx, sy, sx * 0.78);
      puff.rotation.y = rng() * Math.PI;
      cg.add(puff);
    }

    const baseY = 7.8 + rng() * 4.2;
    const laneZ = i % 2 === 0 ? -15 - rng() * 14 : 15 + rng() * 14;
    cg.position.set(-38 + rng() * 76, baseY, laneZ);
    cg.rotation.y = (rng() - 0.5) * 0.35;
    cg.scale.setScalar(0.8 + rng() * 0.55);
    root.add(cg);

    clouds.push({
      group: cg,
      speed: 0.28 + rng() * 0.36,
      baseY,
      phase: rng() * Math.PI * 2,
    });
  }

  return {
    root,
    swayingTrees,
    campfireEmbers,
    campfireLights,
    clouds,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
