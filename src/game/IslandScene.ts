import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildLowPolyIsland } from './lowPolyTerrain';
import { buildLowPolyProps } from './lowPolyProps';
import { createLowPolyOcean } from './lowPolyOcean';
import { PixelRenderPipeline } from './pixelPipeline';
import { DEFAULT_GRAPHICS_SETTINGS, ISLAND_PALETTE, type GraphicsSettings } from './palette';
import { CatResidentController } from './cat/catAI';
import { CHEESE_APPEARANCE, CHEESE_PERSONALITY, type CatInfoCardData } from './cat/catTypes';
import { VillageStorage } from './resources/villageStorage';
import { ResourceWorld } from './resources/resourceWorld';
import { SEASON_LABELS, WorldClock } from './world/worldClock';
import { WEATHER_LABELS, WeatherSystem, type WeatherKind } from './world/weatherSystem';
import { SeasonSystem } from './world/seasonSystem';
import { AtmosphereSystem } from './world/atmosphereSystem';
import { IslandExpansionManager, type ProjectId } from './world/islandExpansion';
import { NatureDetailsManager } from './world/natureDetails';
import { RandomEventManager, type RandomEventKind } from './world/eventSystem';
import type { SoundManager } from './audio/soundManager';
import type { IslandSaveData, UserSettingsSave } from './save/saveSystem';

// Pre-allocated math helpers outside the render loop (zero GC)
const _targetCenter = new THREE.Vector3(0.3, 1.1, 0.3);
const _overviewCenter = new THREE.Vector3(0.2, 1.0, 0.2);
const _spherical = new THREE.Spherical();
const _offset = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _deltaTarget = new THREE.Vector3();
const _catPos = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();

const INITIAL_DISTANCE = 62;
const INITIAL_AZIMUTH_RAD = THREE.MathUtils.degToRad(38);
const INITIAL_ZOOM = 1.0;
const BASE_FRUSTUM_SIZE = 38;

export type TimeSpeed = 0 | 1 | 2 | 5 | 10;

interface ScenicShot {
  target: THREE.Vector3;
  zoom: number;
  azimuth: number;
  pitchDeg: number;
  followCat?: boolean;
}

const MILESTONE_NEWS: Record<ProjectId, string> = {
  plaza: '마을 광장이 완성되었어요. 물고기 섬이 모습을 드러냈어요!',
  bridge_fish: '물고기 섬으로 가는 나무 다리가 놓였어요.',
  bridge_flower: '꽃잠 섬으로 가는 나무 다리가 놓였어요.',
  bridge_wheat: '밀밭 섬으로 가는 나무 다리가 놓였어요.',
  bridge_star: '별빛 섬으로 가는 나무 다리가 완성되었어요!',
};

const EVENT_NEWS: Record<RandomEventKind, string> = {
  whale_spout: '먼 바다에 커다란 고래가 물보라를 뿜었어요.',
  dolphin_swim: '돌고래 두 마리가 섬 주위를 경쾌하게 헤엄치고 있어요.',
  turtle_visit: '느긋한 바다거북이 모래사장에 놀러 왔어요.',
  message_bottle: '파도를 타고 작은 유리병 편지가 해변에 닿았어요.',
  rainbow: '하늘 너머로 파스텔 무지개가 떠올랐어요.',
  meteor_shower: '밤하늘에 반짝이는 별똥별이 떨어지고 있어요.',
  bioluminescent_sea: '밤바다가 영롱한 푸른빛으로 빛나기 시작했어요.',
  petal_wind: '섬 위로 포근한 꽃잎 바람이 불어오고 있어요.',
  cat_festival: '마을 광장에 알록달록한 축제 등불이 켜졌어요.',
  box_cat: '치즈가 나무 상자 안에서 아늑한 자리를 찾았어요.',
  group_nap: '나무 그늘 아래에서 포근한 낮잠 시간이에요.',
  campfire_fish_roast: '모닥불에서 고소한 생선 굽는 냄새가 피어올라요.',
  cat_concert: '치즈가 신나는 리듬에 맞춰 작은 연주를 해요.',
};

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface WorldHudInfo {
  day: number;
  timeStr: string;
  seasonLabel: string;
  weather: WeatherKind;
  weatherLabel: string;
  catCount: number;
}

export interface IslandSceneCallbacks {
  onZoomChange?: (zoom: number) => void;
  onLowResChange?: (size: { width: number; height: number }) => void;
  onPitchChange?: (pitchDeg: number) => void;
  onWorldInfoChange?: (info: WorldHudInfo) => void;
  onCatClicked?: (info: CatInfoCardData) => void;
  onCatInfoUpdate?: (info: CatInfoCardData) => void;
  onFollowCatChange?: (following: boolean) => void;
  onIslandNews?: (message: string) => void;
  onMilestoneSaved?: () => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export class IslandScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private pipeline: PixelRenderPipeline;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private controls: OrbitControls;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private isSoftwareGl: boolean;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private seed: number;
  private settings: GraphicsSettings;
  private lastEmittedPitch: number;
  private targetZoom: number | null = null;
  private cameraMode: 'free' | 'reset' | 'overview' | 'appreciation' = 'free';
  private followCat = false;
  private timeSpeed: TimeSpeed = 1;
  private simElapsed = 0;

  // Appreciation mode shot state
  private scenicShots: ScenicShot[] = [];
  private activeShotIdx = 0;
  private shotTimer = 16;

  // Core simulation refs for serialization, speed & interaction
  private worldClock: WorldClock;
  private weatherSystem: WeatherSystem;
  private villageStorage: VillageStorage;
  private expansion: IslandExpansionManager;
  private cheeseController: CatResidentController;
  private catHitMesh: THREE.Mesh;
  private soundManager: SoundManager | null;

  private callbacks: IslandSceneCallbacks;
  private cleanupAssets: () => void = () => {};
  private cleanupListeners: () => void = () => {};

  constructor(
    container: HTMLElement,
    seed = 202604,
    initialSettings: GraphicsSettings = DEFAULT_GRAPHICS_SETTINGS,
    callbacks: IslandSceneCallbacks = {},
    initialSave?: IslandSaveData,
    soundManager?: SoundManager,
  ) {
    this.container = container;
    this.seed = seed;
    this.settings = { ...initialSettings };
    this.lastEmittedPitch = initialSettings.cameraPitchDeg;
    this.callbacks = callbacks;
    this.soundManager = soundManager ?? null;
    this.isSoftwareGl = detectSoftwareWebGL();

    // 1. Renderer with antialias: false (no MSAA on main canvas)
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.imageRendering = 'pixelated';
    container.appendChild(this.renderer.domElement);

    // 2. Low-Resolution RenderTarget + NearestFilter + Bayer Dithering Pipeline
    this.pipeline = new PixelRenderPipeline(
      this.renderer,
      width,
      height,
      this.settings,
      this.isSoftwareGl,
    );
    this.callbacks.onLowResChange?.(this.pipeline.getLowResSize());

    // 3. Scene, Pastel Mint-Cream Sky & Horizon Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ISLAND_PALETTE.sky);
    this.fog = new THREE.FogExp2(ISLAND_PALETTE.sky, this.settings.fogDensity);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.25;
    pmrem.dispose();

    // 4. Orthographic Isometric Camera
    const { halfW, halfH } = this.computeFrustum(width, height);
    this.camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.5, 240);
    this.applyCameraPose(this.settings.cameraPitchDeg, INITIAL_AZIMUTH_RAD);
    this.camera.zoom = INITIAL_ZOOM;
    this.camera.updateProjectionMatrix();

    // 5. OrbitControls (left rotate, right pan, wheel zoom, mobile pinch/rotate)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(_targetCenter);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.7;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.75;
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = false;
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(22);
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(72);
    this.controls.minZoom = 0.42;
    this.controls.maxZoom = 2.6;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };
    this.controls.update();

    const onControlStart = () => {
      if (this.cameraMode !== 'appreciation') {
        this.cameraMode = 'free';
      }
      this.targetZoom = null;
    };
    const onControlChange = () => {
      this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -16.5, 16.5);
      this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -16.5, 16.5);
      this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, 0.8, 3.0);
      this.callbacks.onZoomChange?.(this.camera.zoom);
      _offset.copy(this.camera.position).sub(this.controls.target);
      _spherical.setFromVector3(_offset);
      const pitchDeg = THREE.MathUtils.clamp(
        Math.round(90 - THREE.MathUtils.radToDeg(_spherical.phi)),
        15,
        65,
      );
      this.lastEmittedPitch = pitchDeg;
      this.callbacks.onPitchChange?.(pitchDeg);
    };
    this.controls.addEventListener('start', onControlStart);
    this.controls.addEventListener('change', onControlChange);

    // 6. Soft Milky Pastel Lighting
    const ambientLight = new THREE.AmbientLight('#D6EBE6', 0.48);
    this.scene.add(ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#E7F6F1', '#B7C0DB', 1.05);
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFF5E0', 1.18 * this.settings.shadowIntensity);
    this.sunLight.position.set(24, 34, 18);
    this.sunLight.castShadow = !this.isSoftwareGl && this.settings.shadowIntensity > 0.02;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 90;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = 4;
    this.scene.add(this.sunLight);

    const coolRimLight = new THREE.DirectionalLight('#C8D9F2', 0.36);
    coolRimLight.position.set(-22, 16, -20);
    this.scene.add(coolRimLight);

    // 7. Build Low-Poly Island, Organic Props & Pastel Ocean
    const islandData = buildLowPolyIsland(seed);
    this.scene.add(islandData.terrainGroup);

    const propsHandle = buildLowPolyProps(islandData.props, seed);
    this.scene.add(propsHandle.root);

    const oceanHandle = createLowPolyOcean(
      islandData.shoreTextureData,
      islandData.shoreTextureSize,
      islandData.worldSpan,
    );
    this.scene.add(oceanHandle.group);

    // 7b. Village Shared Storage Depot
    const storageX = 2.45;
    const storageZ = -0.65;
    this.villageStorage = new VillageStorage(
      storageX,
      islandData.getHeightAt(storageX, storageZ),
      storageZ,
      0.15,
    );
    this.scene.add(this.villageStorage.root);

    // 7c. World Time, Weather, Seasons, Expansion Islands, Nature Details & Events
    this.worldClock = new WorldClock(1, 8, 0, this.timeSpeed);
    if (initialSave) {
      this.worldClock.setTotalGameMinutes(initialSave.totalGameMinutes);
    }
    const initialSnap = this.worldClock.getSnapshot();
    this.weatherSystem = new WeatherSystem(seed, initialSnap.totalGameMinutes);
    this.scene.add(this.weatherSystem.root);

    this.expansion = new IslandExpansionManager(islandData, seed);
    this.scene.add(this.expansion.root);

    const seasonSystem = new SeasonSystem(islandData.props, islandData.getHeightAt, seed);
    seasonSystem.bindSceneMaterials(this.scene);
    this.scene.add(seasonSystem.root);

    const atmosphere = new AtmosphereSystem(
      this.scene,
      this.sunLight,
      this.hemiLight,
      ambientLight,
      this.fog,
      oceanHandle,
      propsHandle.campfireLights,
    );
    this.scene.add(atmosphere.skyGroup);

    const natureDetails = new NatureDetailsManager(this.expansion.getHeightAt, seed);
    this.scene.add(natureDetails.root);

    const eventManager = new RandomEventManager(this.expansion.getHeightAt, seed);
    this.scene.add(eventManager.root);

    const propObstacles = islandData.props
      .filter((p) => p.kind !== 'water_rock' && p.kind !== 'grass_tuft' && p.kind !== 'flower')
      .map((p) => {
        let r = 0.45;
        if (p.kind === 'tent') r = 1.05;
        else if (p.kind === 'campfire') r = 0.65;
        else if (p.kind === 'crate') r = 0.48;
        else if (p.kind === 'logs') r = 0.58;
        else if (p.kind === 'broadleaf_tree' || p.kind === 'pine_tree') r = 0.62 * p.scale;
        else if (p.kind === 'boulder') r = 0.65 * p.scale;
        else if (p.kind === 'bush') r = 0.44 * p.scale;
        return { x: p.x, z: p.z, r };
      });
    propObstacles.push({ x: storageX + 0.15, z: storageZ, r: 0.62 });
    propObstacles.push({
      x: this.expansion.plazaCenter.x,
      z: this.expansion.plazaCenter.y,
      r: 0.95,
    });

    const isNodeWalkable = (wx: number, wz: number) => {
      if (Math.hypot(wx + 1.0, wz + 0.5) > 13.8) return false;
      const h = islandData.getHeightAt(wx, wz);
      if (h < 0.24) return false;
      const hDx = Math.abs(
        islandData.getHeightAt(wx + 0.35, wz) - islandData.getHeightAt(wx - 0.35, wz),
      );
      const hDz = Math.abs(
        islandData.getHeightAt(wx, wz + 0.35) - islandData.getHeightAt(wx, wz - 0.35),
      );
      if (Math.hypot(hDx, hDz) > 0.52) return false;
      for (const o of propObstacles) {
        if (Math.hypot(wx - o.x, wz - o.z) < o.r + 0.24) return false;
      }
      return true;
    };

    const resourceWorld = new ResourceWorld(islandData, isNodeWalkable, seed);
    this.scene.add(resourceWorld.root);

    // 7d. First Island Resident: Cheese
    this.cheeseController = new CatResidentController(
      islandData,
      resourceWorld,
      this.villageStorage,
      CHEESE_APPEARANCE,
      CHEESE_PERSONALITY,
      seed,
      {
        worldClock: this.worldClock,
        weatherSystem: this.weatherSystem,
        expansion: this.expansion,
        eventManager,
      },
    );
    this.scene.add(this.cheeseController.rig.root);
    this.scene.add(this.cheeseController.effects.root);

    // Invisible generous hit-sphere attached to Cheese for effortless click/tap selection
    const hitGeo = new THREE.SphereGeometry(0.56, 8, 6);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    this.catHitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.catHitMesh.position.set(0, 0.34, 0);
    this.catHitMesh.castShadow = false;
    this.catHitMesh.receiveShadow = false;
    this.cheeseController.rig.root.add(this.catHitMesh);

    // Hydrate saved state if provided
    if (initialSave) {
      this.weatherSystem.hydrate(initialSave.weather, initialSave.nextWeatherGameMinute);
      this.villageStorage.setCounts(initialSave.resources);
      this.expansion.hydrate({
        projects: initialSave.projects,
        unlockedIslands: initialSave.unlockedIslands,
      });
      this.cheeseController.hydrate(initialSave.cat);
    }

    // Wire real island news & sound hooks
    this.expansion.setMilestoneListener((projectId) => {
      this.soundManager?.playBuildComplete();
      this.callbacks.onIslandNews?.(MILESTONE_NEWS[projectId]);
      this.callbacks.onMilestoneSaved?.();
    });

    eventManager.setEventListener((kind) => {
      this.callbacks.onIslandNews?.(EVENT_NEWS[kind]);
      if (kind === 'box_cat' || kind === 'cat_concert' || kind === 'cat_festival') {
        this.soundManager?.playMeow();
      }
    });

    this.cheeseController.setSoundHooks({
      onStep: (heavy) => this.soundManager?.playStep(heavy),
      onFishCast: () => this.soundManager?.playFishCast(),
      onFishSplash: () => this.soundManager?.playFishSplash(),
      onFishCatch: () => this.soundManager?.playFishCatch(),
      onPurr: () => this.soundManager?.playPurr(),
      onMeow: () => this.soundManager?.playMeow(),
    });

    let lastHudKey = '';
    const emitHudInfo = () => {
      const snap = this.worldClock.getSnapshot();
      const w = this.weatherSystem.getWeather();
      const hh = String(snap.hour).padStart(2, '0');
      const mm = String(snap.minute).padStart(2, '0');
      const key = `${snap.day}-${hh}:${mm}-${snap.season}-${w}`;
      if (key !== lastHudKey) {
        lastHudKey = key;
        this.callbacks.onWorldInfoChange?.({
          day: snap.day,
          timeStr: `${hh}:${mm}`,
          seasonLabel: SEASON_LABELS[snap.season],
          weather: w,
          weatherLabel: WEATHER_LABELS[w],
          catCount: 1,
        });
      }
    };
    emitHudInfo();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 8. Pointer Click Raycasting & Window Listeners
    const canvas = this.renderer.domElement;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let pointerDownTime = 0;

    const onPointerDown = (e: PointerEvent) => {
      this.soundManager?.unlock();
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      pointerDownTime = performance.now();

      // Right-drag pan detaches follow-cat mode gracefully
      if (e.button === 2 && this.followCat) {
        this.followCat = false;
        this.callbacks.onFollowCatChange?.(false);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (this.cameraMode === 'appreciation') return;
      if (e.button !== 0) return;
      const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      const elapsedMs = performance.now() - pointerDownTime;
      if (moveDist > 7 || elapsedMs > 450) return;

      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _pointerNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      _raycaster.setFromCamera(_pointerNdc, this.camera);
      const hits = _raycaster.intersectObjects(
        [this.catHitMesh, this.cheeseController.rig.root],
        true,
      );
      if (hits.length > 0) {
        this.cheeseController.onPlayerInteract();
        const day = this.worldClock.getSnapshot().day;
        this.callbacks.onCatClicked?.(this.cheeseController.getInfoCardData(day));
      }
    };

    const onResize = () => this.handleResize();
    window.addEventListener('resize', onResize);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);

    const onLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
      this.callbacks.onContextLost?.();
    };
    const onRestored = () => {
      this.callbacks.onContextRestored?.();
      this.startLoop();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    this.cleanupListeners = () => {
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      this.controls.removeEventListener('start', onControlStart);
      this.controls.removeEventListener('change', onControlChange);
    };

    this.cleanupAssets = () => {
      hitGeo.dispose();
      hitMat.dispose();
      this.cheeseController.dispose();
      resourceWorld.dispose();
      this.villageStorage.dispose();
      eventManager.dispose();
      natureDetails.dispose();
      atmosphere.dispose();
      seasonSystem.dispose();
      this.expansion.dispose();
      this.weatherSystem.dispose();
      islandData.dispose();
      propsHandle.dispose();
      oceanHandle.dispose();
      envTex.dispose();
    };

    // 9. Animation Loop (Camera/UI/Audio run at real time `delta`; World Sim uses `simDelta`)
    let catUpdateTimer = 0;
    const tick = () => {
      if (this.disposed) return;

      const delta = Math.min(this.clock.getDelta(), 0.1);
      const simDelta = this.timeSpeed === 0 ? 0 : delta * this.timeSpeed;
      this.simElapsed += simDelta;

      // Camera Choreography (always normal speed!)
      this.updateCameraChoreography(delta);
      this.controls.update();

      // Advance simulation systems when not paused
      if (simDelta > 0) {
        this.worldClock.setTimeScale(this.timeSpeed);
        this.worldClock.advance(delta);
        const clockSnap = this.worldClock.getSnapshot();
        this.weatherSystem.update(simDelta, clockSnap);
        const postRainRainbow = this.weatherSystem.consumeRainbowTrigger();
        eventManager.update(
          simDelta,
          this.simElapsed,
          clockSnap,
          this.expansion.isPlazaCompleted(),
          postRainRainbow,
        );

        const bioActive = eventManager.isBioluminescentActive();
        const petalWindActive = eventManager.isPetalWindActive();
        atmosphere.update(
          this.simElapsed,
          clockSnap,
          this.weatherSystem,
          this.settings,
          bioActive,
        );
        seasonSystem.update(simDelta, this.simElapsed, clockSnap.season, petalWindActive);
        this.expansion.update(
          simDelta,
          this.simElapsed,
          atmosphere.getNightLightFactor(clockSnap.hourFloat),
          clockSnap.season,
          (shoreData) => oceanHandle.updateShoreData(shoreData),
        );
        natureDetails.update(
          simDelta,
          this.simElapsed,
          clockSnap.hourFloat,
          this.weatherSystem.getCloudCover(),
          this.weatherSystem.getRainIntensity(),
        );

        oceanHandle.update(this.simElapsed);

        const windAmp = petalWindActive ? 0.055 : 0.028;
        for (let i = 0; i < propsHandle.swayingTrees.length; i++) {
          const t = propsHandle.swayingTrees[i];
          t.canopyGroup.rotation.z = Math.sin(this.simElapsed * 1.1 + t.phase) * windAmp;
          t.canopyGroup.rotation.x =
            Math.cos(this.simElapsed * 0.85 + t.phase * 1.2) * (windAmp * 0.72);
        }

        const cloudVisScale = 0.88 + this.weatherSystem.getCloudCover() * 0.28;
        for (let i = 0; i < propsHandle.clouds.length; i++) {
          const c = propsHandle.clouds[i];
          c.group.position.x +=
            c.speed * simDelta * (1 + this.weatherSystem.getCloudCover() * 0.35);
          c.group.position.y = c.baseY + Math.sin(this.simElapsed * 0.4 + c.phase) * 0.14;
          c.group.scale.setScalar(cloudVisScale);
          if (c.group.position.x > 42) {
            c.group.position.x = -42;
          }
        }

        resourceWorld.update(simDelta);

        // Sub-step autonomous cat AI smoothly even at 5x/10x speeds
        const subSteps = Math.min(8, Math.max(1, Math.ceil(simDelta / 0.045)));
        const stepDt = simDelta / subSteps;
        for (let s = 0; s < subSteps; s++) {
          this.cheeseController.update(stepDt, this.simElapsed);
        }
      } else {
        // Still run atmosphere once at initial load if needed, otherwise keep frozen peacefully
        const clockSnap = this.worldClock.getSnapshot();
        atmosphere.update(
          this.simElapsed,
          clockSnap,
          this.weatherSystem,
          this.settings,
          eventManager.isBioluminescentActive(),
        );
      }

      emitHudInfo();

      // Feed real-time ambience (never accelerated by game speed)
      const clockNow = this.worldClock.getSnapshot();
      this.soundManager?.updateWorldAmbience(
        clockNow.hourFloat,
        this.weatherSystem.getRainIntensity(),
        this.weatherSystem.getCloudCover(),
      );

      // Refresh live Cat Info Card ~2.5 times/sec
      catUpdateTimer += delta;
      if (catUpdateTimer >= 0.4) {
        catUpdateTimer = 0;
        this.callbacks.onCatInfoUpdate?.(this.cheeseController.getInfoCardData(clockNow.day));
      }

      this.pipeline.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.tickFn = tick;
    this.startLoop();
  }

  private tickFn: () => void = () => {};

  private updateCameraChoreography(delta: number) {
    if (this.cameraMode === 'appreciation') {
      this.shotTimer -= delta;
      if (this.shotTimer <= 0 || this.scenicShots.length === 0) {
        this.buildScenicShotPool();
        this.activeShotIdx = (this.activeShotIdx + 1) % this.scenicShots.length;
        this.shotTimer = 14 + Math.random() * 9; // 14-23 real seconds per shot
      }

      const shot = this.scenicShots[this.activeShotIdx];
      if (shot) {
        if (shot.followCat) {
          this.cheeseController.getWorldPosition(_catPos);
          _desiredTarget.set(_catPos.x, _catPos.y + 0.35, _catPos.z);
        } else {
          _desiredTarget.copy(shot.target);
        }
        shot.azimuth += delta * 0.032; // Gentle cinematic drift

        this.controls.target.lerp(_desiredTarget, Math.min(1, delta * 1.4));
        const targetPolar = THREE.MathUtils.degToRad(90 - shot.pitchDeg);
        _offset.copy(this.camera.position).sub(this.controls.target);
        _spherical.setFromVector3(_offset);
        _spherical.radius = THREE.MathUtils.damp(_spherical.radius, INITIAL_DISTANCE, 2.2, delta);
        _spherical.phi = THREE.MathUtils.damp(_spherical.phi, targetPolar, 2.2, delta);

        let dTheta = shot.azimuth - _spherical.theta;
        while (dTheta > Math.PI) dTheta -= Math.PI * 2;
        while (dTheta < -Math.PI) dTheta += Math.PI * 2;
        _spherical.theta += dTheta * (1 - Math.exp(-1.6 * delta));

        _offset.setFromSpherical(_spherical);
        this.camera.position.copy(this.controls.target).add(_offset);
        this.camera.zoom = THREE.MathUtils.damp(this.camera.zoom, shot.zoom, 1.8, delta);
        this.camera.updateProjectionMatrix();
        this.callbacks.onZoomChange?.(this.camera.zoom);
      }
      return;
    }

    if (this.followCat) {
      this.cheeseController.getWorldPosition(_catPos);
      _desiredTarget.set(_catPos.x, Math.max(0.95, _catPos.y + 0.32), _catPos.z);
      _deltaTarget.copy(_desiredTarget).sub(this.controls.target);
      const blend = 1 - Math.exp(-5.5 * delta);
      _deltaTarget.multiplyScalar(blend);
      this.controls.target.add(_deltaTarget);
      this.camera.position.add(_deltaTarget);
    }

    if (this.cameraMode === 'reset' || this.cameraMode === 'overview') {
      const destTarget = this.cameraMode === 'overview' ? _overviewCenter : _targetCenter;
      const destZoom = this.cameraMode === 'overview' ? 0.56 : INITIAL_ZOOM;
      const destPitch = this.cameraMode === 'overview' ? 37 : this.settings.cameraPitchDeg;

      this.controls.target.lerp(destTarget, Math.min(1, delta * 5.8));
      const targetPolar = THREE.MathUtils.degToRad(90 - destPitch);
      _offset.copy(this.camera.position).sub(this.controls.target);
      _spherical.setFromVector3(_offset);
      _spherical.radius = THREE.MathUtils.damp(_spherical.radius, INITIAL_DISTANCE, 5.5, delta);
      _spherical.phi = THREE.MathUtils.damp(_spherical.phi, targetPolar, 5.5, delta);

      let dTheta = INITIAL_AZIMUTH_RAD - _spherical.theta;
      while (dTheta > Math.PI) dTheta -= Math.PI * 2;
      while (dTheta < -Math.PI) dTheta += Math.PI * 2;
      _spherical.theta += dTheta * (1 - Math.exp(-5.5 * delta));

      _offset.setFromSpherical(_spherical);
      this.camera.position.copy(this.controls.target).add(_offset);
      this.camera.zoom = THREE.MathUtils.damp(this.camera.zoom, destZoom, 5.8, delta);
      this.camera.updateProjectionMatrix();
      this.callbacks.onZoomChange?.(this.camera.zoom);

      if (
        this.controls.target.distanceTo(destTarget) < 0.03 &&
        Math.abs(_spherical.phi - targetPolar) < 0.005 &&
        Math.abs(dTheta) < 0.005 &&
        Math.abs(this.camera.zoom - destZoom) < 0.005
      ) {
        this.controls.target.copy(destTarget);
        this.cameraMode = 'free';
      }
      return;
    }

    if (this.targetZoom !== null) {
      this.camera.zoom = THREE.MathUtils.damp(this.camera.zoom, this.targetZoom, 8.0, delta);
      this.camera.updateProjectionMatrix();
      this.callbacks.onZoomChange?.(this.camera.zoom);
      if (Math.abs(this.camera.zoom - this.targetZoom) < 0.003) {
        this.camera.zoom = this.targetZoom;
        this.camera.updateProjectionMatrix();
        this.targetZoom = null;
      }
    }
  }

  private buildScenicShotPool() {
    const unlocked = new Set(this.expansion.getUnlockedOuterIslandIds());
    const shots: ScenicShot[] = [
      {
        target: new THREE.Vector3(0, 1.1, 0),
        zoom: 1.55,
        azimuth: 0.65,
        pitchDeg: 28,
        followCat: true,
      },
      {
        target: new THREE.Vector3(0.4, 1.1, 0.2),
        zoom: 1.25,
        azimuth: -0.6,
        pitchDeg: 31,
      },
      {
        target: new THREE.Vector3(2.2, 1.0, 2.0),
        zoom: 0.85,
        azimuth: 0.85,
        pitchDeg: 24,
      },
    ];

    if (unlocked.has('fish')) {
      shots.push({
        target: new THREE.Vector3(17.0, 0.9, 2.8),
        zoom: 1.35,
        azimuth: 0.55,
        pitchDeg: 30,
      });
    }
    if (unlocked.has('flower')) {
      shots.push({
        target: new THREE.Vector3(-6.6, 1.0, 14.0),
        zoom: 1.35,
        azimuth: -0.7,
        pitchDeg: 32,
      });
    }
    if (unlocked.has('wheat')) {
      shots.push({
        target: new THREE.Vector3(9.4, 1.1, -13.0),
        zoom: 1.32,
        azimuth: 2.3,
        pitchDeg: 31,
      });
    }
    if (unlocked.has('star')) {
      shots.push({
        target: new THREE.Vector3(-11.4, 1.2, -13.0),
        zoom: 1.35,
        azimuth: -2.4,
        pitchDeg: 29,
      });
    }

    this.scenicShots = shots;
  }

  private computeFrustum(width: number, height: number) {
    const aspect = width / Math.max(1, height);
    const frustum =
      aspect < 1.1
        ? BASE_FRUSTUM_SIZE / Math.max(0.55, aspect * 0.92)
        : BASE_FRUSTUM_SIZE;
    return {
      halfW: (frustum * aspect) / 2,
      halfH: frustum / 2,
    };
  }

  private applyCameraPose(pitchDeg: number, azimuthRad: number) {
    const polarRad = THREE.MathUtils.degToRad(90 - THREE.MathUtils.clamp(pitchDeg, 15, 68));
    _spherical.set(INITIAL_DISTANCE, polarRad, azimuthRad);
    _offset.setFromSpherical(_spherical);
    this.camera.position.copy(_targetCenter).add(_offset);
    this.camera.lookAt(_targetCenter);
  }

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const { halfW, halfH } = this.computeFrustum(width, height);

    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.pipeline.resize(width, height);
    this.callbacks.onLowResChange?.(this.pipeline.getLowResSize());
  }

  public updateGraphicsSettings(next: GraphicsSettings) {
    const pitchChangedFromPanel =
      Math.abs(next.cameraPitchDeg - this.settings.cameraPitchDeg) > 0.1 &&
      Math.abs(next.cameraPitchDeg - this.lastEmittedPitch) > 0.1;
    this.settings = { ...next };

    this.pipeline.updateSettings(this.settings);
    this.callbacks.onLowResChange?.(this.pipeline.getLowResSize());

    this.sunLight.intensity = 1.18 * this.settings.shadowIntensity;
    this.sunLight.castShadow = !this.isSoftwareGl && this.settings.shadowIntensity > 0.02;
    this.hemiLight.intensity = 1.15 - this.settings.shadowIntensity * 0.12;
    this.fog.density = this.settings.fogDensity;

    if (pitchChangedFromPanel) {
      this.lastEmittedPitch = next.cameraPitchDeg;
      this.cameraMode = 'free';
      _offset.copy(this.camera.position).sub(this.controls.target);
      _spherical.setFromVector3(_offset);
      _spherical.phi = THREE.MathUtils.degToRad(
        90 - THREE.MathUtils.clamp(next.cameraPitchDeg, 15, 68),
      );
      _offset.setFromSpherical(_spherical);
      this.camera.position.copy(this.controls.target).add(_offset);
      this.controls.update();
    }
  }

  public setTimeSpeed(speed: TimeSpeed) {
    this.timeSpeed = speed;
    this.worldClock.setTimeScale(speed);
  }

  public setFollowCat(enabled: boolean) {
    this.followCat = enabled;
    this.callbacks.onFollowCatChange?.(enabled);
    if (enabled) {
      this.cameraMode = 'free';
      if (this.camera.zoom < 1.35) {
        this.targetZoom = 1.5;
      }
      this.cheeseController.onPlayerInteract();
    }
  }

  public viewWholeIsland() {
    this.followCat = false;
    this.callbacks.onFollowCatChange?.(false);
    this.targetZoom = null;
    this.cameraMode = 'overview';
  }

  public setAppreciationMode(enabled: boolean) {
    if (enabled) {
      this.followCat = false;
      this.callbacks.onFollowCatChange?.(false);
      this.buildScenicShotPool();
      this.activeShotIdx = 0;
      this.shotTimer = 16;
      this.cameraMode = 'appreciation';
    } else if (this.cameraMode === 'appreciation') {
      this.cameraMode = 'free';
    }
  }

  public resetCamera() {
    this.followCat = false;
    this.callbacks.onFollowCatChange?.(false);
    this.targetZoom = null;
    this.settings.cameraPitchDeg = DEFAULT_GRAPHICS_SETTINGS.cameraPitchDeg;
    this.lastEmittedPitch = DEFAULT_GRAPHICS_SETTINGS.cameraPitchDeg;
    this.callbacks.onPitchChange?.(DEFAULT_GRAPHICS_SETTINGS.cameraPitchDeg);
    this.cameraMode = 'reset';
  }

  public adjustZoom(factor: number) {
    this.cameraMode = 'free';
    const base = this.targetZoom ?? this.camera.zoom;
    this.targetZoom = THREE.MathUtils.clamp(
      base * factor,
      this.controls.minZoom,
      this.controls.maxZoom,
    );
  }

  public getSaveSnapshot(islandName: string, settings: UserSettingsSave): IslandSaveData {
    const clockSnap = this.worldClock.getSnapshot();
    const weatherSnap = this.weatherSystem.serialize();
    const expSnap = this.expansion.serialize();
    return {
      version: 1,
      islandName,
      seed: this.seed,
      lastSavedAt: Date.now(),
      totalGameMinutes: Number(clockSnap.totalGameMinutes.toFixed(2)),
      weather: weatherSnap.weather,
      nextWeatherGameMinute: weatherSnap.nextChangeGameMinute,
      resources: this.villageStorage.getSnapshot(),
      projects: expSnap.projects,
      unlockedIslands: expSnap.unlockedIslands,
      cat: this.cheeseController.serialize(),
      settings,
    };
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    this.stopLoop();
    this.clock.start();
    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(this.tickFn, 0);
    } else {
      this.frameId = requestAnimationFrame(this.tickFn);
    }
  }

  private stopLoop() {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  }

  public dispose() {
    this.disposed = true;
    this.stopLoop();
    this.cleanupListeners();
    this.controls.dispose();
    this.pipeline.dispose();
    this.cleanupAssets();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
