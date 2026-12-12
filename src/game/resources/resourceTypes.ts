export type ResourceKind = 'wood' | 'stone' | 'fish' | 'berry';

export type ResourceCounts = Record<ResourceKind, number>;

export interface ResourceNode {
  id: string;
  kind: ResourceKind;
  x: number;
  y: number;
  z: number;
  /** Safe standing/approach point beside the resource */
  approachX: number;
  approachZ: number;
  facingYaw: number;
  amount: number;
  maxAmount: number;
  regenDuration: number;
  regenTimer: number;
  reservedBy: string | null;
}

export const RESOURCE_LABELS: Record<ResourceKind, string> = {
  wood: '목재',
  stone: '돌',
  fish: '물고기',
  berry: '열매',
};
