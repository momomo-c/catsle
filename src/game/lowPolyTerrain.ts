import * as THREE from 'three';
import { createSeededRng, fbm2D } from './noise';
import { ISLAND_PALETTE } from './palette';

export interface LowPolyPropPlacement {
  id: string;
  kind:
    | 'tent'
    | 'campfire'
    | 'crate'
    | 'logs'
    | 'broadleaf_tree'
    | 'pine_tree'
    | 'boulder'
    | 'bush'
    | 'grass_tuft'
    | 'flower'
    | 'water_rock';
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  variant: number;
}

export interface LowPolyIslandData {
  terrainGroup: THREE.Group;
  props: LowPolyPropPlacement[];
  shoreTextureData: Uint8Array;
  shoreTextureSize: number;
  worldSpan: number;
  getHeightAt: (x: number, z: number) => number;
  dispose: () => void;
}

/**
 * Generates an organic staggered-triangle low-poly island mesh:
 * - Soft rounded rolling hills & gently sloping sandy cove beach
 * - Polygonal flat-shaded rock cliff outcrops along headlands
 * - Smoothly blended pastel grass, warm soil path, and cream sand vertex colors
 * - Surrounding rocky islets and shallow-water seabed
 */
export function buildLowPolyIsland(seed = 202604): LowPolyIslandData {
  const rng = createSeededRng(seed);

  // Organic multi-lobe island footprint (non-circular, non-square)
  const lobes = [
    { cx: -2.4, cz: -1.8, rx: 11.8, rz: 10.2, weight: 1.0 },
    { cx: 3.6, cz: 0.9, rx: 9.4, rz: 8.2, weight: 0.88 },
    { cx: -3.8, cz: 4.3, rx: 7.2, rz: 6.3, weight: 0.72 },
    { cx: -0.4, cz: -6.8, rx: 8.2, rz: 6.5, weight: 0.82 },
  ];

  const islets = [
    { cx: -16.8, cz: -7.2, rx: 2.9, rz: 2.3, maxH: 1.35 },
    { cx: 16.0, cz: -9.2, rx: 2.5, rz: 2.1, maxH: 1.05 },
    { cx: 16.5, cz: 10.5, rx: 3.1, rz: 2.6, maxH: 1.4 },
    { cx: -13.2, cz: 13.0, rx: 2.2, rz: 1.9, maxH: 0.85 },
    { cx: 2.4, cz: 17.2, rx: 2.6, rz: 2.0, maxH: 0.95 },
  ];

  const campCenter = { x: 2.0, z: 1.4 };

  const pathWaypoints: Array<[number, number]> = [
    [8.0, 5.9],
    [6.3, 4.9],
    [4.8, 3.8],
    [3.4, 2.7],
    [2.0, 1.4],
    [0.2, 0.2],
    [-1.6, -0.5],
    [-3.1, 0.5],
  ];

  const distToPath = (x: number, z: number): number => {
    let minD = Infinity;
    for (let i = 0; i < pathWaypoints.length - 1; i++) {
      const [ax, az] = pathWaypoints[i];
      const [bx, bz] = pathWaypoints[i + 1];
      const vx = bx - ax;
      const vz = bz - az;
      const wx = x - ax;
      const wz = z - az;
      const lenSq = vx * vx + vz * vz;
      const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
      const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
      if (d < minD) minD = d;
    }
    return minD;
  };

  const smoothstep = (e0: number, e1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  // Continuous terrain evaluation function (used for both mesh vertices and exact prop grounding)
  const sampleField = (wx: number, wz: number) => {
    let lobeMask = 0;
    for (const l of lobes) {
      const dx = (wx - l.cx) / l.rx;
      const dz = (wz - l.cz) / l.rz;
      const d = Math.sqrt(dx * dx + dz * dz);
      const contrib = Math.max(0, 1 - d) * l.weight;
      lobeMask = Math.max(lobeMask, contrib);
    }

    const coastNoise = (fbm2D(wx * 0.11 + 12.3, wz * 0.11 - 7.1, seed, 4) - 0.5) * 0.34;
    const hillNoise = (fbm2D(wx * 0.22 - 4.7, wz * 0.22 + 19.2, seed + 55, 3) - 0.5) * 0.16;

    // Gentle sandy cove on SE coast
    const coveDist = Math.hypot((wx - 8.4) * 0.9, (wz - 6.6) * 1.05);
    const coveCarve = Math.max(0, 1 - coveDist / 5.4) * 0.35;

    let rawLand = lobeMask + coastNoise + hillNoise * 0.65 - coveCarve;

    // Northwest rolling hill
    const nwDist = Math.hypot((wx + 4.1) / 7.5, (wz + 3.9) / 7.2);
    const nwHill = smoothstep(0.0, 1.0, Math.max(0, 1 - nwDist)) * 0.52;

    // Southern knoll
    const sDist = Math.hypot((wx + 4.6) / 4.4, (wz - 5.0) / 4.2);
    const sKnoll = smoothstep(0.0, 1.0, Math.max(0, 1 - sDist)) * 0.24;

    // Islets
    let isletRaw = -1;
    let isletMax = 0;
    for (const isl of islets) {
      const dx = (wx - isl.cx) / isl.rx;
      const dz = (wz - isl.cz) / isl.rz;
      const d = Math.sqrt(dx * dx + dz * dz);
      const n = (fbm2D(wx * 0.36, wz * 0.36, seed + 303, 2) - 0.5) * 0.28;
      const v = 1 - d + n;
      if (v > isletRaw) {
        isletRaw = v;
        isletMax = isl.maxH;
      }
    }

    let height = 0;
    let isIslet = false;

    if (isletRaw > 0.2 && rawLand < 0.08) {
      isIslet = true;
      const t = smoothstep(0.2, 0.95, isletRaw);
      height = -0.15 + t * isletMax;
    } else if (rawLand > 0.08) {
      const baseRise = smoothstep(0.08, 0.55, rawLand) * 1.95;
      const upperHills = smoothstep(0.14, 0.36, rawLand) * (nwHill * 3.1 + sKnoll * 2.2);
      height = -0.15 + baseRise + upperHills + hillNoise * 0.45;

      // Gentle flattened meadow plateau for campsite around (2.0, 1.4)
      const dCamp = Math.hypot(wx - campCenter.x, wz - campCenter.z);
      const campTargetH = 1.62;
      if (dCamp < 4.6) {
        const blend = smoothstep(2.6, 4.6, dCamp);
        height = campTargetH * (1 - blend) + height * blend;
      }

      // Gently smooth beach slope on SE cove
      if (coveDist < 6.0 && height > 0.05 && height < 1.35) {
        height *= 0.86;
      }
    } else {
      // Smooth underwater seabed drop-off
      const seaSlope = smoothstep(-0.35, 0.08, rawLand);
      const isletSlope = smoothstep(-0.2, 0.2, isletRaw);
      const combined = Math.max(seaSlope, isletSlope);
      height = -1.6 + combined * 1.45;
    }

    return { height, rawLand, isIslet, coveDist };
  };

  const getHeightAt = (wx: number, wz: number): number => sampleField(wx, wz).height;

  // Build staggered equilateral-triangle mesh covering [-27, 27]
  const worldSpan = 54;
  const cols = 88;
  const rows = 96;
  const dx = worldSpan / (cols - 1);
  const dz = worldSpan / (rows - 1);

  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);
  const heights = new Float32Array(cols * rows);
  const vertexMeta: Array<{ wx: number; wz: number; h: number; isIslet: boolean; coveDist: number }> = [];

  const cGrassLight = new THREE.Color(ISLAND_PALETTE.grassLight);
  const cGrassBase = new THREE.Color(ISLAND_PALETTE.grassBase);
  const cGrassShadow = new THREE.Color(ISLAND_PALETTE.grassShadow);
  const cSand = new THREE.Color(ISLAND_PALETTE.sand);
  const cSoil = new THREE.Color('#CFAF87');
  const cPath = new THREE.Color('#D8BC95');
  const cRock = new THREE.Color(ISLAND_PALETTE.rock);
  const cSeabed = new THREE.Color('#B5DED4');
  const tmpColor = new THREE.Color();

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (dx * 0.5);
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      let wx = -worldSpan * 0.5 + c * dx + stagger - dx * 0.25;
      let wz = -worldSpan * 0.5 + r * dz;

      // Subtle organic vertex jitter on interior vertices for natural low-poly facets
      if (r > 1 && r < rows - 2 && c > 1 && c < cols - 2) {
        const jx = (fbm2D(wx * 1.7, wz * 1.7, seed + 801, 2) - 0.5) * dx * 0.34;
        const jz = (fbm2D(wx * 1.7 + 9.2, wz * 1.7 - 4.1, seed + 901, 2) - 0.5) * dz * 0.34;
        wx += jx;
        wz += jz;
      }

      const info = sampleField(wx, wz);
      heights[idx] = info.height;
      positions[idx * 3] = wx;
      positions[idx * 3 + 1] = info.height;
      positions[idx * 3 + 2] = wz;
      vertexMeta.push({ wx, wz, h: info.height, isIslet: info.isIslet, coveDist: info.coveDist });
    }
  }

  // Build triangle indices
  const indices: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    const even = r % 2 === 0;
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = r * cols + c + 1;
      const d = (r + 1) * cols + c;
      const e = (r + 1) * cols + c + 1;

      if (even) {
        indices.push(a, d, b);
        indices.push(b, d, e);
      } else {
        indices.push(a, d, e);
        indices.push(a, e, b);
      }
    }
  }

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  terrainGeo.setIndex(indices);
  terrainGeo.computeVertexNormals();

  // Compute vertex colors using slope (from normals), elevation, path proximity, and surface variation
  const normals = terrainGeo.attributes.normal;
  for (let i = 0; i < vertexMeta.length; i++) {
    const { wx, wz, h, isIslet, coveDist } = vertexMeta[i];
    const ny = normals.getY(i); // 1.0 = flat, < 0.72 = steep cliff slope
    const slope = 1 - Math.max(0, Math.min(1, ny));
    const patchNoise = fbm2D(wx * 0.25 + 3.4, wz * 0.25 - 6.2, seed + 515, 3);
    const dPath = distToPath(wx, wz);
    const dCamp = Math.hypot(wx - campCenter.x, wz - campCenter.z);

    if (h < -0.1) {
      // Underwater pale sandy seabed
      const depthT = smoothstep(-1.4, -0.1, h);
      tmpColor.copy(cSeabed).lerp(cSand, depthT * 0.68);
    } else if (isIslet) {
      // Rocky islets with optional tiny grass crown
      if (h > 0.92 && slope < 0.28) {
        tmpColor.copy(cRock).lerp(cGrassBase, smoothstep(0.92, 1.2, h));
      } else {
        tmpColor.copy(cRock).lerp(cSand, smoothstep(0.25, -0.1, h) * 0.45);
      }
    } else if (slope > 0.22 && h > 0.25 && (wx < -2.0 || wz < -3.0 || h > 2.0)) {
      // Polygonal rock cliffs on steeper NW slopes & headlands
      const rockT = smoothstep(0.22, 0.36, slope);
      tmpColor.copy(cSoil).lerp(cRock, rockT);
    } else if (h < 0.65 || (coveDist < 7.2 && h < 1.05)) {
      // Gentle sloping sandy beach & grass-to-sand transition
      const sandEnd = coveDist < 7.2 ? 0.95 : 0.62;
      const grassStart = sandEnd + 0.32;
      if (h < sandEnd) {
        tmpColor.copy(cSand);
      } else {
        const t = smoothstep(sandEnd, grassStart, h);
        // Subtle warm soil band between sand and grass
        if (t < 0.45) {
          tmpColor.copy(cSand).lerp(cSoil, t / 0.45);
        } else {
          tmpColor.copy(cSoil).lerp(cGrassBase, (t - 0.45) / 0.55);
        }
      }
    } else {
      // Soft rolling pastel meadow grass with subtle sunny/shadow tonal variation
      if (patchNoise > 0.54) {
        tmpColor.copy(cGrassBase).lerp(cGrassLight, smoothstep(0.54, 0.82, patchNoise));
      } else {
        tmpColor.copy(cGrassShadow).lerp(cGrassBase, smoothstep(0.22, 0.54, patchNoise));
      }

      // Sunny ridge highlight on upper hills
      const highGlow = smoothstep(1.9, 3.4, h);
      tmpColor.lerp(cGrassLight, highGlow * 0.42);

      // Subtle concavity / lower-slope ambient darkening toward grassShadow
      if (slope > 0.14) {
        tmpColor.lerp(cGrassShadow, smoothstep(0.14, 0.35, slope) * 0.45);
      }
    }

    // Winding dirt path blend (smoothly fades into sand near beach & meadow at camp)
    if (h >= 0.35 && !isIslet && dPath < 0.95 && dCamp > 1.3) {
      const pathT = 1 - smoothstep(0.35, 0.95, dPath);
      tmpColor.lerp(cPath, pathT * 0.82);
    }

    // Gentle warm clearing under the campsite
    if (dCamp < 2.9 && h > 1.2) {
      const campT = 1 - smoothstep(1.2, 2.9, dCamp);
      tmpColor.lerp(cPath, campT * 0.25);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    flatShading: false,
  });

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;

  // Add polygonal flat-shaded rock cliff outcrops along the northwest headland & islet crags
  const cliffGroup = new THREE.Group();
  const cliffMat = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.rock,
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });
  const cliffGeos: THREE.BufferGeometry[] = [];

  const cliffLocations: Array<[number, number, number, number, number]> = [
    [-8.6, -4.4, 2.1, 1.5, 0.4],
    [-6.2, -6.9, 1.8, 1.35, 1.1],
    [-10.4, -1.2, 1.7, 1.2, -0.5],
    [-2.1, -8.3, 1.9, 1.4, 2.2],
    [7.4, -5.8, 1.6, 1.1, 0.8],
    [-16.8, -7.2, 1.5, 1.25, 0.3],
    [16.5, 10.5, 1.6, 1.3, 1.7],
  ];

  for (const [cx, cz, sx, sy, rot] of cliffLocations) {
    const baseH = getHeightAt(cx, cz);
    const geo = new THREE.DodecahedronGeometry(1.0, 0);
    const posAttr = geo.attributes.position;
    for (let k = 0; k < posAttr.count; k++) {
      const vx = posAttr.getX(k);
      const vy = posAttr.getY(k);
      const vz = posAttr.getZ(k);
      const n = 0.82 + fbm2D(vx * 2.1 + cx, vz * 2.1 + cz, seed + 44, 2) * 0.36;
      posAttr.setXYZ(k, vx * sx * n, vy * sy * (vy > 0 ? 0.92 : 0.65), vz * sx * 0.88 * n);
    }
    geo.computeVertexNormals();
    cliffGeos.push(geo);

    const cliffMesh = new THREE.Mesh(geo, cliffMat);
    cliffMesh.position.set(cx, baseH - 0.15, cz);
    cliffMesh.rotation.y = rot;
    cliffMesh.castShadow = true;
    cliffMesh.receiveShadow = true;
    cliffGroup.add(cliffMesh);
  }

  const terrainGroup = new THREE.Group();
  terrainGroup.add(terrainMesh, cliffGroup);

  // Generate 256x256 shoreline distance & depth DataTexture for ocean shader
  const texSize = 256;
  const shoreTextureData = new Uint8Array(texSize * texSize * 4);
  const halfSpan = worldSpan * 0.5;

  // Precompute binary land mask on 256x256 for fast exact distance transform
  const landMask = new Uint8Array(texSize * texSize);
  const sampleHeights = new Float32Array(texSize * texSize);
  for (let py = 0; py < texSize; py++) {
    for (let px = 0; px < texSize; px++) {
      const wx = (px / (texSize - 1)) * worldSpan - halfSpan;
      const wz = (py / (texSize - 1)) * worldSpan - halfSpan;
      const h = getHeightAt(wx, wz);
      const idx = py * texSize + px;
      sampleHeights[idx] = h;
      landMask[idx] = h >= 0.04 ? 1 : 0;
    }
  }

  const shoreDistGrid = new Float32Array(texSize * texSize).fill(999);
  const q = new Int32Array(texSize * texSize);
  let qTail = 0;
  for (let i = 0; i < texSize * texSize; i++) {
    if (landMask[i] === 1) {
      shoreDistGrid[i] = 0;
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
    const nextD = shoreDistGrid[cur] + 1;
    if (nextD > 64) continue;
    for (const [ox, oz] of dirs) {
      const nx = cx + ox;
      const nz = cz + oz;
      if (nx >= 0 && nx < texSize && nz >= 0 && nz < texSize) {
        const ni = nz * texSize + nx;
        if (shoreDistGrid[ni] > nextD) {
          shoreDistGrid[ni] = nextD;
          q[qTail++] = ni;
        }
      }
    }
  }

  for (let i = 0; i < texSize * texSize; i++) {
    const distWorld = shoreDistGrid[i] * cellWorld;
    const h = sampleHeights[i];
    const shoreProx = Math.max(0, Math.min(1, 1 - distWorld / 4.2));
    const depthFactor = Math.max(0, Math.min(1, (distWorld - 0.15) / 9.5 + Math.max(0, -h) * 0.25));
    const p = i * 4;
    shoreTextureData[p] = Math.round(shoreProx * 255);
    shoreTextureData[p + 1] = Math.round(depthFactor * 255);
    shoreTextureData[p + 2] = 0;
    shoreTextureData[p + 3] = 255;
  }

  // Place campsite hero objects & natural low-poly props
  const props: LowPolyPropPlacement[] = [];
  let propId = 0;

  const campY = getHeightAt(campCenter.x, campCenter.z);

  props.push({
    id: `lp-${propId++}`,
    kind: 'tent',
    x: campCenter.x - 1.15,
    y: getHeightAt(campCenter.x - 1.15, campCenter.z - 0.85),
    z: campCenter.z - 0.85,
    rotationY: Math.PI * 0.24,
    scale: 1.0,
    variant: 0,
  });

  props.push({
    id: `lp-${propId++}`,
    kind: 'campfire',
    x: campCenter.x + 0.6,
    y: campY,
    z: campCenter.z + 0.35,
    rotationY: 0.3,
    scale: 1.0,
    variant: 0,
  });

  props.push({
    id: `lp-${propId++}`,
    kind: 'crate',
    x: campCenter.x + 1.6,
    y: getHeightAt(campCenter.x + 1.6, campCenter.z - 1.05),
    z: campCenter.z - 1.05,
    rotationY: -0.45,
    scale: 0.95,
    variant: 0,
  });

  props.push({
    id: `lp-${propId++}`,
    kind: 'logs',
    x: campCenter.x - 0.35,
    y: getHeightAt(campCenter.x - 0.35, campCenter.z + 1.65),
    z: campCenter.z + 1.65,
    rotationY: 0.35,
    scale: 1.0,
    variant: 0,
  });

  props.push({
    id: `lp-${propId++}`,
    kind: 'logs',
    x: campCenter.x - 2.35,
    y: getHeightAt(campCenter.x - 2.35, campCenter.z + 0.5),
    z: campCenter.z + 0.5,
    rotationY: -0.6,
    scale: 0.9,
    variant: 1,
  });

  // Track occupied spots
  const occupied: Array<{ x: number; z: number; r: number }> = [
    { x: campCenter.x, z: campCenter.z, r: 3.3 },
  ];
  const isClear = (x: number, z: number, minR: number): boolean => {
    for (const o of occupied) {
      if (Math.hypot(x - o.x, z - o.z) < o.r + minR) return false;
    }
    return true;
  };

  // Trees on lush grassy slopes (avoid path, campsite, and sandy cove)
  for (let attempt = 0; attempt < 420; attempt++) {
    const wx = (rng() - 0.5) * 32;
    const wz = (rng() - 0.5) * 30;
    const info = sampleField(wx, wz);
    if (info.isIslet || info.height < 1.15) continue;
    if (distToPath(wx, wz) < 1.45) continue;
    if (wx > 2.2 && wz > 2.0 && info.height < 1.8) continue;
    if (!isClear(wx, wz, 1.35)) continue;

    const isPine = info.height > 2.3 ? rng() < 0.65 : rng() < 0.38;
    const scale = 0.8 + rng() * 0.52;
    props.push({
      id: `lp-${propId++}`,
      kind: isPine ? 'pine_tree' : 'broadleaf_tree',
      x: wx,
      y: info.height - 0.04,
      z: wz,
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: Math.floor(rng() * 3),
    });
    occupied.push({ x: wx, z: wz, r: 1.25 * scale });
  }

  // Boulders on rocky slopes & coastal shores
  for (let attempt = 0; attempt < 180; attempt++) {
    const wx = (rng() - 0.5) * 38;
    const wz = (rng() - 0.5) * 36;
    const info = sampleField(wx, wz);
    if (info.height < 0.12 || info.height > 3.2) continue;
    if (distToPath(wx, wz) < 1.15) continue;
    if (!isClear(wx, wz, 0.75)) continue;

    // Prefer rocky areas or shore transitions
    const isRockyArea = wx < -2 || wz < -3 || info.isIslet || info.height < 0.55;
    if (!isRockyArea && rng() > 0.25) continue;

    const scale = 0.65 + rng() * 0.7;
    props.push({
      id: `lp-${propId++}`,
      kind: 'boulder',
      x: wx,
      y: info.height - 0.12,
      z: wz,
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: Math.floor(rng() * 3),
    });
    occupied.push({ x: wx, z: wz, r: 0.72 * scale });
  }

  // Small surface-skimming / shallow water rocks near coast
  for (let attempt = 0; attempt < 90; attempt++) {
    const wx = (rng() - 0.5) * 42;
    const wz = (rng() - 0.5) * 40;
    const h = getHeightAt(wx, wz);
    if (h < -0.45 || h > 0.05) continue;
    if (!isClear(wx, wz, 0.8)) continue;

    props.push({
      id: `lp-${propId++}`,
      kind: 'water_rock',
      x: wx,
      y: 0.02,
      z: wz,
      rotationY: rng() * Math.PI * 2,
      scale: 0.7 + rng() * 0.65,
      variant: Math.floor(rng() * 3),
    });
    occupied.push({ x: wx, z: wz, r: 0.7 });
  }

  // Bushes, clustered meadow grass tufts & wildflowers
  for (let attempt = 0; attempt < 360; attempt++) {
    const wx = (rng() - 0.5) * 30;
    const wz = (rng() - 0.5) * 28;
    const info = sampleField(wx, wz);
    if (info.isIslet || info.height < 0.95) continue;
    if (distToPath(wx, wz) < 1.05) continue;
    if (Math.hypot(wx - campCenter.x, wz - campCenter.z) < 2.8) continue;

    const roll = rng();
    if (roll < 0.16 && isClear(wx, wz, 0.55)) {
      props.push({
        id: `lp-${propId++}`,
        kind: 'bush',
        x: wx,
        y: info.height - 0.04,
        z: wz,
        rotationY: rng() * Math.PI * 2,
        scale: 0.72 + rng() * 0.45,
        variant: Math.floor(rng() * 3),
      });
      occupied.push({ x: wx, z: wz, r: 0.5 });
    } else if (roll < 0.46) {
      // Cluster of 2-4 flowers
      const clusterCount = 2 + Math.floor(rng() * 3);
      const variant = Math.floor(rng() * 3);
      for (let k = 0; k < clusterCount; k++) {
        const fx = wx + (rng() - 0.5) * 0.75;
        const fz = wz + (rng() - 0.5) * 0.75;
        const fh = getHeightAt(fx, fz);
        if (fh >= 0.85) {
          props.push({
            id: `lp-${propId++}`,
            kind: 'flower',
            x: fx,
            y: fh - 0.02,
            z: fz,
            rotationY: rng() * Math.PI * 2,
            scale: 0.75 + rng() * 0.45,
            variant,
          });
        }
      }
    } else {
      // Cluster of grass blades
      const grassCount = 2 + Math.floor(rng() * 2);
      for (let k = 0; k < grassCount; k++) {
        const gx = wx + (rng() - 0.5) * 0.65;
        const gz = wz + (rng() - 0.5) * 0.65;
        const gh = getHeightAt(gx, gz);
        if (gh >= 0.85) {
          props.push({
            id: `lp-${propId++}`,
            kind: 'grass_tuft',
            x: gx,
            y: gh - 0.02,
            z: gz,
            rotationY: rng() * Math.PI * 2,
            scale: 0.75 + rng() * 0.5,
            variant: Math.floor(rng() * 3),
          });
        }
      }
    }
  }

  return {
    terrainGroup,
    props,
    shoreTextureData,
    shoreTextureSize: texSize,
    worldSpan,
    getHeightAt,
    dispose() {
      terrainGeo.dispose();
      terrainMat.dispose();
      cliffMat.dispose();
      for (const cg of cliffGeos) cg.dispose();
    },
  };
}
