import * as THREE from 'three';
import { createSeededRng } from '../noise';

interface Seagull {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  cx: number;
  cz: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
}

interface CloudShadow {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  speed: number;
  scale: number;
}

interface Firefly {
  mesh: THREE.Mesh;
  baseX: number;
  baseZ: number;
  phase: number;
  speed: number;
}

/**
 * Ambient living nature details:
 * - Gliding low-poly seagulls over the ocean
 * - Passing soft cloud shadows drifting across the terrain
 * - Glowing nighttime fireflies over meadows and flower island
 */
export class NatureDetailsManager {
  public readonly root = new THREE.Group();

  private seagulls: Seagull[] = [];
  private cloudShadows: CloudShadow[] = [];
  private fireflies: Firefly[] = [];
  private fireflyMat: THREE.MeshBasicMaterial;
  private shadowMat: THREE.MeshBasicMaterial;
  private getHeightAt: (x: number, z: number) => number;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(getHeightAt: (x: number, z: number) => number, seed = 202604) {
    this.getHeightAt = getHeightAt;
    const rng = createSeededRng(seed + 8181);

    // 1. Seagulls
    const gullBodyMat = new THREE.MeshStandardMaterial({ color: '#FFFDF7', roughness: 0.9 });
    const gullTipMat = new THREE.MeshStandardMaterial({ color: '#9EAAB2', roughness: 0.9 });
    const beakMat = new THREE.MeshStandardMaterial({ color: '#F0AE68', roughness: 0.85 });
    const bodyGeo = new THREE.ConeGeometry(0.08, 0.34, 5);
    bodyGeo.rotateX(Math.PI / 2);
    const wingGeo = new THREE.BoxGeometry(0.32, 0.018, 0.1);
    wingGeo.translate(0.16, 0, 0);
    const beakGeo = new THREE.ConeGeometry(0.025, 0.08, 4);
    beakGeo.rotateX(Math.PI / 2);
    this.disposables.push(gullBodyMat, gullTipMat, beakMat, bodyGeo, wingGeo, beakGeo);

    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, gullBodyMat);
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.position.z = 0.19;
      const wingL = new THREE.Mesh(wingGeo, gullTipMat);
      const wingR = new THREE.Mesh(wingGeo, gullTipMat);
      wingR.scale.x = -1;
      g.add(body, beak, wingL, wingR);
      this.root.add(g);

      this.seagulls.push({
        group: g,
        wingL,
        wingR,
        cx: (rng() - 0.5) * 14,
        cz: (rng() - 0.5) * 14,
        radius: 8 + rng() * 6,
        baseY: 6.2 + rng() * 3.0,
        speed: (0.22 + rng() * 0.14) * (i % 2 === 0 ? 1 : -1),
        phase: rng() * Math.PI * 2,
      });
    }

    // 2. Passing Cloud Shadows
    const shadowGeo = new THREE.CircleGeometry(1.0, 14);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: '#5C7B7A',
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, this.shadowMat);

    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(shadowGeo, this.shadowMat);
      const scale = 2.0 + rng() * 1.4;
      m.scale.set(scale * 1.25, 1, scale * 0.85);
      m.renderOrder = 2;
      this.root.add(m);
      this.cloudShadows.push({
        mesh: m,
        x: -22 + rng() * 44,
        z: -16 + rng() * 32,
        speed: 0.35 + rng() * 0.25,
        scale,
      });
    }

    // 3. Nighttime Fireflies
    const ffGeo = new THREE.IcosahedronGeometry(0.042, 0);
    this.fireflyMat = new THREE.MeshBasicMaterial({
      color: '#F7F29E',
      transparent: true,
      opacity: 0,
    });
    this.disposables.push(ffGeo, this.fireflyMat);

    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(ffGeo, this.fireflyMat);
      const bx = (rng() - 0.5) * 18;
      const bz = (rng() - 0.5) * 16;
      m.visible = false;
      this.root.add(m);
      this.fireflies.push({
        mesh: m,
        baseX: bx,
        baseZ: bz,
        phase: rng() * Math.PI * 2,
        speed: 0.7 + rng() * 0.8,
      });
    }
  }

  public update(dt: number, elapsed: number, hourFloat: number, cloudCover: number, rainAmt: number) {
    // 1. Update Seagulls (tucked away gently during heavy rain)
    const showGulls = rainAmt < 0.55;
    for (const sg of this.seagulls) {
      sg.group.visible = showGulls;
      if (!showGulls) continue;
      const ang = elapsed * sg.speed + sg.phase;
      const nx = sg.cx + Math.cos(ang) * sg.radius;
      const nz = sg.cz + Math.sin(ang) * sg.radius;
      const ny = sg.baseY + Math.sin(elapsed * 0.8 + sg.phase) * 0.35;
      sg.group.position.set(nx, ny, nz);
      sg.group.rotation.y = -(ang + (sg.speed > 0 ? Math.PI / 2 : -Math.PI / 2)) + Math.PI / 2;

      const flap = Math.sin(elapsed * 5.2 + sg.phase) * 0.42;
      sg.wingL.rotation.z = flap;
      sg.wingR.rotation.z = -flap;
    }

    // 2. Update Cloud Shadows drifting across land
    const dayShadowVis = hourFloat >= 6.5 && hourFloat <= 18.5 ? 1 - rainAmt * 0.7 : 0;
    this.shadowMat.opacity = 0.12 * dayShadowVis * (0.6 + cloudCover * 0.6);
    for (const cs of this.cloudShadows) {
      cs.x += cs.speed * dt;
      if (cs.x > 24) cs.x = -24;
      const gy = this.getHeightAt(cs.x, cs.z);
      cs.mesh.visible = dayShadowVis > 0.05 && gy > 0.15;
      if (cs.mesh.visible) {
        cs.mesh.position.set(cs.x, gy + 0.04, cs.z);
      }
    }

    // 3. Update Night Fireflies (20:30 - 04:30, fade out in rain)
    const isNight = hourFloat >= 20.5 || hourFloat <= 4.5;
    const ffIntensity = isNight ? Math.max(0, 1 - rainAmt * 0.9) : 0;
    this.fireflyMat.opacity = ffIntensity * 0.9;
    for (const ff of this.fireflies) {
      if (ffIntensity <= 0.04) {
        ff.mesh.visible = false;
        continue;
      }
      const gx = ff.baseX + Math.sin(elapsed * ff.speed + ff.phase) * 0.85;
      const gz = ff.baseZ + Math.cos(elapsed * ff.speed * 0.85 + ff.phase) * 0.85;
      const gy = this.getHeightAt(gx, gz);
      if (gy < 0.35) {
        ff.mesh.visible = false;
        continue;
      }
      ff.mesh.visible = true;
      ff.mesh.position.set(
        gx,
        gy + 0.45 + Math.sin(elapsed * 1.6 + ff.phase) * 0.25,
        gz,
      );
      const pulse = 0.55 + Math.sin(elapsed * 4.5 + ff.phase * 2) * 0.45;
      ff.mesh.scale.setScalar(pulse);
    }
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
