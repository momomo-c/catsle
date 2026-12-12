import * as THREE from 'three';
import { createSeededRng } from '../noise';
import type { WorldTimeSnapshot } from './worldClock';

export type RandomEventKind =
  | 'whale_spout'
  | 'dolphin_swim'
  | 'turtle_visit'
  | 'message_bottle'
  | 'box_cat'
  | 'group_nap'
  | 'campfire_fish_roast'
  | 'cat_concert'
  | 'meteor_shower'
  | 'rainbow'
  | 'bioluminescent_sea'
  | 'petal_wind'
  | 'cat_festival';

export type CatEventRequest =
  | 'box_cat'
  | 'group_nap'
  | 'campfire_fish_roast'
  | 'cat_concert'
  | 'cat_festival';

interface Meteor {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
}

/**
 * Autonomous island random & rare events triggering every 30-90 real seconds (at 1x speed):
 * - Ocean/Beach 3D events: whale spout, dolphins leaping, sea turtle visiting, message bottle
 * - Cat social events: box nap, group nap, campfire fish roast, small concert, festival
 * - Rare atmospheric events: meteor shower, rainbow, bioluminescent night sea, petal wind
 */
export class RandomEventManager {
  public readonly root = new THREE.Group();

  private rng: () => number;
  private getHeightAt: (x: number, z: number) => number;
  private nextEventCooldown: number;
  private activeEvent: RandomEventKind | null = null;
  private eventAge = 0;
  private eventDuration = 0;

  private pendingCatEvent: CatEventRequest | null = null;

  // 3D Props for events
  private whaleGroup = new THREE.Group();
  private spoutDrops: THREE.Mesh[] = [];
  private dolphinPair: THREE.Group[] = [];
  private turtleGroup = new THREE.Group();
  private bottleGroup = new THREE.Group();
  private rainbowGroup = new THREE.Group();
  private festivalGroup = new THREE.Group();
  private meteors: Meteor[] = [];

  private disposables: Array<{ dispose: () => void }> = [];
  private eventListener: ((kind: RandomEventKind) => void) | null = null;

  constructor(getHeightAt: (x: number, z: number) => number, seed = 202604) {
    this.getHeightAt = getHeightAt;
    this.rng = createSeededRng(seed + 4545);
    this.nextEventCooldown = 26 + this.rng() * 18; // First ambient surprise in ~26-44s

    this.buildEventMeshes();
  }

  private track<T extends { dispose: () => void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  private buildEventMeshes() {
    // 1. Whale & Water Spout
    const whaleMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#7EA9C2', roughness: 0.78 }),
    );
    const bellyMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#E9F2F7', roughness: 0.85 }),
    );
    const spoutMat = this.track(
      new THREE.MeshBasicMaterial({ color: '#F6FCFF', transparent: true, opacity: 0.8 }),
    );
    const wBody = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.9, 12, 9)),
      whaleMat,
    );
    wBody.scale.set(0.75, 0.65, 1.8);
    const wBelly = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.76, 10, 8)),
      bellyMat,
    );
    wBelly.scale.set(0.72, 0.45, 1.55);
    wBelly.position.y = -0.18;
    const wTail = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(0.52, 0.85, 4)),
      whaleMat,
    );
    wTail.rotation.x = Math.PI / 2;
    wTail.scale.set(1.3, 0.25, 1);
    wTail.position.set(0, 0.1, -1.65);
    this.whaleGroup.add(wBody, wBelly, wTail);
    const dropGeo = this.track(new THREE.IcosahedronGeometry(0.11, 0));
    for (let i = 0; i < 6; i++) {
      const d = new THREE.Mesh(dropGeo, spoutMat);
      this.whaleGroup.add(d);
      this.spoutDrops.push(d);
    }
    this.whaleGroup.visible = false;
    this.root.add(this.whaleGroup);

    // 2. Dolphins (2)
    const dolMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#8BBAD2', roughness: 0.75 }),
    );
    const dolGeo = this.track(new THREE.SphereGeometry(0.32, 10, 8));
    dolGeo.scale(0.55, 0.58, 1.75);
    for (let i = 0; i < 2; i++) {
      const dg = new THREE.Group();
      const body = new THREE.Mesh(dolGeo, dolMat);
      const fin = new THREE.Mesh(
        this.track(new THREE.ConeGeometry(0.1, 0.25, 4)),
        dolMat,
      );
      fin.position.set(0, 0.22, -0.05);
      fin.rotation.x = -0.35;
      dg.add(body, fin);
      dg.visible = false;
      this.root.add(dg);
      this.dolphinPair.push(dg);
    }

    // 3. Sea Turtle
    const shellMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#78AD85', roughness: 0.88 }),
    );
    const skinMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#A3CF9A', roughness: 0.9 }),
    );
    const shell = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.24, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      shellMat,
    );
    shell.scale.set(0.95, 0.68, 1.2);
    shell.castShadow = true;
    const tHead = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.085, 8, 6)),
      skinMat,
    );
    tHead.position.set(0, 0.08, 0.3);
    const flipGeo = this.track(new THREE.BoxGeometry(0.18, 0.03, 0.1));
    for (const [fx, fz] of [
      [-0.22, 0.12],
      [0.22, 0.12],
      [-0.18, -0.18],
      [0.18, -0.18],
    ]) {
      const fl = new THREE.Mesh(flipGeo, skinMat);
      fl.position.set(fx, 0.03, fz);
      this.turtleGroup.add(fl);
    }
    this.turtleGroup.add(shell, tHead);
    this.turtleGroup.visible = false;
    this.root.add(this.turtleGroup);

    // 4. Message Bottle
    const glassMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#BDEAE0',
        roughness: 0.25,
        transparent: true,
        opacity: 0.78,
      }),
    );
    const corkMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#B68B68', roughness: 0.92 }),
    );
    const scrollMat = this.track(
      new THREE.MeshStandardMaterial({ color: '#FFF5DD', roughness: 0.94 }),
    );
    const bBody = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.085, 0.095, 0.26, 8)),
      glassMat,
    );
    bBody.rotation.z = Math.PI / 2;
    const bNeck = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.038, 0.055, 0.1, 7)),
      glassMat,
    );
    bNeck.rotation.z = Math.PI / 2;
    bNeck.position.x = 0.16;
    const bCork = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.034, 0.032, 0.05, 6)),
      corkMat,
    );
    bCork.rotation.z = Math.PI / 2;
    bCork.position.x = 0.22;
    const bScroll = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 6)),
      scrollMat,
    );
    bScroll.rotation.z = Math.PI / 2;
    this.bottleGroup.add(bBody, bNeck, bCork, bScroll);
    this.bottleGroup.visible = false;
    this.root.add(this.bottleGroup);

    // 5. Pastel Rainbow Arc
    const rbColors = ['#F8B4B4', '#F9D6A5', '#FAF0A7', '#B5E4C3', '#AED8F2'];
    for (let i = 0; i < rbColors.length; i++) {
      const rMat = this.track(
        new THREE.MeshBasicMaterial({
          color: rbColors[i],
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const rGeo = this.track(
        new THREE.TorusGeometry(18 - i * 0.48, 0.24, 6, 36, Math.PI),
      );
      const arc = new THREE.Mesh(rGeo, rMat);
      this.rainbowGroup.add(arc);
    }
    this.rainbowGroup.position.set(-4, 0.5, -14);
    this.rainbowGroup.rotation.y = 0.35;
    this.rainbowGroup.visible = false;
    this.root.add(this.rainbowGroup);

    // 6. Cat Festival Lantern Ring around Plaza (-1.35, -0.35)
    const festColors = ['#F6A89E', '#FCE39D', '#B6E3C6', '#B2D4EC'];
    const festGeo = this.track(new THREE.IcosahedronGeometry(0.11, 1));
    const py = this.getHeightAt(-1.35, -0.35);
    this.festivalGroup.position.set(-1.35, py + 1.15, -0.35);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const mat = this.track(
        new THREE.MeshBasicMaterial({ color: festColors[i % festColors.length] }),
      );
      const orb = new THREE.Mesh(festGeo, mat);
      orb.position.set(Math.cos(a) * 1.45, Math.sin(i * 1.5) * 0.12, Math.sin(a) * 1.45);
      this.festivalGroup.add(orb);
    }
    this.festivalGroup.visible = false;
    this.root.add(this.festivalGroup);

    // 7. Shooting Stars / Meteors
    const metGeo = this.track(new THREE.ConeGeometry(0.06, 1.4, 5));
    metGeo.rotateX(Math.PI / 2);
    const metMat = this.track(
      new THREE.MeshBasicMaterial({ color: '#FFF8D4', transparent: true, opacity: 0.9 }),
    );
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(metGeo, metMat);
      m.visible = false;
      this.root.add(m);
      this.meteors.push({
        mesh: m,
        active: false,
        age: 0,
        maxAge: 1.2,
        vx: -12,
        vy: -5,
        vz: 4,
      });
    }
  }

  public triggerRainbow() {
    this.startEvent('rainbow');
  }

  public setEventListener(cb: ((kind: RandomEventKind) => void) | null) {
    this.eventListener = cb;
  }

  private startEvent(kind: RandomEventKind) {
    this.hideAllEventMeshes();
    this.activeEvent = kind;
    this.eventAge = 0;
    this.eventListener?.(kind);

    switch (kind) {
      case 'whale_spout':
        this.eventDuration = 16;
        this.whaleGroup.visible = true;
        break;
      case 'dolphin_swim':
        this.eventDuration = 16;
        for (const d of this.dolphinPair) d.visible = true;
        break;
      case 'turtle_visit':
        this.eventDuration = 22;
        this.turtleGroup.visible = true;
        break;
      case 'message_bottle':
        this.eventDuration = 26;
        this.bottleGroup.visible = true;
        break;
      case 'rainbow':
        this.eventDuration = 28;
        this.rainbowGroup.visible = true;
        break;
      case 'meteor_shower':
        this.eventDuration = 18;
        break;
      case 'bioluminescent_sea':
        this.eventDuration = 26;
        break;
      case 'petal_wind':
        this.eventDuration = 22;
        break;
      case 'cat_festival':
        this.eventDuration = 24;
        this.festivalGroup.visible = true;
        this.pendingCatEvent = 'cat_festival';
        break;
      case 'box_cat':
      case 'group_nap':
      case 'campfire_fish_roast':
      case 'cat_concert':
        this.eventDuration = 16;
        this.pendingCatEvent = kind;
        break;
    }
  }

  private hideAllEventMeshes() {
    this.whaleGroup.visible = false;
    for (const d of this.dolphinPair) d.visible = false;
    this.turtleGroup.visible = false;
    this.bottleGroup.visible = false;
    this.rainbowGroup.visible = false;
    this.festivalGroup.visible = false;
    for (const m of this.meteors) {
      m.active = false;
      m.mesh.visible = false;
    }
  }

  private pickRandomEvent(clockSnap: WorldTimeSnapshot, plazaDone: boolean): RandomEventKind {
    const h = clockSnap.hourFloat;
    const isNight = h >= 20.5 || h <= 4.5;
    const isDay = h >= 7.0 && h <= 18.0;

    // 22% chance of rare atmospheric/festival event
    if (this.rng() < 0.22) {
      const rarePool: RandomEventKind[] = [];
      if (isNight) rarePool.push('meteor_shower', 'bioluminescent_sea');
      if (isDay) rarePool.push('rainbow', 'petal_wind');
      if (plazaDone) rarePool.push('cat_festival');
      if (rarePool.length > 0) {
        return rarePool[Math.floor(this.rng() * rarePool.length)];
      }
    }

    const commonPool: RandomEventKind[] = [
      'whale_spout',
      'dolphin_swim',
      'turtle_visit',
      'message_bottle',
      'box_cat',
      'group_nap',
      'campfire_fish_roast',
      'cat_concert',
    ];
    return commonPool[Math.floor(this.rng() * commonPool.length)];
  }

  public consumeCatEvent(): CatEventRequest | null {
    const req = this.pendingCatEvent;
    this.pendingCatEvent = null;
    return req;
  }

  public isBioluminescentActive(): boolean {
    return this.activeEvent === 'bioluminescent_sea';
  }

  public isPetalWindActive(): boolean {
    return this.activeEvent === 'petal_wind';
  }

  public update(
    dt: number,
    elapsed: number,
    clockSnap: WorldTimeSnapshot,
    plazaDone: boolean,
    postRainRainbow: boolean,
  ) {
    if (postRainRainbow) {
      this.triggerRainbow();
    }

    if (this.activeEvent === null) {
      this.nextEventCooldown -= dt;
      if (this.nextEventCooldown <= 0) {
        this.startEvent(this.pickRandomEvent(clockSnap, plazaDone));
        // Next random event in 30 to 90 real seconds at 1x speed
        this.nextEventCooldown = 30 + this.rng() * 60;
      }
      return;
    }

    this.eventAge += dt;
    const t = THREE.MathUtils.clamp(this.eventAge / Math.max(1, this.eventDuration), 0, 1);

    switch (this.activeEvent) {
      case 'whale_spout': {
        const ang = t * 1.1 + 0.6;
        const r = 21.5;
        const wx = Math.cos(ang) * r;
        const wz = Math.sin(ang) * r;
        const rise = Math.sin(t * Math.PI) * 0.95 - 0.55;
        this.whaleGroup.position.set(wx, rise, wz);
        this.whaleGroup.rotation.y = -ang;
        const spoutPhase = (t * 3) % 1;
        for (let i = 0; i < this.spoutDrops.length; i++) {
          const d = this.spoutDrops[i];
          const a = (i / this.spoutDrops.length) * Math.PI * 2;
          d.visible = rise > -0.15;
          d.position.set(
            Math.cos(a) * spoutPhase * 0.45,
            0.55 + Math.sin(spoutPhase * Math.PI) * 1.45,
            0.3 + Math.sin(a) * spoutPhase * 0.45,
          );
          d.scale.setScalar(1 - spoutPhase * 0.6);
        }
        break;
      }

      case 'dolphin_swim': {
        for (let i = 0; i < this.dolphinPair.length; i++) {
          const dg = this.dolphinPair[i];
          const ang = t * 1.8 - i * 0.28 + 1.2;
          const r = 14.2 + i * 0.9;
          const dx = Math.cos(ang) * r;
          const dz = Math.sin(ang) * r;
          const leap = Math.sin((t * 6 - i * 0.5) * Math.PI) * 0.72;
          dg.position.set(dx, Math.max(-0.3, leap), dz);
          dg.rotation.y = -ang;
          dg.rotation.x = -Math.cos((t * 6 - i * 0.5) * Math.PI) * 0.55;
        }
        break;
      }

      case 'turtle_visit': {
        // Waddles from SE shallow water (9.8, 7.6) onto sandy cove (8.0, 6.2) & back
        const shoreT = Math.sin(t * Math.PI);
        const tx = THREE.MathUtils.lerp(10.0, 7.9, shoreT);
        const tz = THREE.MathUtils.lerp(7.6, 6.1, shoreT);
        const ty = Math.max(0.06, this.getHeightAt(tx, tz));
        this.turtleGroup.position.set(tx, ty + 0.02, tz);
        this.turtleGroup.rotation.y =
          t < 0.5 ? Math.atan2(-2.1, -1.5) : Math.atan2(2.1, 1.5);
        this.turtleGroup.rotation.z = Math.sin(elapsed * 5.0) * 0.06;
        break;
      }

      case 'message_bottle': {
        const bx = 9.0 + Math.sin(elapsed * 0.9) * 0.08;
        const bz = 6.7 + Math.cos(elapsed * 0.7) * 0.08;
        this.bottleGroup.position.set(bx, 0.14 + Math.sin(elapsed * 2.2) * 0.03, bz);
        this.bottleGroup.rotation.set(0.12, elapsed * 0.35, Math.sin(elapsed * 1.8) * 0.14);
        break;
      }

      case 'rainbow': {
        const fade = Math.sin(t * Math.PI);
        this.rainbowGroup.children.forEach((child) => {
          const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
          mat.opacity = 0.42 * fade;
        });
        break;
      }

      case 'meteor_shower': {
        for (let i = 0; i < this.meteors.length; i++) {
          const m = this.meteors[i];
          if (!m.active && this.rng() < dt * 0.75) {
            m.active = true;
            m.age = 0;
            m.maxAge = 0.9 + this.rng() * 0.5;
            m.mesh.position.set(14 + this.rng() * 14, 16 + this.rng() * 8, -18 - this.rng() * 10);
            m.vx = -15 - this.rng() * 5;
            m.vy = -6 - this.rng() * 3;
            m.vz = 6 + this.rng() * 4;
            m.mesh.visible = true;
            m.mesh.lookAt(
              m.mesh.position.x + m.vx,
              m.mesh.position.y + m.vy,
              m.mesh.position.z + m.vz,
            );
          }
          if (m.active) {
            m.age += dt;
            m.mesh.position.x += m.vx * dt;
            m.mesh.position.y += m.vy * dt;
            m.mesh.position.z += m.vz * dt;
            if (m.age >= m.maxAge) {
              m.active = false;
              m.mesh.visible = false;
            }
          }
        }
        break;
      }

      case 'cat_festival': {
        this.festivalGroup.rotation.y += dt * 0.35;
        break;
      }
    }

    if (this.eventAge >= this.eventDuration) {
      this.hideAllEventMeshes();
      this.activeEvent = null;
    }
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
