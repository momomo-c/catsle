import * as THREE from 'three';
import type { CatAppearanceProfile } from './catTypes';

export interface CatRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftEar: THREE.Group;
  rightEar: THREE.Group;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  leftHappyLid: THREE.Mesh;
  rightHappyLid: THREE.Mesh;
  mouthNormal: THREE.Group;
  mouthYawn: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  tailSegments: THREE.Group[];
  clothingGroup: THREE.Group;
  accessoriesGroup: THREE.Group;
  scarfEnds: THREE.Group;
  contactShadow: THREE.Mesh;
  carryMount: THREE.Group;
  carryLog: THREE.Group;
  carryStone: THREE.Group;
  carryBasket: THREE.Group;
  carryFish: THREE.Group;
  eatSnack: THREE.Group;
  fishingRodGroup: THREE.Group;
  rodTipAnchor: THREE.Object3D;
  fishingLineMesh: THREE.Mesh;
  fishingBobber: THREE.Group;
  caughtFishMesh: THREE.Group;
  fishRippleMesh: THREE.Mesh;
  strawHatGroup: THREE.Group;
  winterScarfGroup: THREE.Group;
  leafUmbrellaGroup: THREE.Group;
  hammerGroup: THREE.Group;
  roastStickGroup: THREE.Group;
  musicNotesGroup: THREE.Group;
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
 * Evaluates sculpted chubby cat head surface point from unit sphere direction.
 * Shared by head mesh and surface-hugging tabby stripes so stripes sit flush without z-fighting.
 */
function deformHeadVertex(nx: number, ny: number, nz: number): THREE.Vector3 {
  // Wide rounded chibi head (~0.33 wide, ~0.27 tall, ~0.28 deep)
  let rx = 0.168;
  let ry = 0.132;
  let rz = 0.140;

  // Chubby outward cheek puff on lower front sides
  const cheekMask =
    Math.exp(-Math.pow((ny + 0.25) * 2.2, 2)) *
    Math.exp(-Math.pow((Math.abs(nx) - 0.68) * 2.2, 2)) *
    Math.max(0, 0.4 + nz * 0.7);
  rx += cheekMask * 0.024;
  rz += cheekMask * 0.015;

  // Softly flatten crown & gently round chin
  if (ny > 0.35) {
    ry -= (ny - 0.35) * 0.012;
  }
  if (ny < -0.5) {
    rz -= (-ny - 0.5) * 0.014;
  }

  // Slight forward muzzle fullness
  const muzzleFull =
    Math.exp(-Math.pow((ny + 0.28) * 3.0, 2)) *
    Math.exp(-Math.pow(nx * 2.6, 2)) *
    Math.max(0, nz);
  rz += muzzleFull * 0.018;

  return new THREE.Vector3(nx * rx, ny * ry, nz * rz);
}

function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 20, 15);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const v = deformHeadVertex(x / len, y / len, z / len);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a smooth curved stripe strip projected onto the sculpted head surface.
 */
function createHeadStripeGeometry(
  thetaCenter: number,
  thetaSpan: number,
  phiStart: number,
  phiEnd: number,
  thicknessOffset = 0.0032,
): THREE.BufferGeometry {
  const segU = 3;
  const segV = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const tv = iv / segV;
    const phi = THREE.MathUtils.lerp(phiStart, phiEnd, tv);
    // Taper stripe ends gently to a soft point
    const taper = Math.sin(tv * Math.PI) * 0.85 + 0.15;

    for (let iu = 0; iu <= segU; iu++) {
      const tu = iu / segU - 0.5;
      const theta = thetaCenter + tu * thetaSpan * taper;

      // Spherical direction where phi=0 is +Y (top), theta=0 is +Z (front)
      const sinPhi = Math.sin(phi);
      const nx = sinPhi * Math.sin(theta);
      const ny = Math.cos(phi);
      const nz = sinPhi * Math.cos(theta);

      const p = deformHeadVertex(nx, ny, nz);
      // Slight normal-ish outward offset so stripe sits flush on head
      p.addScaledVector(new THREE.Vector3(nx, ny, nz), thicknessOffset);
      positions.push(p.x, p.y, p.z);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a rounded triangular low-poly cat ear shell (avoiding sharp raw cones).
 */
function createRoundedEarGeometry(scale = 1.0): THREE.BufferGeometry {
  // Base 5-ring lofted ear with rounded tip and softly cupped front
  const geo = new THREE.ConeGeometry(0.056 * scale, 0.105 * scale, 10, 4);
  geo.translate(0, 0.052 * scale, 0);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const t = THREE.MathUtils.clamp(y / (0.105 * scale), 0, 1);
    // Flatten slightly front-to-back & round out silhouette
    z *= 0.56;
    x *= 1.12;

    // Softly round off the pointed apex so tip is gentle, not needle-sharp
    if (t > 0.78) {
      const tipBlend = (t - 0.78) / 0.22;
      y -= tipBlend * tipBlend * 0.014 * scale;
      x *= 1 + (1 - tipBlend) * 0.15;
    }

    // Slight forward cup concavity on front face
    if (z > 0 && t > 0.15 && t < 0.85) {
      z -= 0.008 * scale * Math.sin(t * Math.PI);
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a cute pear-shaped chubby body torso.
 */
function createChubbyTorsoGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // Taper smoothly toward shoulders (y > 0) and widen softly at belly/hips (y < 0)
    const pear = y > 0 ? 1 - y * 0.22 : 1 + Math.abs(y) * 0.08;
    const rx = 0.114 * pear;
    const ry = 0.122;
    const rz = 0.104 * pear;

    // Slight tummy roundness in front
    const belly = y < 0.15 && z > 0 ? Math.exp(-Math.pow((y + 0.22) * 2.5, 2)) * z * 0.014 : 0;

    pos.setXYZ(i, x * rx, y * ry, z * rz + belly);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates fitted low-poly overalls trousers + front bib geometry wrapping the torso.
 */
function createOverallsBottomGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, Math.PI * 0.44, Math.PI * 0.56);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const pear = y > 0 ? 1 - y * 0.22 : 1 + Math.abs(y) * 0.09;
    const rx = 0.121 * pear;
    const ry = 0.126;
    const rz = 0.111 * pear;
    const belly = z > 0 ? Math.exp(-Math.pow((y + 0.22) * 2.5, 2)) * z * 0.015 : 0;
    pos.setXYZ(i, x * rx, y * ry, z * rz + belly);
  }
  geo.computeVertexNormals();
  return geo;
}

function createCurvedTubeGeometry(
  points: THREE.Vector3[],
  radius: number,
  tubularSegments = 10,
  radialSegments = 7,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
}

export function buildCatModel(profile: CatAppearanceProfile): CatRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Matte pastel materials aligned with PixelRenderPipeline
  const furMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.baseFur,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.stripeFur,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const creamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.creamFur,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const innerEarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.innerEar,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  const pawPadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.pawPad,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  const noseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.nose,
      roughness: 0.82,
      metalness: 0.0,
    }),
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.eye,
      roughness: 0.55,
      metalness: 0.0,
    }),
  );
  const highlightMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: profile.colors.eyeHighlight,
    }),
  );
  const blushMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.blush,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.58,
    }),
  );
  const whiskerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.whisker,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  const overallsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.outfitPrimary,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const overallsPocketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.outfitSecondary,
      roughness: 0.93,
      metalness: 0.0,
    }),
  );
  const buttonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.button,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  const scarfMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.colors.scarf,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  const root = new THREE.Group();
  root.scale.setScalar(profile.scale);

  // Soft contact shadow grounded under paws
  const shadowTex = createContactShadowTexture();
  disposables.push(shadowTex);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );
  const shadowGeo = trackGeo(new THREE.CircleGeometry(0.24, 16));
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.022;
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  // Main upper body pivot (centered around hip/waist height y = 0.21)
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.21, 0);
  root.add(bodyGroup);

  const torsoGroup = new THREE.Group();
  bodyGroup.add(torsoGroup);

  // =========================================================================
  // 1. CHUBBY TORSO + CREAM CHEST + CLOTHING (OVERALLS + RED SCARF)
  // =========================================================================
  const torsoGeo = trackGeo(createChubbyTorsoGeometry());
  const torsoMesh = new THREE.Mesh(torsoGeo, furMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Cream chest fur patch visible above overalls bib
  const chestGeo = trackGeo(new THREE.SphereGeometry(0.068, 12, 10));
  chestGeo.scale(1.0, 0.95, 0.55);
  const chestMesh = new THREE.Mesh(chestGeo, creamMat);
  chestMesh.position.set(0, 0.048, 0.066);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  torsoGroup.add(chestMesh);

  // Overalls clothing group
  const clothingGroup = new THREE.Group();
  torsoGroup.add(clothingGroup);

  if (profile.outfitStyle === 'overalls') {
    const overallsBottomGeo = trackGeo(createOverallsBottomGeometry());
    const overallsBottom = new THREE.Mesh(overallsBottomGeo, overallsMat);
    overallsBottom.castShadow = true;
    overallsBottom.receiveShadow = true;
    clothingGroup.add(overallsBottom);

    // Front bib curved slightly over belly/chest
    const bibGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.108, 0.095, 10, 1, false, -Math.PI * 0.26, Math.PI * 0.52));
    const bibMesh = new THREE.Mesh(bibGeo, overallsMat);
    bibMesh.position.set(0, 0.036, 0.015);
    bibMesh.castShadow = true;
    bibMesh.receiveShadow = true;
    clothingGroup.add(bibMesh);

    // Rounded front pocket on overalls bib
    const pocketSphere = trackGeo(new THREE.SphereGeometry(0.036, 10, 8));
    pocketSphere.scale(1.05, 0.78, 0.38);
    const pocketMesh = new THREE.Mesh(pocketSphere, overallsPocketMat);
    pocketMesh.position.set(0, 0.022, 0.104);
    pocketMesh.castShadow = true;
    clothingGroup.add(pocketMesh);

    // Small pocket trim ridge
    const pocketTrim = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.005, 0.044, 4, 6)),
      overallsMat,
    );
    pocketTrim.rotation.z = Math.PI / 2;
    pocketTrim.position.set(0, 0.042, 0.109);
    clothingGroup.add(pocketTrim);

    // Shoulder straps (left and right arching cleanly over shoulders)
    const strapPointsL = [
      new THREE.Vector3(0.046, 0.072, 0.084),
      new THREE.Vector3(0.056, 0.118, 0.032),
      new THREE.Vector3(0.052, 0.112, -0.045),
      new THREE.Vector3(0.042, 0.015, -0.092),
    ];
    const strapPointsR = strapPointsL.map((p) => new THREE.Vector3(-p.x, p.y, p.z));
    const strapGeoL = trackGeo(createCurvedTubeGeometry(strapPointsL, 0.013, 10, 6));
    const strapGeoR = trackGeo(createCurvedTubeGeometry(strapPointsR, 0.013, 10, 6));
    const strapL = new THREE.Mesh(strapGeoL, overallsMat);
    const strapR = new THREE.Mesh(strapGeoR, overallsMat);
    strapL.castShadow = true;
    strapR.castShadow = true;
    clothingGroup.add(strapL, strapR);

    // Two small wooden buttons at front strap junctions
    const btnGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.009, 10));
    btnGeo.rotateX(Math.PI / 2);
    const btnL = new THREE.Mesh(btnGeo, buttonMat);
    btnL.position.set(0.046, 0.072, 0.094);
    btnL.rotation.y = 0.25;
    const btnR = new THREE.Mesh(btnGeo, buttonMat);
    btnR.position.set(-0.046, 0.072, 0.094);
    btnR.rotation.y = -0.25;
    clothingGroup.add(btnL, btnR);
  }

  // Red Scarf accessory around short neck + trailing ends
  const accessoriesGroup = new THREE.Group();
  torsoGroup.add(accessoriesGroup);

  const scarfCollarGeo = trackGeo(new THREE.TorusGeometry(0.074, 0.022, 8, 16));
  scarfCollarGeo.rotateX(Math.PI / 2 + 0.12);
  const scarfCollar = new THREE.Mesh(scarfCollarGeo, scarfMat);
  scarfCollar.position.set(0, 0.115, 0.008);
  scarfCollar.castShadow = true;
  scarfCollar.receiveShadow = true;
  accessoriesGroup.add(scarfCollar);

  const scarfEnds = new THREE.Group();
  scarfEnds.position.set(0.026, 0.108, 0.078);
  accessoriesGroup.add(scarfEnds);

  const end1Geo = trackGeo(new THREE.ConeGeometry(0.022, 0.068, 7));
  end1Geo.scale(1.0, 1.0, 0.42);
  end1Geo.translate(0, -0.032, 0);
  const scarfEnd1 = new THREE.Mesh(end1Geo, scarfMat);
  scarfEnd1.rotation.set(-0.24, 0.1, 0.28);
  scarfEnd1.castShadow = true;

  const end2Geo = trackGeo(new THREE.ConeGeometry(0.018, 0.052, 7));
  end2Geo.scale(1.0, 1.0, 0.42);
  end2Geo.translate(0, -0.024, 0);
  const scarfEnd2 = new THREE.Mesh(end2Geo, scarfMat);
  scarfEnd2.position.set(-0.015, 0.004, -0.004);
  scarfEnd2.rotation.set(-0.18, -0.1, -0.18);
  scarfEnd2.castShadow = true;

  const knotGeo = trackGeo(new THREE.SphereGeometry(0.022, 8, 7));
  knotGeo.scale(1.1, 0.9, 0.78);
  const scarfKnot = new THREE.Mesh(knotGeo, scarfMat);
  scarfEnds.add(scarfKnot, scarfEnd1, scarfEnd2);

  // =========================================================================
  // 2. HEAD (~50% OF TOTAL HEIGHT), EARS, FACE DETAILS & TABBY STRIPES
  // =========================================================================
  const headGroup = new THREE.Group();
  // Head center at local y = 0.232 above bodyGroup (world y ≈ 0.442; top of ears ≈ 0.66)
  headGroup.position.set(0, 0.232, 0.008);
  bodyGroup.add(headGroup);

  const headGeo = trackGeo(createSculptedHeadGeometry());
  const headMesh = new THREE.Mesh(headGeo, furMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Cream muzzle puffs (':3' cat mouth pads) + cream chin
  const muzzleGeo = trackGeo(new THREE.SphereGeometry(0.044, 12, 10));
  muzzleGeo.scale(1.08, 0.86, 0.78);
  const muzzleL = new THREE.Mesh(muzzleGeo, creamMat);
  muzzleL.position.set(0.026, -0.042, 0.125);
  const muzzleR = new THREE.Mesh(muzzleGeo, creamMat);
  muzzleR.position.set(-0.026, -0.042, 0.125);

  const chinGeo = trackGeo(new THREE.SphereGeometry(0.048, 12, 10));
  chinGeo.scale(1.18, 0.64, 0.76);
  const chinMesh = new THREE.Mesh(chinGeo, creamMat);
  chinMesh.position.set(0, -0.082, 0.098);
  headGroup.add(muzzleL, muzzleR, chinMesh);

  // Forehead tabby stripes (3) + cheek tabby stripes (2 per side)
  if (profile.pattern === 'tabby') {
    const foreheadCenter = new THREE.Mesh(
      trackGeo(createHeadStripeGeometry(0, 0.16, 0.14, 0.62)),
      stripeMat,
    );
    const foreheadLeft = new THREE.Mesh(
      trackGeo(createHeadStripeGeometry(0.24, 0.13, 0.20, 0.60)),
      stripeMat,
    );
    const foreheadRight = new THREE.Mesh(
      trackGeo(createHeadStripeGeometry(-0.24, 0.13, 0.20, 0.60)),
      stripeMat,
    );
    // Cheek stripes (short horizontal/angled stripes on left & right chubby cheeks)
    const cheekL1 = new THREE.Mesh(
      trackGeo(createHeadStripeGeometry(1.18, 0.12, 1.48, 1.72)),
      stripeMat,
    );
    const cheekL2 = new THREE.Mesh(
      trackGeo(createHeadStripeGeometry(1.12, 0.11, 1.78, 2.0)),
      stripeMat,
    );
    const cheekR1 = new THREE.Mesh(
      trackGeo(createHeadStripeGeometry(-1.18, 0.12, 1.48, 1.72)),
      stripeMat,
    );
    const cheekR2 = new THREE.Mesh(
      trackGeo(createHeadStripeGeometry(-1.12, 0.11, 1.78, 2.0)),
      stripeMat,
    );
    headGroup.add(
      foreheadCenter,
      foreheadLeft,
      foreheadRight,
      cheekL1,
      cheekL2,
      cheekR1,
      cheekR2,
    );
  }

  // Ears (left & right articulated independently)
  const buildEar = (side: 1 | -1): THREE.Group => {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.105, 0.102, 0.005);
    earPivot.rotation.set(0.14, side * -0.18, side * -0.34);

    const outerGeo = trackGeo(createRoundedEarGeometry(1.0));
    const outerMesh = new THREE.Mesh(outerGeo, furMat);
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;

    const innerGeo = trackGeo(createRoundedEarGeometry(0.66));
    const innerMesh = new THREE.Mesh(innerGeo, innerEarMat);
    innerMesh.position.set(0, 0.012, 0.019);

    earPivot.add(outerMesh, innerMesh);
    return earPivot;
  };

  const leftEar = buildEar(1);
  const rightEar = buildEar(-1);
  headGroup.add(leftEar, rightEar);

  // Eyes + white highlights + blinking eyelids + happy squinted lids
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.024, 12, 10));
  eyeGeo.scale(0.84, 1.18, 0.52);

  const highlightGeo = trackGeo(new THREE.SphereGeometry(0.0075, 8, 8));
  highlightGeo.scale(1.0, 1.0, 0.5);

  const eyelidGeo = trackGeo(new THREE.SphereGeometry(0.0275, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.54));
  eyelidGeo.scale(0.92, 1.2, 0.62);

  const happyLidGeo = trackGeo(
    createCurvedTubeGeometry(
      [
        new THREE.Vector3(-0.02, -0.004, 0),
        new THREE.Vector3(0, 0.01, 0.004),
        new THREE.Vector3(0.02, -0.004, 0),
      ],
      0.0045,
      8,
      6,
    ),
  );

  const buildEye = (side: 1 | -1) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.068, 0.005, 0.132);
    eyeGroup.rotation.y = side * 0.28;

    const pupil = new THREE.Mesh(eyeGeo, eyeMat);
    const hl = new THREE.Mesh(highlightGeo, highlightMat);
    hl.position.set(-0.006 * side, 0.009, 0.011);

    const eyelid = new THREE.Mesh(eyelidGeo, furMat);
    eyelid.position.set(0, 0.001, 0.001);
    // At rest, tilted back/open; rotates forward (+X) to close
    eyelid.rotation.x = -Math.PI * 0.52;

    const happyLid = new THREE.Mesh(happyLidGeo, eyeMat);
    happyLid.position.set(0, 0.002, 0.01);
    happyLid.visible = false;

    eyeGroup.add(pupil, hl, eyelid, happyLid);
    return { eyeGroup, eyelid, happyLid };
  };

  const eyeL = buildEye(1);
  const eyeR = buildEye(-1);
  headGroup.add(eyeL.eyeGroup, eyeR.eyeGroup);

  // Small pink triangular nose
  const noseGeo = trackGeo(new THREE.ConeGeometry(0.015, 0.014, 3));
  noseGeo.rotateX(Math.PI); // point down
  noseGeo.rotateY(Math.PI);
  noseGeo.scale(1.15, 0.82, 0.55);
  const noseMesh = new THREE.Mesh(noseGeo, noseMat);
  noseMesh.position.set(0, -0.022, 0.156);
  headGroup.add(noseMesh);

  // Cute ω cat mouth
  const mouthNormal = new THREE.Group();
  mouthNormal.position.set(0, -0.044, 0.154);
  const mouthLoopL = new THREE.Mesh(
    trackGeo(
      createCurvedTubeGeometry(
        [
          new THREE.Vector3(0, 0.004, 0.002),
          new THREE.Vector3(0.01, -0.006, 0.003),
          new THREE.Vector3(0.022, 0.001, -0.005),
        ],
        0.0034,
        8,
        5,
      ),
    ),
    eyeMat,
  );
  const mouthLoopR = new THREE.Mesh(
    trackGeo(
      createCurvedTubeGeometry(
        [
          new THREE.Vector3(0, 0.004, 0.002),
          new THREE.Vector3(-0.01, -0.006, 0.003),
          new THREE.Vector3(-0.022, 0.001, -0.005),
        ],
        0.0034,
        8,
        5,
      ),
    ),
    eyeMat,
  );
  mouthNormal.add(mouthLoopL, mouthLoopR);
  headGroup.add(mouthNormal);

  // Yawn mouth (hidden unless yawning during stretch)
  const mouthYawnGeo = trackGeo(new THREE.SphereGeometry(0.018, 10, 8));
  mouthYawnGeo.scale(0.95, 1.25, 0.5);
  const mouthYawn = new THREE.Mesh(mouthYawnGeo, noseMat);
  mouthYawn.position.set(0, -0.056, 0.148);
  mouthYawn.visible = false;
  headGroup.add(mouthYawn);

  // Subtle pink cheek blush ovals
  const blushGeo = trackGeo(new THREE.SphereGeometry(0.024, 10, 8));
  blushGeo.scale(1.25, 0.72, 0.25);
  const blushL = new THREE.Mesh(blushGeo, blushMat);
  blushL.position.set(0.095, -0.032, 0.115);
  blushL.rotation.y = 0.55;
  const blushR = new THREE.Mesh(blushGeo, blushMat);
  blushR.position.set(-0.095, -0.032, 0.115);
  blushR.rotation.y = -0.55;
  headGroup.add(blushL, blushR);

  // Short cute whiskers on both cheeks (2 per side)
  const addWhiskers = (side: 1 | -1) => {
    const w1 = new THREE.Mesh(
      trackGeo(
        createCurvedTubeGeometry(
          [
            new THREE.Vector3(side * 0.068, -0.036, 0.128),
            new THREE.Vector3(side * 0.12, -0.033, 0.118),
            new THREE.Vector3(side * 0.158, -0.038, 0.102),
          ],
          0.003,
          6,
          5,
        ),
      ),
      whiskerMat,
    );
    const w2 = new THREE.Mesh(
      trackGeo(
        createCurvedTubeGeometry(
          [
            new THREE.Vector3(side * 0.068, -0.05, 0.124),
            new THREE.Vector3(side * 0.118, -0.056, 0.112),
            new THREE.Vector3(side * 0.152, -0.068, 0.095),
          ],
          0.003,
          6,
          5,
        ),
      ),
      whiskerMat,
    );
    headGroup.add(w1, w2);
  };
  addWhiskers(1);
  addWhiskers(-1);

  // =========================================================================
  // 3. SHORT CHUBBY ARMS WITH CREAM PAW TIPS & PINK JELLY BEAN PADS
  // =========================================================================
  const buildArm = (side: 1 | -1): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.105, 0.066, 0.012);

    const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.027, 0.055, 6, 10));
    const upperArm = new THREE.Mesh(upperArmGeo, furMat);
    upperArm.position.set(0, -0.042, 0);
    upperArm.castShadow = true;
    upperArm.receiveShadow = true;

    const pawTipGeo = trackGeo(new THREE.SphereGeometry(0.031, 10, 8));
    pawTipGeo.scale(0.98, 0.88, 1.05);
    const pawTip = new THREE.Mesh(pawTipGeo, creamMat);
    pawTip.position.set(0, -0.082, 0.004);
    pawTip.castShadow = true;

    // Pink paw-pad jelly beans on inner/bottom surface of front paw
    const mainPad = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.013, 8, 6)),
      pawPadMat,
    );
    mainPad.scale.set(1.0, 0.45, 0.9);
    mainPad.position.set(0, -0.103, 0.003);

    const beanGeo = trackGeo(new THREE.SphereGeometry(0.0055, 6, 5));
    beanGeo.scale(1.0, 0.55, 1.0);
    const bean1 = new THREE.Mesh(beanGeo, pawPadMat);
    bean1.position.set(-0.011, -0.101, 0.016);
    const bean2 = new THREE.Mesh(beanGeo, pawPadMat);
    bean2.position.set(0, -0.101, 0.019);
    const bean3 = new THREE.Mesh(beanGeo, pawPadMat);
    bean3.position.set(0.011, -0.101, 0.016);

    armPivot.add(upperArm, pawTip, mainPad, bean1, bean2, bean3);
    return armPivot;
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);
  bodyGroup.add(leftArm, rightArm);

  // =========================================================================
  // 4. SHORT CHUBBY BARE LEGS & CREAM PAWS (NO SHOES)
  // =========================================================================
  const buildLeg = (side: 1 | -1): THREE.Group => {
    const legPivot = new THREE.Group();
    // Hip pivot at y = -0.105 relative to bodyGroup (bodyGroup at 0.21 -> foot sole lands at y = 0.0)
    legPivot.position.set(side * 0.056, -0.105, 0.006);

    const thighGeo = trackGeo(new THREE.CapsuleGeometry(0.032, 0.038, 6, 10));
    const thigh = new THREE.Mesh(thighGeo, furMat);
    thigh.position.set(0, -0.035, 0);
    thigh.castShadow = true;
    thigh.receiveShadow = true;

    const footGeo = trackGeo(new THREE.SphereGeometry(0.036, 12, 9));
    footGeo.scale(0.95, 0.76, 1.24);
    const foot = new THREE.Mesh(footGeo, creamMat);
    foot.position.set(0, -0.078, 0.014);
    foot.castShadow = true;
    foot.receiveShadow = true;

    legPivot.add(thigh, foot);
    return legPivot;
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);
  bodyGroup.add(leftLeg, rightLeg);

  // =========================================================================
  // 5. MULTI-JOINT TABBY TAIL WITH STRIPES & CREAM TIP
  // =========================================================================
  const tailSegments: THREE.Group[] = [];
  const segSpecs: Array<{ len: number; r0: number; r1: number; mat: THREE.Material }> = [
    { len: 0.068, r0: 0.025, r1: 0.026, mat: furMat },
    { len: 0.068, r0: 0.026, r1: 0.027, mat: stripeMat },
    { len: 0.066, r0: 0.027, r1: 0.024, mat: furMat },
    { len: 0.060, r0: 0.024, r1: 0.018, mat: creamMat },
  ];

  let parentTailNode: THREE.Object3D = bodyGroup;
  for (let i = 0; i < segSpecs.length; i++) {
    const spec = segSpecs[i];
    const segGroup = new THREE.Group();
    if (i === 0) {
      segGroup.position.set(0, -0.062, -0.095);
    } else {
      segGroup.position.set(0, 0, -segSpecs[i - 1].len * 0.9);
    }

    // Tapered capsule/cylinder rotated along -Z
    const segGeo = trackGeo(new THREE.CylinderGeometry(spec.r1, spec.r0, spec.len, 9, 1));
    segGeo.rotateX(-Math.PI / 2);
    segGeo.translate(0, 0, -spec.len * 0.45);
    const segMesh = new THREE.Mesh(segGeo, spec.mat);
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    segGroup.add(segMesh);

    if (i === segSpecs.length - 1) {
      const tipCap = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.r1 * 1.05, 9, 8)),
        creamMat,
      );
      tipCap.position.set(0, 0, -spec.len * 0.92);
      tipCap.castShadow = true;
      segGroup.add(tipCap);
    } else {
      // Soft rounded joint sphere so bending leaves zero gaps
      const jointCap = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.r1 * 0.98, 8, 7)),
        spec.mat,
      );
      jointCap.position.set(0, 0, -spec.len * 0.9);
      segGroup.add(jointCap);
    }

    parentTailNode.add(segGroup);
    tailSegments.push(segGroup);
    parentTailNode = segGroup;
  }

  // =========================================================================
  // 6. CARRIED RESOURCE PROPS & FISHING GEAR (toggled cleanly by state)
  // =========================================================================
  const carryMount = new THREE.Group();
  carryMount.position.set(0, -0.015, 0.148);
  bodyGroup.add(carryMount);

  const propWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#B68B68', roughness: 0.93, metalness: 0 }),
  );
  const propWoodEndMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#E7CFA8', roughness: 0.92, metalness: 0 }),
  );
  const propStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#BCB9AE',
      roughness: 0.95,
      metalness: 0,
      flatShading: true,
    }),
  );
  const propBasketMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#DFBD90', roughness: 0.94, metalness: 0 }),
  );
  const propBerryMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#F09480', roughness: 0.84, metalness: 0 }),
  );
  const propFishMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#8BBED6', roughness: 0.78, metalness: 0 }),
  );
  const propLineMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#FFF7E8' }),
  );
  const propBobberRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#D87566', roughness: 0.85, metalness: 0 }),
  );
  const propRippleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#FFFDF5',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // 6a. Carried small log
  const carryLog = new THREE.Group();
  const cLogGeo = trackGeo(new THREE.CylinderGeometry(0.044, 0.042, 0.28, 7));
  cLogGeo.rotateZ(Math.PI / 2);
  const cLogCapGeo = trackGeo(new THREE.CircleGeometry(0.036, 7));
  const cLogMesh = new THREE.Mesh(cLogGeo, propWoodMat);
  cLogMesh.castShadow = true;
  const cCapL = new THREE.Mesh(cLogCapGeo, propWoodEndMat);
  cCapL.position.x = -0.142;
  cCapL.rotation.y = -Math.PI / 2;
  const cCapR = new THREE.Mesh(cLogCapGeo, propWoodEndMat);
  cCapR.position.x = 0.142;
  cCapR.rotation.y = Math.PI / 2;
  carryLog.add(cLogMesh, cCapL, cCapR);
  carryLog.visible = false;
  carryMount.add(carryLog);

  // 6b. Carried chunky stone
  const carryStone = new THREE.Group();
  const cStoneGeo = trackGeo(new THREE.DodecahedronGeometry(0.088, 0));
  cStoneGeo.scale(1.12, 0.86, 0.96);
  const cStoneMesh = new THREE.Mesh(cStoneGeo, propStoneMat);
  cStoneMesh.castShadow = true;
  carryStone.position.set(0, -0.01, 0.01);
  carryStone.add(cStoneMesh);
  carryStone.visible = false;
  carryMount.add(carryStone);

  // 6c. Carried berry basket
  const carryBasket = new THREE.Group();
  const cBasketGeo = trackGeo(new THREE.CylinderGeometry(0.082, 0.062, 0.082, 9));
  const cBasketBody = new THREE.Mesh(cBasketGeo, propBasketMat);
  cBasketBody.castShadow = true;
  const cHandleGeo = trackGeo(new THREE.TorusGeometry(0.072, 0.009, 5, 10, Math.PI));
  const cHandle = new THREE.Mesh(cHandleGeo, propWoodMat);
  cHandle.position.y = 0.038;
  const cBerryGeo = trackGeo(new THREE.IcosahedronGeometry(0.024, 1));
  const cBerries: Array<[number, number, number]> = [
    [-0.025, 0.044, 0.015],
    [0.024, 0.044, -0.012],
    [0, 0.052, 0.02],
    [-0.015, 0.052, -0.02],
  ];
  carryBasket.add(cBasketBody, cHandle);
  for (const [bx, by, bz] of cBerries) {
    const bm = new THREE.Mesh(cBerryGeo, propBerryMat);
    bm.position.set(bx, by, bz);
    carryBasket.add(bm);
  }
  carryBasket.position.set(0, -0.02, 0.015);
  carryBasket.visible = false;
  carryMount.add(carryBasket);

  // 6d. Carried fish & eating snack
  const buildFishMesh = (scale = 1.0): THREE.Group => {
    const fg = new THREE.Group();
    const fBodyGeo = trackGeo(new THREE.SphereGeometry(0.036 * scale, 8, 6));
    fBodyGeo.scale(1.65, 0.6, 0.78);
    const fTailGeo = trackGeo(new THREE.ConeGeometry(0.026 * scale, 0.036 * scale, 4));
    fTailGeo.rotateZ(-Math.PI / 2);
    const fBody = new THREE.Mesh(fBodyGeo, propFishMat);
    fBody.castShadow = true;
    const fTail = new THREE.Mesh(fTailGeo, propFishMat);
    fTail.position.x = -0.058 * scale;
    fg.add(fBody, fTail);
    return fg;
  };

  const carryFish = buildFishMesh(1.05);
  carryFish.rotation.y = 0.3;
  carryFish.visible = false;
  carryMount.add(carryFish);

  const eatSnack = new THREE.Group();
  const snackFish = buildFishMesh(0.85);
  eatSnack.add(snackFish);
  eatSnack.position.set(0, 0.01, -0.015);
  eatSnack.visible = false;
  carryMount.add(eatSnack);

  // 6e. Wooden fishing rod attached to right paw + root-anchored line/bobber/caught fish
  const fishingRodGroup = new THREE.Group();
  fishingRodGroup.position.set(0, -0.088, 0.014);
  const rodGeo = trackGeo(
    createCurvedTubeGeometry(
      [
        new THREE.Vector3(0, 0, -0.04),
        new THREE.Vector3(0, 0.06, 0.2),
        new THREE.Vector3(0, 0.14, 0.44),
        new THREE.Vector3(0, 0.18, 0.62),
      ],
      0.0085,
      8,
      6,
    ),
  );
  const rodMesh = new THREE.Mesh(rodGeo, propWoodMat);
  rodMesh.castShadow = true;
  const rodTipAnchor = new THREE.Object3D();
  rodTipAnchor.position.set(0, 0.18, 0.62);
  fishingRodGroup.add(rodMesh, rodTipAnchor);
  fishingRodGroup.visible = false;
  rightArm.add(fishingRodGroup);

  const lineGeo = trackGeo(new THREE.CylinderGeometry(0.003, 0.003, 1.0, 4));
  const fishingLineMesh = new THREE.Mesh(lineGeo, propLineMat);
  fishingLineMesh.visible = false;
  root.add(fishingLineMesh);

  const fishingBobber = new THREE.Group();
  const bobberTop = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.022, 8, 6)),
    propBobberRedMat,
  );
  bobberTop.position.y = 0.006;
  const bobberBot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.02, 8, 6)),
    creamMat,
  );
  bobberBot.position.y = -0.008;
  fishingBobber.add(bobberTop, bobberBot);
  fishingBobber.visible = false;
  root.add(fishingBobber);

  const caughtFishMesh = buildFishMesh(1.0);
  caughtFishMesh.rotation.z = Math.PI / 2;
  caughtFishMesh.visible = false;
  root.add(caughtFishMesh);

  const fishRippleMesh = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.055, 0.082, 12)),
    propRippleMat,
  );
  fishRippleMesh.rotation.x = -Math.PI / 2;
  fishRippleMesh.visible = false;
  root.add(fishRippleMesh);

  // =========================================================================
  // 7. SEASONAL ACCESSORIES & WEATHER / EVENT PROPS
  // =========================================================================
  // 7a. Summer Straw Hat (tucked gently between cat's ears on crown)
  const strawHatGroup = new THREE.Group();
  strawHatGroup.position.set(0, 0.125, 0.008);
  const strawMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#F3DBA2', roughness: 0.94, metalness: 0 }),
  );
  const hatRibbonMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#E88C7D', roughness: 0.9, metalness: 0 }),
  );
  const hatBrimGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.16, 0.016, 14));
  const hatBrim = new THREE.Mesh(hatBrimGeo, strawMat);
  hatBrim.castShadow = true;
  const hatCrownGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.082, 0.062, 12));
  const hatCrown = new THREE.Mesh(hatCrownGeo, strawMat);
  hatCrown.position.y = 0.036;
  hatCrown.castShadow = true;
  const hatRibbonGeo = trackGeo(new THREE.CylinderGeometry(0.083, 0.085, 0.018, 12));
  const hatRibbon = new THREE.Mesh(hatRibbonGeo, hatRibbonMat);
  hatRibbon.position.y = 0.018;
  strawHatGroup.add(hatBrim, hatCrown, hatRibbon);
  strawHatGroup.visible = false;
  headGroup.add(strawHatGroup);

  // 7b. Winter Cozy Fluffy Muffler Scarf (warm cream & coral knit)
  const winterScarfGroup = new THREE.Group();
  const winterCreamMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#FFF4E2', roughness: 0.96, metalness: 0 }),
  );
  const wCollarGeo = trackGeo(new THREE.TorusGeometry(0.082, 0.03, 9, 16));
  wCollarGeo.rotateX(Math.PI / 2 + 0.12);
  const wCollar = new THREE.Mesh(wCollarGeo, winterCreamMat);
  wCollar.position.set(0, 0.112, 0.008);
  wCollar.castShadow = true;
  const wStripeGeo = trackGeo(new THREE.TorusGeometry(0.084, 0.016, 6, 14, Math.PI * 0.7));
  wStripeGeo.rotateX(Math.PI / 2 + 0.12);
  const wStripe = new THREE.Mesh(wStripeGeo, scarfMat);
  wStripe.position.set(0, 0.114, 0.014);
  const wTailGeo = trackGeo(new THREE.CapsuleGeometry(0.022, 0.068, 4, 7));
  const wTailL = new THREE.Mesh(wTailGeo, winterCreamMat);
  wTailL.position.set(0.034, 0.072, 0.082);
  wTailL.rotation.set(-0.22, 0, 0.18);
  wTailL.castShadow = true;
  const wTailR = new THREE.Mesh(wTailGeo, scarfMat);
  wTailR.position.set(0.012, 0.064, 0.088);
  wTailR.rotation.set(-0.18, 0, -0.14);
  wTailR.castShadow = true;
  winterScarfGroup.add(wCollar, wStripe, wTailL, wTailR);
  winterScarfGroup.visible = false;
  torsoGroup.add(winterScarfGroup);

  // 7c. Rain Green Leaf Umbrella (attached to rightArm; x-rot cancels raised arm angle)
  const leafUmbrellaGroup = new THREE.Group();
  leafUmbrellaGroup.position.set(0, -0.085, 0.01);
  leafUmbrellaGroup.rotation.x = 2.65;
  const leafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#7EC479',
      roughness: 0.88,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  const leafVeinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#AEDEA2', roughness: 0.9, metalness: 0 }),
  );
  const uStemGeo = trackGeo(
    createCurvedTubeGeometry(
      [
        new THREE.Vector3(0, -0.02, 0),
        new THREE.Vector3(0.01, 0.22, -0.02),
        new THREE.Vector3(-0.02, 0.44, -0.04),
      ],
      0.011,
      8,
      6,
    ),
  );
  const uStem = new THREE.Mesh(uStemGeo, leafVeinMat);
  const uCanopyGeo = trackGeo(
    new THREE.SphereGeometry(0.32, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.42),
  );
  uCanopyGeo.scale(1.08, 0.56, 1.18);
  const uCanopy = new THREE.Mesh(uCanopyGeo, leafMat);
  uCanopy.position.set(-0.04, 0.34, -0.04);
  uCanopy.castShadow = true;
  leafUmbrellaGroup.add(uStem, uCanopy);
  leafUmbrellaGroup.visible = false;
  rightArm.add(leafUmbrellaGroup);

  // 7d. Construction Wooden Hammer / Mallet (attached to rightArm)
  const hammerGroup = new THREE.Group();
  hammerGroup.position.set(0, -0.086, 0.016);
  hammerGroup.rotation.x = Math.PI / 2;
  const hHandle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.011, 0.013, 0.22, 6)),
    propWoodMat,
  );
  hHandle.position.y = 0.09;
  const hHead = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.11, 8)),
    propWoodEndMat,
  );
  hHead.rotation.z = Math.PI / 2;
  hHead.position.y = 0.2;
  hHead.castShadow = true;
  hammerGroup.add(hHandle, hHead);
  hammerGroup.visible = false;
  rightArm.add(hammerGroup);

  // 7e. Campfire Fish Roast Skewer (attached to rightArm)
  const roastStickGroup = new THREE.Group();
  roastStickGroup.position.set(0, -0.085, 0.016);
  roastStickGroup.rotation.x = Math.PI / 2 - 0.25;
  const skewer = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.006, 0.008, 0.34, 5)),
    propWoodMat,
  );
  skewer.position.y = 0.15;
  const roastFish = buildFishMesh(0.82);
  roastFish.position.set(0, 0.3, 0);
  roastFish.rotation.z = Math.PI / 2;
  roastStickGroup.add(skewer, roastFish);
  roastStickGroup.visible = false;
  rightArm.add(roastStickGroup);

  // 7f. Floating Music Notes for Cat Concert / Festival
  const musicNotesGroup = new THREE.Group();
  musicNotesGroup.position.set(0.16, 0.2, 0.04);
  const noteMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#FCE09B' }),
  );
  const noteAltMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#F6A9A0' }),
  );
  const noteHeadGeo = trackGeo(new THREE.SphereGeometry(0.022, 7, 6));
  const noteStemGeo = trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.068, 5));
  const n1 = new THREE.Group();
  const n1Head = new THREE.Mesh(noteHeadGeo, noteMat);
  const n1Stem = new THREE.Mesh(noteStemGeo, noteMat);
  n1Stem.position.set(0.016, 0.032, 0);
  n1.add(n1Head, n1Stem);
  const n2 = new THREE.Group();
  n2.position.set(-0.28, 0.05, 0.02);
  const n2Head = new THREE.Mesh(noteHeadGeo, noteAltMat);
  const n2Stem = new THREE.Mesh(noteStemGeo, noteAltMat);
  n2Stem.position.set(0.016, 0.032, 0);
  n2.add(n2Head, n2Stem);
  musicNotesGroup.add(n1, n2);
  musicNotesGroup.visible = false;
  headGroup.add(musicNotesGroup);

  return {
    root,
    bodyGroup,
    torsoGroup,
    headGroup,
    leftEar,
    rightEar,
    leftEye: eyeL.eyeGroup,
    rightEye: eyeR.eyeGroup,
    leftEyelid: eyeL.eyelid,
    rightEyelid: eyeR.eyelid,
    leftHappyLid: eyeL.happyLid,
    rightHappyLid: eyeR.happyLid,
    mouthNormal,
    mouthYawn,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    tailSegments,
    clothingGroup,
    accessoriesGroup,
    scarfEnds,
    contactShadow,
    carryMount,
    carryLog,
    carryStone,
    carryBasket,
    carryFish,
    eatSnack,
    fishingRodGroup,
    rodTipAnchor,
    fishingLineMesh,
    fishingBobber,
    caughtFishMesh,
    fishRippleMesh,
    strawHatGroup,
    winterScarfGroup,
    leafUmbrellaGroup,
    hammerGroup,
    roastStickGroup,
    musicNotesGroup,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
