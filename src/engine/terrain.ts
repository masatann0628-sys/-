export const WORLD_HALF_SIZE = 2200;
export const TERRAIN_EXTENT = 2900;

export interface IslandFeature {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface SeamountFeature {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  peakElevation: number; // height added above surrounding floor
}

export const ISLAND_FEATURES: IslandFeature[] = [
  { id: 'isl-north-east', name: '北東火山島', x: 1420, z: -1380, radius: 360, height: 118 },
  { id: 'isl-north-west', name: '黒潮岩礁島', x: -1520, z: -1120, radius: 310, height: 84 },
  { id: 'isl-south-east', name: '南端哨戒島', x: 1580, z: 1240, radius: 340, height: 96 },
  { id: 'isl-far-west', name: '西海孤島', x: -1680, z: 1320, radius: 290, height: 72 },
];

export const SEAMOUNT_FEATURES: SeamountFeature[] = [
  { id: 'smt-alpha', name: '第一海山', x: -460, z: -520, radius: 250, peakElevation: 108 },
  { id: 'smt-beta', name: '第二海山', x: 380, z: -190, radius: 220, peakElevation: 95 },
  { id: 'smt-gamma', name: '南西海底嶺', x: -620, z: 540, radius: 280, peakElevation: 112 },
  { id: 'smt-delta', name: '中央孤峰', x: -120, z: 240, radius: 190, peakElevation: 82 },
  { id: 'smt-epsilon', name: '北海底丘', x: 760, z: -740, radius: 260, peakElevation: 102 },
];

function gaussian(dx: number, dz: number, radius: number): number {
  const d2 = (dx * dx + dz * dz) / (radius * radius);
  if (d2 > 9) return 0;
  return Math.exp(-d2);
}

/**
 * Returns deterministic terrain elevation in meters relative to ocean surface (y = 0).
 * Negative values are underwater seabed; positive values are islands above water.
 */
export function seabedHeightAt(x: number, z: number): number {
  // Base pelagic seafloor depth (~ -168m)
  let h = -168;

  // Multi-octave deterministic ridges & ocean floor swells
  h += Math.sin(x * 0.0021 + 0.4) * Math.cos(z * 0.0019 - 0.3) * 34;
  h += Math.sin((x * 0.65 + z * 0.76) * 0.0044) * 18;
  h += Math.cos((x * 0.8 - z * 0.6) * 0.0092) * 8.5;
  h += Math.sin(x * 0.019) * Math.sin(z * 0.017) * 3.4;

  // Deep abyssal trench slicing slightly curved from north-east toward south-center
  const trenchCenterX = 540 + Math.sin(z * 0.0022) * 210;
  const distTrench = Math.abs(x - trenchCenterX);
  if (distTrench < 520) {
    const t = Math.exp(-(distTrench * distTrench) / (155 * 155));
    h -= t * 152; // Drops down to ~ -325m
  }

  // Secondary western canyon branch
  const canyonDist = Math.abs(z - (180 + Math.sin(x * 0.003) * 140));
  if (x < 260 && x > -1250 && canyonDist < 340) {
    const fade = Math.min(1, (260 - x) / 300, (x + 1250) / 300);
    h -= Math.exp(-(canyonDist * canyonDist) / (105 * 105)) * 78 * fade;
  }

  // Prominent submarine seamounts (sonar landmarks & tactical acoustic cover)
  for (let i = 0; i < SEAMOUNT_FEATURES.length; i++) {
    const s = SEAMOUNT_FEATURES[i];
    const g = gaussian(x - s.x, z - s.z, s.radius);
    if (g > 0.001) {
      h += Math.pow(g, 1.35) * s.peakElevation;
    }
  }

  // Distant volcanic coastal islands rising clearly above y = 0 for periscope sightings
  for (let i = 0; i < ISLAND_FEATURES.length; i++) {
    const isl = ISLAND_FEATURES[i];
    const dx = x - isl.x;
    const dz = z - isl.z;
    const angle = Math.atan2(dz, dx);
    const crag = 1 + 0.14 * Math.sin(angle * 3.0 + i) + 0.08 * Math.cos(angle * 5.0 - i * 1.7);
    const g = gaussian(dx, dz, isl.radius * crag);
    if (g > 0.001) {
      const targetPeak = isl.height - h;
      h += Math.pow(g, 1.45) * Math.max(0, targetPeak);
    }
  }

  // Gentle safe shelf around player origin so initial dive view is scenic and clear
  const startClear = gaussian(x, z, 210);
  if (startClear > 0.01) {
    const targetDepth = -132;
    h = h * (1 - startClear * 0.65) + targetDepth * (startClear * 0.65);
  }

  return h;
}

/**
 * Approximates acoustic terrain occlusion between two 3D points (0 = clear path, 1 = heavily blocked).
 */
export function computeTerrainOcclusion(
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  if (dist < 100) return 0;

  const steps = Math.min(12, Math.max(4, Math.floor(dist / 160)));
  let blockedHits = 0;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = x1 + dx * t;
    const sy = y1 + dy * t;
    const sz = z1 + dz * t;
    const ground = seabedHeightAt(sx, sz);
    if (ground > sy - 4) {
      blockedHits += Math.min(1, (ground - (sy - 4)) / 24);
    }
  }
  return Math.min(1, blockedHits / 2.2);
}

export function normalizeAngle(deg: number): number {
  let a = deg % 360;
  if (a < 0) a += 360;
  return a;
}

export function shortestAngleDiff(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

export function bearingBetween(x1: number, z1: number, x2: number, z2: number): number {
  const rad = Math.atan2(x2 - x1, -(z2 - z1));
  return normalizeAngle((rad * 180) / Math.PI);
}

export function headingToDir(headingDeg: number): { x: number; z: number } {
  const rad = (headingDeg * Math.PI) / 180;
  return { x: Math.sin(rad), z: -Math.cos(rad) };
}
