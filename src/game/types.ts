export type VoxelMaterialKind =
  | 'grass'
  | 'dirt'
  | 'path'
  | 'sand'
  | 'rock'
  | 'seabed';

export interface TerrainColumn {
  gx: number;
  gz: number;
  wx: number;
  wz: number;
  /** Elevation in integer voxel layers. <= 0 is underwater/seabed, 1 is shoreline/low, >= 2 is upper island */
  elevation: number;
  /** World-space Y height of the top surface of this column */
  surfaceY: number;
  surfaceKind: VoxelMaterialKind;
  isPath: boolean;
  isCampsite: boolean;
  /** Normalized water depth (> 0 when underwater, 0 on land) */
  waterDepth: number;
  /** Distance in grid units to nearest land tile */
  shoreDistance: number;
}

export type PropKind =
  | 'tent'
  | 'campfire'
  | 'crate'
  | 'logs'
  | 'conifer_tree'
  | 'broadleaf_tree'
  | 'bush'
  | 'flower'
  | 'mushroom'
  | 'boulder'
  | 'pebble'
  | 'seashell'
  | 'grass_tuft';

export interface PropPlacement {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  variant: number;
}

export interface IslandTerrainData {
  gridSize: number;
  halfGrid: number;
  voxelSize: number;
  layerHeight: number;
  columns: TerrainColumn[];
  columnMap: Map<string, TerrainColumn>;
  props: PropPlacement[];
  campsiteCenter: { x: number; y: number; z: number };
  shoreTextureData: Uint8Array;
  shoreTextureSize: number;
}

/**
 * Modular world state designed for future idle simulation expansions
 * (villagers, buildings, dynamic weather, island growth).
 */
export interface ResidentSlot {
  id: string;
  name: string;
  role: string;
  position: [number, number, number];
  state: 'idle' | 'wandering' | 'gathering' | 'resting';
}

export interface BuildingSlot {
  id: string;
  kind: string;
  level: number;
  position: [number, number, number];
  rotationY: number;
}

export interface WeatherState {
  timeOfDay: 'morning' | 'day' | 'golden' | 'evening';
  windStrength: number;
  cloudSpeed: number;
  fogDensity: number;
}

export interface IslandWorldState {
  seed: number;
  islandName: string;
  dayCount: number;
  weather: WeatherState;
  residents: ResidentSlot[];
  buildings: BuildingSlot[];
}
