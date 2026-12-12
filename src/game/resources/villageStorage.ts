import * as THREE from 'three';
import type { ResourceCounts, ResourceKind } from './resourceTypes';

/**
 * Village-wide shared resource stockpile & 3D campsite storage depot beside the tent.
 * Visually stacks collected wood logs, pebbles, fish bucket, and berry basket,
 * and includes an inviting empty woven basket for curious cats to sit inside!
 */
export class VillageStorage {
  public readonly root = new THREE.Group();
  public readonly dropoffPos = new THREE.Vector3();
  public readonly emptyBasketPos = new THREE.Vector3();

  private counts: ResourceCounts = {
    wood: 0,
    stone: 0,
    fish: 0,
    berry: 0,
  };

  private woodMeshes: THREE.Mesh[] = [];
  private stoneMeshes: THREE.Mesh[] = [];
  private fishMeshes: THREE.Mesh[] = [];
  private berryMeshes: THREE.Mesh[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(x: number, y: number, z: number, rotationY = 0.25) {
    this.root.position.set(x, y, z);
    this.root.rotation.y = rotationY;

    // Approach point right in front of the storage pallet
    const fx = Math.sin(rotationY);
    const fz = Math.cos(rotationY);
    this.dropoffPos.set(x + fx * 0.85, y, z + fz * 0.85);

    // Local offset of empty woven basket (-0.42, 0, 0.26) transformed to world space
    const bx = -0.42;
    const bz = 0.26;
    const cosR = Math.cos(rotationY);
    const sinR = Math.sin(rotationY);
    this.emptyBasketPos.set(
      x + bx * cosR + bz * sinR,
      y,
      z - bx * sinR + bz * cosR,
    );

    this.buildDepotVisuals();
    this.syncVisualStockpile();
  }

  private track<T extends { dispose: () => void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  private buildDepotVisuals() {
    const woodMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#B68B68', roughness: 0.94, metalness: 0 }),
    );
    const woodEndMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#E7CFA8', roughness: 0.92, metalness: 0 }),
    );
    const plankMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#CCA982', roughness: 0.94, metalness: 0 }),
    );
    const stoneMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#BCB9AE',
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
      }),
    );
    const stoneWarmMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#C7C1B4',
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
      }),
    );
    const basketMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#DFBD90', roughness: 0.94, metalness: 0 }),
    );
    const basketInnerMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#C59E6E', roughness: 0.96, metalness: 0 }),
    );
    const berryMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#F09782', roughness: 0.84, metalness: 0 }),
    );
    const fishMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#8BBED6', roughness: 0.78, metalness: 0 }),
    );
    const trayMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#A9825E', roughness: 0.92, metalness: 0 }),
    );

    // 1. Low wooden storage pallet deck
    const slatGeo = this.track(new THREE.CapsuleGeometry(0.032, 0.82, 4, 7));
    slatGeo.rotateZ(Math.PI / 2);
    for (let i = -2; i <= 2; i++) {
      const slat = new THREE.Mesh(slatGeo, plankMat);
      slat.position.set(0.18, 0.032, i * 0.13);
      slat.castShadow = true;
      slat.receiveShadow = true;
      this.root.add(slat);
    }

    // 2. Stackable wood logs (up to 6 visible logs on left side of pallet)
    const logGeo = this.track(new THREE.CylinderGeometry(0.058, 0.056, 0.42, 7));
    logGeo.rotateX(Math.PI / 2);
    const capGeo = this.track(new THREE.CircleGeometry(0.044, 7));
    const logOffsets: Array<[number, number, number]> = [
      [-0.08, 0.11, -0.1],
      [0.05, 0.11, -0.1],
      [0.18, 0.11, -0.1],
      [-0.01, 0.21, -0.1],
      [0.12, 0.21, -0.1],
      [0.055, 0.31, -0.1],
    ];
    for (const [lx, ly, lz] of logOffsets) {
      const m = new THREE.Mesh(logGeo, woodMat);
      m.position.set(lx, ly, lz);
      m.castShadow = true;
      m.receiveShadow = true;
      const cap = new THREE.Mesh(capGeo, woodEndMat);
      cap.position.set(0, 0, 0.212);
      m.add(cap);
      this.root.add(m);
      this.woodMeshes.push(m);
    }

    // 3. Stackable stone pebbles (back-right of pallet)
    const rockGeo = this.track(new THREE.DodecahedronGeometry(0.075, 0));
    rockGeo.scale(1.15, 0.78, 1.0);
    const stoneOffsets: Array<[number, number, number]> = [
      [0.42, 0.1, -0.14],
      [0.54, 0.1, -0.06],
      [0.44, 0.1, 0.02],
      [0.48, 0.18, -0.08],
      [0.54, 0.18, -0.16],
      [0.49, 0.26, -0.11],
    ];
    stoneOffsets.forEach(([sx, sy, sz], i) => {
      const m = new THREE.Mesh(rockGeo, i % 2 === 0 ? stoneMat : stoneWarmMat);
      m.position.set(sx, sy, sz);
      m.rotation.set(i * 0.4, i * 1.1, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      this.root.add(m);
      this.stoneMeshes.push(m);
    });

    // 4. Berry basket (front-right of pallet)
    const bBasketGeo = this.track(
      new THREE.CylinderGeometry(0.14, 0.11, 0.13, 10, 1, true),
    );
    const bBasketMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#DFBD90',
        roughness: 0.94,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    );
    const bBaseGeo = this.track(new THREE.CircleGeometry(0.11, 10));
    bBaseGeo.rotateX(-Math.PI / 2);
    const berryBasket = new THREE.Group();
    berryBasket.position.set(0.46, 0.055, 0.2);
    const bWall = new THREE.Mesh(bBasketGeo, bBasketMat);
    bWall.position.y = 0.065;
    bWall.castShadow = true;
    const bFloor = new THREE.Mesh(bBaseGeo, basketInnerMat);
    bFloor.position.y = 0.01;
    berryBasket.add(bWall, bFloor);
    this.root.add(berryBasket);

    const berryGeo = this.track(new THREE.IcosahedronGeometry(0.036, 1));
    const berryOffsets: Array<[number, number, number]> = [
      [-0.04, 0.05, 0.02],
      [0.04, 0.05, -0.02],
      [0.0, 0.06, 0.04],
      [-0.03, 0.09, -0.02],
      [0.03, 0.1, 0.01],
      [0.0, 0.12, 0.0],
    ];
    for (const [fx, fy, fz] of berryOffsets) {
      const b = new THREE.Mesh(berryGeo, berryMat);
      b.position.set(fx, fy, fz);
      berryBasket.add(b);
      this.berryMeshes.push(b);
    }

    // 5. Fish tray beside berry basket
    const fishTray = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.15, 0.13, 0.05, 10)),
      trayMat,
    );
    fishTray.position.set(0.1, 0.06, 0.22);
    fishTray.castShadow = true;
    fishTray.receiveShadow = true;
    this.root.add(fishTray);

    const fishBodyGeo = this.track(new THREE.SphereGeometry(0.042, 8, 6));
    fishBodyGeo.scale(1.6, 0.55, 0.75);
    const fishTailGeo = this.track(new THREE.ConeGeometry(0.028, 0.04, 4));
    fishTailGeo.rotateZ(-Math.PI / 2);
    const fishOffsets: Array<[number, number, number, number]> = [
      [-0.03, 0.095, 0.02, 0.2],
      [0.03, 0.095, -0.03, -0.4],
      [0.0, 0.125, 0.0, 0.8],
      [-0.02, 0.13, 0.03, -0.1],
    ];
    for (const [fx, fy, fz, rot] of fishOffsets) {
      const f = new THREE.Mesh(fishBodyGeo, fishMat);
      f.position.set(0.1 + fx, fy, 0.22 + fz);
      f.rotation.y = rot;
      const tail = new THREE.Mesh(fishTailGeo, fishMat);
      tail.position.set(-0.065, 0, 0);
      f.add(tail);
      this.root.add(f);
      this.fishMeshes.push(f);
    }

    // 6. Inviting empty woven cat-sized basket on the left side (-0.42, 0, 0.26)
    const emptyBasket = new THREE.Group();
    emptyBasket.position.set(-0.42, 0, 0.26);
    const wallGeo = this.track(
      new THREE.CylinderGeometry(0.24, 0.19, 0.16, 12, 1, true),
    );
    const wallMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#E3C396',
        roughness: 0.94,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    );
    const rimGeo = this.track(new THREE.TorusGeometry(0.24, 0.024, 6, 14));
    rimGeo.rotateX(Math.PI / 2);
    const floorGeo = this.track(new THREE.CircleGeometry(0.19, 12));
    floorGeo.rotateX(-Math.PI / 2);

    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.y = 0.08;
    wall.castShadow = true;
    wall.receiveShadow = true;
    const rim = new THREE.Mesh(rimGeo, basketMat);
    rim.position.y = 0.16;
    rim.castShadow = true;
    const floor = new THREE.Mesh(floorGeo, basketInnerMat);
    floor.position.y = 0.015;
    floor.receiveShadow = true;

    emptyBasket.add(wall, rim, floor);
    this.root.add(emptyBasket);
  }

  private syncVisualStockpile() {
    // Show up to 6 logs, 6 stones, 6 berries, 4 fish based on counts
    const visibleWood = Math.min(this.woodMeshes.length, this.counts.wood);
    for (let i = 0; i < this.woodMeshes.length; i++) {
      this.woodMeshes[i].visible = i < visibleWood;
    }

    const visibleStone = Math.min(this.stoneMeshes.length, this.counts.stone);
    for (let i = 0; i < this.stoneMeshes.length; i++) {
      this.stoneMeshes[i].visible = i < visibleStone;
    }

    const visibleBerry = Math.min(this.berryMeshes.length, this.counts.berry);
    for (let i = 0; i < this.berryMeshes.length; i++) {
      this.berryMeshes[i].visible = i < visibleBerry;
    }

    const visibleFish = Math.min(this.fishMeshes.length, this.counts.fish);
    for (let i = 0; i < this.fishMeshes.length; i++) {
      this.fishMeshes[i].visible = i < visibleFish;
    }
  }

  public add(kind: ResourceKind, amount = 1) {
    if (amount <= 0) return;
    this.counts[kind] += amount;
    this.syncVisualStockpile();
  }

  public consume(kind: ResourceKind, amount = 1): boolean {
    if (this.counts[kind] < amount) return false;
    this.counts[kind] -= amount;
    this.syncVisualStockpile();
    return true;
  }

  public get(kind: ResourceKind): number {
    return this.counts[kind];
  }

  public getSnapshot(): ResourceCounts {
    return { ...this.counts };
  }

  public setCounts(next: ResourceCounts) {
    this.counts = {
      wood: Math.max(0, Math.floor(next.wood)),
      stone: Math.max(0, Math.floor(next.stone)),
      fish: Math.max(0, Math.floor(next.fish)),
      berry: Math.max(0, Math.floor(next.berry)),
    };
    this.syncVisualStockpile();
  }

  public getScarceResource(): ResourceKind {
    const entries: ResourceKind[] = ['wood', 'stone', 'fish', 'berry'];
    let lowestKind: ResourceKind = 'wood';
    let lowestCount = Infinity;
    for (const k of entries) {
      if (this.counts[k] < lowestCount) {
        lowestCount = this.counts[k];
        lowestKind = k;
      }
    }
    return lowestKind;
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
