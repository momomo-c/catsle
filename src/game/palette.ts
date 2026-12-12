export const ISLAND_PALETTE = {
  grassLight: '#B8DFA1',
  grassBase: '#93C98B',
  grassShadow: '#73A985',
  foliage: '#86BE91',
  wood: '#B68B68',
  sand: '#F5E3BC',
  rock: '#BCB9AE',
  shallowSea: '#A3E3D7',
  deepSea: '#66BDBE',
  sky: '#DCEDE8',
  cloud: '#FFF9ED',
  tent: '#F2D5AC',
  accent: '#F3A990',
} as const;

export interface GraphicsSettings {
  /** Internal render target resolution scale relative to viewport CSS size (0.25 - 1.0) */
  resolutionScale: number;
  /** Hardware MSAA toggle on offscreen target for side-by-side comparison */
  antialiasing: boolean;
  /** 4x4 Bayer Matrix ordered dithering toggle */
  ditheringEnabled: boolean;
  /** Subtle ordered dither intensity (0.0 - 1.5) */
  ditherStrength: number;
  /** Per-channel color quantization steps (8 - 128, default 64) */
  quantizeSteps: number;
  /** Post color saturation (0.5 - 1.5) */
  saturation: number;
  /** Post brightness multiplier (0.7 - 1.3) */
  brightness: number;
  /** Post contrast multiplier (0.7 - 1.4) */
  contrast: number;
  /** Directional shadow & light contrast intensity (0.0 - 1.5) */
  shadowIntensity: number;
  /** Exponential atmospheric horizon fog density (0.0 - 0.025) */
  fogDensity: number;
  /** Camera downward pitch angle in degrees (15 - 65) */
  cameraPitchDeg: number;
}

export const DEFAULT_GRAPHICS_SETTINGS: GraphicsSettings = {
  resolutionScale: 0.5, // 960x540 on 1920x1080
  antialiasing: false,
  ditheringEnabled: true,
  ditherStrength: 0.42,
  quantizeSteps: 64,
  saturation: 0.94,
  brightness: 1.03,
  contrast: 0.98,
  shadowIntensity: 0.85,
  fogDensity: 0.0058,
  cameraPitchDeg: 33,
};
