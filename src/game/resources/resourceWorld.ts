import * as THREE from 'three';
import { createSeededRng } from '../noise';
import type { LowPolyIslandData } from '../lowPolyTerrain';
import type { ResourceKind, ResourceNode } from './resourceTypes';

interface VisualNodeEntry {
  node: ResourceNode;
  group: THREE.Group;
}

/**
 * Manages natural gatherable resource nodes across the island:
 * - Wood: fallen branches & twigs beside intact trees (trees never disappear!)
 * - Stone: loose smooth pebbles near boulders and rocky slopes
 * - Berry: ripe coral-pink berry clusters growing on bushes and broadleaf trees
 * - Fish: safe calm sandy shoreline fishing spots
 *
 * Supports multi-cat task reservation (`reserveNode`, `releaseNode`) and automatic regeneration.
 */
export class ResourceWorld {
  public readonly root = new THREE.Group();

  private nodes: ResourceNode[] = [];
  private visualMap = new Map<string, VisualNodeEntry>();
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    islandData: LowPolyIslandData,
    isWalkable: (x: number, z: number) => boolean,
    seed = 202604,
  ) {
    const rng = createSeededRng(seed + 909);
    this.buildNodes(islandData, isWalkable, rng);
  }

  private track<T extends { dispose: () => void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  private buildNodes(
    islandData: LowPolyIslandData,
    isWalkable: (x: number, z: number) => boolean,
    rng: () => number,
  ) {
    const branchMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#B2845E', roughness: 0.94, metalness: 0 }),
    );
    const branchTipMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#E7CFA8', roughness: 0.92, metalness: 0 }),
    );
    const pebbleMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#C2BEB2',
        roughness: 0.95,
        metalness: 0,
        flatShading: true,
      }),
    );
    const berryMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#F09480', roughness: 0.84, metalness: 0 }),
    );

    const twigGeo = this.track(new THREE.CylinderGeometry(0.032, 0.038, 0.42, 6));
    twigGeo.rotateZ(Math.PI / 2);
    const subTwigGeo = this.track(new THREE.CylinderGeometry(0.018, 0.024, 0.2, 5));
    subTwigGeo.rotateZ(Math.PI / 3);
    const tipGeo = this.track(new THREE.CircleGeometry(0.032, 6));
    const pebbleGeo = this.track(new THREE.DodecahedronGeometry(0.085, 0));
    pebbleGeo.scale(1.2, 0.72, 1.0);
    const berryGeo = this.track(new THREE.IcosahedronGeometry(0.052, 1));

    let nodeIdx = 0;

    // 1. Fallen wood branches near trees (keeps all trees lush & standing!)
    const trees = islandData.props.filter(
      (p) => p.kind === 'broadleaf_tree' || p.kind === 'pine_tree',
    );
    for (const t of trees) {
      if (this.nodes.filter((n) => n.kind === 'wood').length >= 10) break;
      for (let attempt = 0; attempt < 6; attempt++) {
        const ang = rng() * Math.PI * 2;
        const dist = 0.85 * t.scale + 0.35 + rng() * 0.45;
        const nx = t.x + Math.cos(ang) * dist;
        const nz = t.z + Math.sin(ang) * dist;
        if (!isWalkable(nx, nz)) continue;

        const ny = islandData.getHeightAt(nx, nz);
        const appAng = ang + (rng() - 0.5) * 0.8;
        const ax = nx + Math.cos(appAng) * 0.38;
        const az = nz + Math.sin(appAng) * 0.38;
        if (!isWalkable(ax, az)) continue;

        const node: ResourceNode = {
          id: `res-wood-${nodeIdx++}`,
          kind: 'wood',
          x: nx,
          y: ny,
          z: nz,
          approachX: ax,
          approachZ: az,
          facingYaw: Math.atan2(nx - ax, nz - az),
          amount: 1,
          maxAmount: 1,
          regenDuration: 24 + rng() * 14,
          regenTimer: 0,
          reservedBy: null,
        };
        this.nodes.push(node);

        const g = new THREE.Group();
        g.position.set(nx, ny + 0.035, nz);
        g.rotation.y = rng() * Math.PI * 2;
        const mainTwig = new THREE.Mesh(twigGeo, branchMat);
        mainTwig.castShadow = true;
        const fork = new THREE.Mesh(subTwigGeo, branchMat);
        fork.position.set(0.06, 0.02, 0.06);
        fork.rotation.y = 0.6;
        const cap = new THREE.Mesh(tipGeo, branchTipMat);
        cap.position.set(0.212, 0, 0);
        cap.rotation.y = Math.PI / 2;
        g.add(mainTwig, fork, cap);
        this.root.add(g);
        this.visualMap.set(node.id, { node, group: g });
        break;
      }
    }

    // 2. Loose pebbles near boulders (boulders remain intact!)
    const boulders = islandData.props.filter((p) => p.kind === 'boulder');
    for (const b of boulders) {
      if (this.nodes.filter((n) => n.kind === 'stone').length >= 9) break;
      for (let attempt = 0; attempt < 6; attempt++) {
        const ang = rng() * Math.PI * 2;
        const dist = 0.72 * b.scale + 0.35 + rng() * 0.4;
        const nx = b.x + Math.cos(ang) * dist;
        const nz = b.z + Math.sin(ang) * dist;
        if (!isWalkable(nx, nz)) continue;

        const ny = islandData.getHeightAt(nx, nz);
        const ax = nx + Math.cos(ang) * 0.36;
        const az = nz + Math.sin(ang) * 0.36;
        if (!isWalkable(ax, az)) continue;

        const node: ResourceNode = {
          id: `res-stone-${nodeIdx++}`,
          kind: 'stone',
          x: nx,
          y: ny,
          z: nz,
          approachX: ax,
          approachZ: az,
          facingYaw: Math.atan2(nx - ax, nz - az),
          amount: 1,
          maxAmount: 1,
          regenDuration: 26 + rng() * 14,
          regenTimer: 0,
          reservedBy: null,
        };
        this.nodes.push(node);

        const g = new THREE.Group();
        g.position.set(nx, ny + 0.03, nz);
        const p1 = new THREE.Mesh(pebbleGeo, pebbleMat);
        p1.castShadow = true;
        const p2 = new THREE.Mesh(pebbleGeo, pebbleMat);
        p2.scale.setScalar(0.68);
        p2.position.set(0.09, -0.01, 0.06);
        p2.rotation.y = 1.1;
        g.add(p1, p2);
        this.root.add(g);
        this.visualMap.set(node.id, { node, group: g });
        break;
      }
    }

    // 3. Ripe berry clusters on bushes (bushes remain lush; berries regrow!)
    const bushes = islandData.props.filter((p) => p.kind === 'bush');
    for (const bush of bushes) {
      if (this.nodes.filter((n) => n.kind === 'berry').length >= 9) break;
      for (let attempt = 0; attempt < 6; attempt++) {
        const ang = rng() * Math.PI * 2;
        const ax = bush.x + Math.cos(ang) * (0.48 * bush.scale + 0.38);
        const az = bush.z + Math.sin(ang) * (0.48 * bush.scale + 0.38);
        if (!isWalkable(ax, az)) continue;

        const node: ResourceNode = {
          id: `res-berry-${nodeIdx++}`,
          kind: 'berry',
          x: bush.x,
          y: bush.y,
          z: bush.z,
          approachX: ax,
          approachZ: az,
          facingYaw: Math.atan2(bush.x - ax, bush.z - az),
          amount: 1,
          maxAmount: 1,
          regenDuration: 22 + rng() * 14,
          regenTimer: 0,
          reservedBy: null,
        };
        this.nodes.push(node);

        const g = new THREE.Group();
        g.position.set(bush.x, bush.y, bush.z);
        const offsets: Array<[number, number, number]> = [
          [Math.cos(ang) * 0.24 * bush.scale, 0.32 * bush.scale, Math.sin(ang) * 0.24 * bush.scale],
          [
            Math.cos(ang + 0.45) * 0.26 * bush.scale,
            0.25 * bush.scale,
            Math.sin(ang + 0.45) * 0.26 * bush.scale,
          ],
          [
            Math.cos(ang - 0.4) * 0.22 * bush.scale,
            0.38 * bush.scale,
            Math.sin(ang - 0.4) * 0.22 * bush.scale,
          ],
        ];
        for (const [ox, oy, oz] of offsets) {
          const bMesh = new THREE.Mesh(berryGeo, berryMat);
          bMesh.position.set(ox, oy, oz);
          bMesh.castShadow = true;
          g.add(bMesh);
        }
        this.root.add(g);
        this.visualMap.set(node.id, { node, group: g });
        break;
      }
    }

    // 4. Safe shoreline fishing spots facing calm water
    for (let attempt = 0; attempt < 320; attempt++) {
      if (this.nodes.filter((n) => n.kind === 'fish').length >= 6) break;
      const x = (rng() - 0.5) * 24;
      const z = (rng() - 0.5) * 22;
      if (!isWalkable(x, z)) continue;
      const h = islandData.getHeightAt(x, z);
      if (h < 0.26 || h > 0.52) continue;

      // Find steepest downhill direction toward water
      const hx = islandData.getHeightAt(x + 0.7, z) - islandData.getHeightAt(x - 0.7, z);
      const hz = islandData.getHeightAt(x, z + 0.7) - islandData.getHeightAt(x, z - 0.7);
      const len = Math.hypot(hx, hz);
      if (len < 0.05) continue;
      const dirX = -hx / len;
      const dirZ = -hz / len;
      const waterX = x + dirX * 1.45;
      const waterZ = z + dirZ * 1.45;
      if (islandData.getHeightAt(waterX, waterZ) > 0.05) continue;

      // Avoid clustering fishing spots right on top of each other
      const tooClose = this.nodes.some(
        (n) => n.kind === 'fish' && Math.hypot(n.approachX - x, n.approachZ - z) < 2.5,
      );
      if (tooClose) continue;

      this.nodes.push({
        id: `res-fish-${nodeIdx++}`,
        kind: 'fish',
        x: waterX,
        y: 0.08,
        z: waterZ,
        approachX: x,
        approachZ: z,
        facingYaw: Math.atan2(dirX, dirZ),
        amount: 1,
        maxAmount: 1,
        regenDuration: 12 + rng() * 8,
        regenTimer: 0,
        reservedBy: null,
      });
    }
  }

  public update(dt: number) {
    for (const node of this.nodes) {
      if (node.amount <= 0) {
        node.regenTimer -= dt;
        if (node.regenTimer <= 0) {
          node.amount = node.maxAmount;
          node.regenTimer = 0;
          const vis = this.visualMap.get(node.id);
          if (vis) {
            vis.group.visible = true;
            vis.group.scale.setScalar(1);
          }
        }
      }
    }
  }

  /**
   * Finds the nearest available (unreserved, non-depleted) node of the given kind
   * and atomically reserves it for `catId` so other cats won't target the same node.
   */
  public findAndReserveNearest(
    kind: ResourceKind,
    fromX: number,
    fromZ: number,
    catId: string,
  ): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestDist = Infinity;

    for (const node of this.nodes) {
      if (node.kind !== kind) continue;
      if (node.amount <= 0) continue;
      if (node.reservedBy !== null && node.reservedBy !== catId) continue;

      const d = Math.hypot(node.approachX - fromX, node.approachZ - fromZ);
      if (d < bestDist) {
        bestDist = d;
        best = node;
      }
    }

    if (best) {
      best.reservedBy = catId;
    }
    return best;
  }

  public releaseReservation(nodeId: string | null, catId: string) {
    if (!nodeId) return;
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node && node.reservedBy === catId) {
      node.reservedBy = null;
    }
  }

  public harvestNode(nodeId: string, catId: string): boolean {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node || node.amount <= 0) return false;
    if (node.reservedBy !== null && node.reservedBy !== catId) return false;

    node.amount = Math.max(0, node.amount - 1);
    node.reservedBy = null;
    if (node.amount === 0) {
      node.regenTimer = node.regenDuration;
      const vis = this.visualMap.get(node.id);
      if (vis) {
        vis.group.visible = false;
      }
    }
    return true;
  }

  public hasAvailable(kind: ResourceKind): boolean {
    return this.nodes.some((n) => n.kind === kind && n.amount > 0 && n.reservedBy === null);
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
