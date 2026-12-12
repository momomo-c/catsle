import * as THREE from 'three';
import type { LowPolyOceanHandle } from '../lowPolyOcean';
import type { GraphicsSettings } from '../palette';
import type { WeatherSystem } from './weatherSystem';
import type { WorldTimeSnapshot } from './worldClock';

interface PaletteStop {
  hour: number;
  sky: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  shallowSea: string;
  deepSea: string;
  fogBase: number;
}

const TIME_STOPS: PaletteStop[] = [
  {
    hour: 0, // Deep night
    sky: '#2B3554',
    sunColor: '#98B2E6',
    sunIntensity: 0.34,
    hemiSky: '#4B5B8A',
    hemiGround: '#2D3452',
    hemiIntensity: 0.56,
    ambientColor: '#3E4B73',
    ambientIntensity: 0.44,
    shallowSea: '#3F7D8F',
    deepSea: '#254C66',
    fogBase: 0.0082,
  },
  {
    hour: 5.5, // Dawn (05:00~07:00) - pale lavender sky, sunrise mist
    sky: '#CFC3E3',
    sunColor: '#FFD6BE',
    sunIntensity: 0.75,
    hemiSky: '#DFD2EC',
    hemiGround: '#9894B8',
    hemiIntensity: 0.85,
    ambientColor: '#C5BDD8',
    ambientIntensity: 0.48,
    shallowSea: '#87CBD0',
    deepSea: '#5897AC',
    fogBase: 0.0096,
  },
  {
    hour: 8.0, // Morning (07:00~09:00)
    sky: '#DCEDE8',
    sunColor: '#FFF5E0',
    sunIntensity: 1.18,
    hemiSky: '#E7F6F1',
    hemiGround: '#B7C0DB',
    hemiIntensity: 1.05,
    ambientColor: '#D6EBE6',
    ambientIntensity: 0.48,
    shallowSea: '#A3E3D7',
    deepSea: '#66BDBE',
    fogBase: 0.0058,
  },
  {
    hour: 12.5, // Midday
    sky: '#DDF1EE',
    sunColor: '#FFF9EA',
    sunIntensity: 1.24,
    hemiSky: '#EDF9F6',
    hemiGround: '#BCC7DF',
    hemiIntensity: 1.08,
    ambientColor: '#DCF0EC',
    ambientIntensity: 0.50,
    shallowSea: '#A8E8DC',
    deepSea: '#68C2C4',
    fogBase: 0.0050,
  },
  {
    hour: 16.0, // Afternoon
    sky: '#DCECE6',
    sunColor: '#FFF1D4',
    sunIntensity: 1.15,
    hemiSky: '#E7F3EC',
    hemiGround: '#B8BCD8',
    hemiIntensity: 1.02,
    ambientColor: '#D8E7E1',
    ambientIntensity: 0.48,
    shallowSea: '#A0DFD2',
    deepSea: '#62B6BA',
    fogBase: 0.0056,
  },
  {
    hour: 18.0, // Sunset (17:00~19:00) - pink & apricot sky, golden sea sunlight
    sky: '#F4C5B6',
    sunColor: '#FFBD80',
    sunIntensity: 1.02,
    hemiSky: '#F7D3C4',
    hemiGround: '#B59AB6',
    hemiIntensity: 0.92,
    ambientColor: '#E8C5BA',
    ambientIntensity: 0.48,
    shallowSea: '#B9DFCA',
    deepSea: '#75A9AF',
    fogBase: 0.0068,
  },
  {
    hour: 20.0, // Evening (19:00~21:00) - dusk, warm campfire & lanterns
    sky: '#666B96',
    sunColor: '#9FB3E0',
    sunIntensity: 0.48,
    hemiSky: '#7C81AD',
    hemiGround: '#4B4C70',
    hemiIntensity: 0.68,
    ambientColor: '#666E94',
    ambientIntensity: 0.46,
    shallowSea: '#5C98A3',
    deepSea: '#3A6B82',
    fogBase: 0.0078,
  },
  {
    hour: 22.0, // Night (21:00~23:00) - starry sky
    sky: '#323E61',
    sunColor: '#9AB4E6',
    sunIntensity: 0.36,
    hemiSky: '#526294',
    hemiGround: '#323A5A',
    hemiIntensity: 0.58,
    ambientColor: '#44527A',
    ambientIntensity: 0.44,
    shallowSea: '#448294',
    deepSea: '#28526D',
    fogBase: 0.0080,
  },
  {
    hour: 24.0, // Wrap seamlessly to 0
    sky: '#2B3554',
    sunColor: '#98B2E6',
    sunIntensity: 0.34,
    hemiSky: '#4B5B8A',
    hemiGround: '#2D3452',
    hemiIntensity: 0.56,
    ambientColor: '#3E4B73',
    ambientIntensity: 0.44,
    shallowSea: '#3F7D8F',
    deepSea: '#254C66',
    fogBase: 0.0082,
  },
];

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _skyCol = new THREE.Color();
const _sunCol = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGnd = new THREE.Color();
const _ambCol = new THREE.Color();
const _shallowCol = new THREE.Color();
const _deepCol = new THREE.Color();
const _rainTint = new THREE.Color('#AFC2CC');
const _nightGlowSea = new THREE.Color('#70F0E3');

/**
 * Smoothly blends sky, sun trajectory, shadows, ambient/hemisphere lights, fog,
 * ocean palette, starry sky dome, and campfire glow across the 24-hour cycle and weather.
 */
export class AtmosphereSystem {
  public readonly skyGroup = new THREE.Group();

  private scene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ambientLight: THREE.AmbientLight;
  private fog: THREE.FogExp2;
  private oceanHandle: LowPolyOceanHandle;
  private campfireLights: THREE.PointLight[];

  private starPoints: THREE.Points;
  private starMat: THREE.PointsMaterial;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    ambientLight: THREE.AmbientLight,
    fog: THREE.FogExp2,
    oceanHandle: LowPolyOceanHandle,
    campfireLights: THREE.PointLight[],
  ) {
    this.scene = scene;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.ambientLight = ambientLight;
    this.fog = fog;
    this.oceanHandle = oceanHandle;
    this.campfireLights = campfireLights;

    // Gentle pastel night starfield high in the upper sky dome
    const starCount = 160;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 88;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) + 8;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: '#FFF8DF',
      size: 0.85,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.disposables.push(starGeo, this.starMat);

    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.skyGroup.add(this.starPoints);
  }

  public update(
    elapsed: number,
    clockSnap: WorldTimeSnapshot,
    weather: WeatherSystem,
    settings: GraphicsSettings,
    bioluminescentActive: boolean,
  ) {
    const h = clockSnap.hourFloat;
    let a = TIME_STOPS[0];
    let b = TIME_STOPS[1];
    for (let i = 0; i < TIME_STOPS.length - 1; i++) {
      if (h >= TIME_STOPS[i].hour && h <= TIME_STOPS[i + 1].hour) {
        a = TIME_STOPS[i];
        b = TIME_STOPS[i + 1];
        break;
      }
    }

    const span = Math.max(0.001, b.hour - a.hour);
    const rawT = THREE.MathUtils.clamp((h - a.hour) / span, 0, 1);
    const t = rawT * rawT * (3 - 2 * rawT);

    const lerpColor = (out: THREE.Color, ca: string, cb: string) => {
      _cA.set(ca);
      _cB.set(cb);
      out.copy(_cA).lerp(_cB, t);
    };

    lerpColor(_skyCol, a.sky, b.sky);
    lerpColor(_sunCol, a.sunColor, b.sunColor);
    lerpColor(_hemiSky, a.hemiSky, b.hemiSky);
    lerpColor(_hemiGnd, a.hemiGround, b.hemiGround);
    lerpColor(_ambCol, a.ambientColor, b.ambientColor);
    lerpColor(_shallowCol, a.shallowSea, b.shallowSea);
    lerpColor(_deepCol, a.deepSea, b.deepSea);

    let sunInt = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
    let hemiInt = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
    const ambInt = THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, t);
    let fogDensity = THREE.MathUtils.lerp(a.fogBase, b.fogBase, t);

    // Weather overcast / rain / fog modulations
    const overcast = Math.max(0, weather.getCloudCover() - 0.25);
    const rainAmt = weather.getRainIntensity();
    const fogBoost = weather.getFogBoost();

    _skyCol.lerp(_rainTint, overcast * 0.28 + rainAmt * 0.22);
    _shallowCol.lerp(_rainTint, overcast * 0.18 + rainAmt * 0.16);
    sunInt *= 1 - overcast * 0.28 - rainAmt * 0.18;
    hemiInt *= 1 - overcast * 0.1;
    fogDensity = Math.max(
      settings.fogDensity * 0.65,
      fogDensity + fogBoost * 0.0095 + rainAmt * 0.0032,
    );

    if (bioluminescentActive) {
      _shallowCol.lerp(_nightGlowSea, 0.45);
      _deepCol.lerp(_nightGlowSea, 0.28);
    }

    // Apply sky, fog, lights
    (this.scene.background as THREE.Color).copy(_skyCol);
    this.fog.color.copy(_skyCol);
    this.fog.density = fogDensity;

    // Smooth sun arc from East (+X) through zenith to West (-X), moon arc at night
    const isDay = h >= 5.5 && h <= 19.2;
    const arcT = isDay
      ? (h - 5.5) / (19.2 - 5.5)
      : ((h < 5.5 ? h + 24 : h) - 19.2) / (24 - 19.2 + 5.5);
    const elevation = Math.sin(arcT * Math.PI);
    const sunX = Math.cos(arcT * Math.PI) * 34;
    const sunY = 12 + elevation * 28;
    const sunZ = 16 + Math.sin(arcT * Math.PI) * 4;
    this.sunLight.position.set(sunX, sunY, sunZ);
    this.sunLight.color.copy(_sunCol);
    this.sunLight.intensity = sunInt * settings.shadowIntensity;

    this.hemiLight.color.copy(_hemiSky);
    this.hemiLight.groundColor.copy(_hemiGnd);
    this.hemiLight.intensity = hemiInt;

    this.ambientLight.color.copy(_ambCol);
    this.ambientLight.intensity = ambInt;

    // Ocean palette sync
    this.oceanHandle.setThemeColors(
      _shallowCol,
      _deepCol,
      bioluminescentActive ? 0.38 : 0.0,
    );

    // Night factor (19:00 -> 05:00) for lamps, campfire, and stars
    const nightFactor = this.computeNightFactor(h);
    const starVis = this.computeStarVisibility(h) * (1 - overcast * 0.75);
    this.starMat.opacity = starVis * 0.85;
    this.starPoints.visible = starVis > 0.02;
    this.starPoints.rotation.y = elapsed * 0.006;

    // Campfire glows warmer & brighter during evening/night & winter
    const seasonCampBoost = clockSnap.season === 'winter' ? 0.35 : 0;
    for (const light of this.campfireLights) {
      light.intensity =
        0.48 +
        nightFactor * 0.78 +
        seasonCampBoost +
        Math.sin(elapsed * 6.5) * 0.1;
    }
  }

  public getNightLightFactor(hourFloat: number): number {
    return this.computeNightFactor(hourFloat);
  }

  private computeNightFactor(h: number): number {
    if (h >= 19 && h <= 23.99) {
      return THREE.MathUtils.clamp((h - 18.5) / 1.5, 0, 1);
    }
    if (h >= 0 && h < 6) {
      return THREE.MathUtils.clamp((6 - h) / 1.5, 0, 1);
    }
    if (h >= 18 && h < 19) {
      return THREE.MathUtils.clamp((h - 18) / 1.0, 0, 0.5);
    }
    return 0;
  }

  private computeStarVisibility(h: number): number {
    if (h >= 20.5) return THREE.MathUtils.clamp((h - 20.5) / 1.2, 0, 1);
    if (h <= 5.5) return THREE.MathUtils.clamp((5.5 - h) / 1.2, 0, 1);
    return 0;
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
  }
}
