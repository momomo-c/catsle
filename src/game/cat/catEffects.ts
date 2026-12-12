import * as THREE from 'three';

interface DustParticle {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
}

interface SleepZParticle {
  group: THREE.Group;
  active: boolean;
  age: number;
  maxAge: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
}

/**
 * Ambient low-poly wildlife & pooled character effects:
 * - Fluttering pastel butterfly (roaming wildflowers & interactive target for chase_butterfly)
 * - Soft low-poly dust puffs under paws during 4-legged runs
 * - Subtle pastel floating Z particles during naps
 */
export class CatEffectsManager {
  public readonly root = new THREE.Group();
  public readonly butterflyPos = new THREE.Vector3(3.2, 2.2, 2.6);

  private butterflyGroup = new THREE.Group();
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();
  private butterflyCenter = new THREE.Vector3(2.8, 0, 2.2);
  private butterflyAngle = 0.6;
  private butterflySpeed = 0.62;
  private getHeightAt: (x: number, z: number) => number;
  private flowerSpots: Array<{ x: number; z: number }>;

  private dustPool: DustParticle[] = [];
  private dustSpawnCooldown = 0;

  private sleepZPool: SleepZParticle[] = [];
  private sleepZCooldown = 0;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    getHeightAt: (x: number, z: number) => number,
    flowerSpots: Array<{ x: number; z: number }>,
  ) {
    this.getHeightAt = getHeightAt;
    this.flowerSpots = flowerSpots.length > 0 ? flowerSpots : [{ x: 3.0, z: 2.5 }];
    this.buildButterfly();
    this.buildDustPool();
    this.buildSleepZPool();
  }

  private buildButterfly() {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#6A5B52',
      roughness: 0.9,
      metalness: 0.0,
    });
    const wingMat = new THREE.MeshStandardMaterial({
      color: '#FCE7A2',
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const wingAccentMat = new THREE.MeshStandardMaterial({
      color: '#F6B6A8',
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.disposables.push(bodyMat, wingMat, wingAccentMat);

    const bodyGeo = new THREE.CapsuleGeometry(0.012, 0.045, 4, 6);
    bodyGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    this.disposables.push(bodyGeo);

    // Sculpted cute dual-lobe wing shape (no flat box)
    const foreWingGeo = new THREE.CircleGeometry(0.055, 6);
    foreWingGeo.scale(1.15, 0.78, 1);
    foreWingGeo.rotateX(-Math.PI / 2);
    foreWingGeo.translate(0.048, 0, 0.018);

    const hindWingGeo = new THREE.CircleGeometry(0.038, 6);
    hindWingGeo.scale(0.95, 0.8, 1);
    hindWingGeo.rotateX(-Math.PI / 2);
    hindWingGeo.translate(0.034, 0, -0.024);
    this.disposables.push(foreWingGeo, hindWingGeo);

    const wForeL = new THREE.Mesh(foreWingGeo, wingMat);
    const wHindL = new THREE.Mesh(hindWingGeo, wingAccentMat);
    this.wingL.add(wForeL, wHindL);

    const wForeR = new THREE.Mesh(foreWingGeo, wingMat);
    const wHindR = new THREE.Mesh(hindWingGeo, wingAccentMat);
    this.wingR.scale.x = -1;
    this.wingR.add(wForeR, wHindR);

    this.butterflyGroup.add(body, this.wingL, this.wingR);
    this.root.add(this.butterflyGroup);

    const startSpot = this.flowerSpots[0];
    this.butterflyCenter.set(startSpot.x, 0, startSpot.z);
    this.butterflyPos.set(
      startSpot.x,
      this.getHeightAt(startSpot.x, startSpot.z) + 0.58,
      startSpot.z,
    );
    this.butterflyGroup.position.copy(this.butterflyPos);
  }

  private buildDustPool() {
    const geo = new THREE.IcosahedronGeometry(0.045, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: '#F5EAD7',
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.75,
    });
    this.disposables.push(geo, mat);

    for (let i = 0; i < 12; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.dustPool.push({
        mesh,
        active: false,
        age: 0,
        maxAge: 0.5,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }
  }

  private buildSleepZPool() {
    const mat = new THREE.MeshStandardMaterial({
      color: '#FFF7E8',
      roughness: 0.9,
      metalness: 0.0,
    });
    const barGeo = new THREE.CapsuleGeometry(0.011, 0.055, 4, 6);
    barGeo.rotateZ(Math.PI / 2);
    const diagGeo = new THREE.CapsuleGeometry(0.01, 0.068, 4, 6);
    diagGeo.rotateZ(-Math.PI / 4);
    this.disposables.push(mat, barGeo, diagGeo);

    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const top = new THREE.Mesh(barGeo, mat);
      top.position.y = 0.032;
      const mid = new THREE.Mesh(diagGeo, mat);
      const bot = new THREE.Mesh(barGeo, mat);
      bot.position.y = -0.032;
      group.add(top, mid, bot);
      group.visible = false;
      this.root.add(group);
      this.sleepZPool.push({
        group,
        active: false,
        age: 0,
        maxAge: 2.2,
        baseX: 0,
        baseY: 0,
        baseZ: 0,
        phase: i * 1.4,
      });
    }
  }

  public spawnDust(x: number, y: number, z: number) {
    if (this.dustSpawnCooldown > 0) return;
    this.dustSpawnCooldown = 0.11;

    for (const p of this.dustPool) {
      if (!p.active) {
        p.active = true;
        p.age = 0;
        p.maxAge = 0.42 + Math.random() * 0.2;
        p.vx = (Math.random() - 0.5) * 0.35;
        p.vy = 0.28 + Math.random() * 0.22;
        p.vz = (Math.random() - 0.5) * 0.35;
        p.mesh.position.set(
          x + (Math.random() - 0.5) * 0.14,
          y + 0.04,
          z + (Math.random() - 0.5) * 0.14,
        );
        p.mesh.scale.setScalar(0.7 + Math.random() * 0.5);
        p.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
        p.mesh.visible = true;
        break;
      }
    }
  }

  public spawnSleepZ(x: number, y: number, z: number) {
    if (this.sleepZCooldown > 0) return;
    this.sleepZCooldown = 1.05;

    for (const p of this.sleepZPool) {
      if (!p.active) {
        p.active = true;
        p.age = 0;
        p.maxAge = 2.1;
        p.baseX = x + (Math.random() - 0.5) * 0.1;
        p.baseY = y + 0.42;
        p.baseZ = z + (Math.random() - 0.5) * 0.1;
        p.group.position.set(p.baseX, p.baseY, p.baseZ);
        p.group.scale.setScalar(0.55);
        p.group.visible = true;
        break;
      }
    }
  }

  public update(dt: number, elapsed: number, catBeingChased: boolean) {
    this.dustSpawnCooldown = Math.max(0, this.dustSpawnCooldown - dt);
    this.sleepZCooldown = Math.max(0, this.sleepZCooldown - dt);

    // 1. Update fluttering butterfly around island flower meadows
    const targetSpeed = catBeingChased ? 1.25 : 0.52;
    this.butterflySpeed = THREE.MathUtils.damp(this.butterflySpeed, targetSpeed, 3.5, dt);
    this.butterflyAngle += dt * this.butterflySpeed;

    // Slowly wander butterfly center across different flower patches
    const flowerIdx = Math.floor((elapsed * 0.08) % this.flowerSpots.length);
    const desiredCenter = this.flowerSpots[flowerIdx];
    this.butterflyCenter.x = THREE.MathUtils.damp(this.butterflyCenter.x, desiredCenter.x, 0.35, dt);
    this.butterflyCenter.z = THREE.MathUtils.damp(this.butterflyCenter.z, desiredCenter.z, 0.35, dt);

    const orbitRadius = catBeingChased ? 2.2 : 1.35;
    const prevX = this.butterflyPos.x;
    const prevZ = this.butterflyPos.z;
    const nx =
      this.butterflyCenter.x +
      Math.cos(this.butterflyAngle) * orbitRadius +
      Math.sin(this.butterflyAngle * 2.3) * 0.45;
    const nz =
      this.butterflyCenter.z +
      Math.sin(this.butterflyAngle * 0.9) * orbitRadius +
      Math.cos(this.butterflyAngle * 1.7) * 0.4;
    const groundY = Math.max(0.25, this.getHeightAt(nx, nz));
    const ny = groundY + (catBeingChased ? 0.52 : 0.68) + Math.sin(elapsed * 4.2) * 0.14;

    this.butterflyPos.set(nx, ny, nz);
    this.butterflyGroup.position.copy(this.butterflyPos);
    const heading = Math.atan2(nx - prevX, nz - prevZ);
    if (Math.hypot(nx - prevX, nz - prevZ) > 0.0005) {
      this.butterflyGroup.rotation.y = heading;
    }

    const flap = Math.sin(elapsed * 22.0) * 0.85;
    this.wingL.rotation.z = flap + 0.18;
    this.wingR.rotation.z = -flap - 0.18;

    // 2. Update pooled dust puffs
    for (const p of this.dustPool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.age / p.maxAge;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const scale = Math.sin(t * Math.PI) * 1.15;
      p.mesh.scale.setScalar(Math.max(0.01, scale));
    }

    // 3. Update pooled sleep Z particles
    for (const p of this.sleepZPool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.group.visible = false;
        continue;
      }
      const t = p.age / p.maxAge;
      p.group.position.x = p.baseX + Math.sin(elapsed * 1.8 + p.phase) * 0.09;
      p.group.position.y = p.baseY + t * 0.58;
      p.group.position.z = p.baseZ + Math.cos(elapsed * 1.5 + p.phase) * 0.06;
      const s = t < 0.25 ? (t / 0.25) * 0.85 : 0.85 * (1 - (t - 0.25) / 0.75);
      p.group.scale.setScalar(Math.max(0.01, s));
      p.group.rotation.y = Math.PI * 0.25 + Math.sin(elapsed + p.phase) * 0.2;
    }
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
