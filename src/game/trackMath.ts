import type { TrackControlPoint, TrackDefinition } from '../shared/types.ts';

export interface TrackSample {
  index: number;
  t: number; // 0..1 normalized progress along loop
  distance: number; // meters from start
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent x
  ty: number; // unit tangent y
  tz: number; // unit tangent z
  rx: number; // unit right x
  rz: number; // unit right z
  curvature: number; // signed turn rate rad/m
}

export interface TrackProjection {
  sampleIndex: number;
  t: number;
  distance: number;
  closestX: number;
  closestY: number;
  closestZ: number;
  lateralOffset: number; // signed meters (+ = right of centerline, - = left)
  absLateral: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  headingRad: number;
}

export interface CompiledTrack {
  def: TrackDefinition;
  samples: TrackSample[];
  totalLength: number;
  halfWidth: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function evalClosedSpline(pts: TrackControlPoint[], u: number): TrackControlPoint {
  const n = pts.length;
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const i = Math.floor(scaled);
  const localT = scaled - i;

  const p0 = pts[(i - 1 + n) % n];
  const p1 = pts[i % n];
  const p2 = pts[(i + 1) % n];
  const p3 = pts[(i + 2) % n];

  return {
    x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
    y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
    z: catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
  };
}

export function compileTrack(def: TrackDefinition, sampleCount = 480): CompiledTrack {
  const rawPts: TrackControlPoint[] = [];
  for (let i = 0; i < sampleCount; i++) {
    rawPts.push(evalClosedSpline(def.controlPoints, i / sampleCount));
  }

  // First pass: accumulate arc length
  const cumDist: number[] = new Array(sampleCount).fill(0);
  let totalLength = 0;
  for (let i = 1; i < sampleCount; i++) {
    const dx = rawPts[i].x - rawPts[i - 1].x;
    const dy = rawPts[i].y - rawPts[i - 1].y;
    const dz = rawPts[i].z - rawPts[i - 1].z;
    totalLength += Math.hypot(dx, dy, dz);
    cumDist[i] = totalLength;
  }
  // Closing segment length
  const closeDx = rawPts[0].x - rawPts[sampleCount - 1].x;
  const closeDy = rawPts[0].y - rawPts[sampleCount - 1].y;
  const closeDz = rawPts[0].z - rawPts[sampleCount - 1].z;
  totalLength += Math.hypot(closeDx, closeDy, closeDz);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const samples: TrackSample[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const prev = rawPts[(i - 1 + sampleCount) % sampleCount];
    const curr = rawPts[i];
    const next = rawPts[(i + 1) % sampleCount];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;

    // Horizontal right vector = normalize(tangent_xz x up)
    const hLen = Math.hypot(tx, tz) || 1;
    const htx = tx / hLen;
    const htz = tz / hLen;
    const rx = -htz;
    const rz = htx;

    minX = Math.min(minX, curr.x);
    maxX = Math.max(maxX, curr.x);
    minZ = Math.min(minZ, curr.z);
    maxZ = Math.max(maxZ, curr.z);

    samples.push({
      index: i,
      t: cumDist[i] / totalLength,
      distance: cumDist[i],
      x: curr.x,
      y: curr.y,
      z: curr.z,
      tx,
      ty,
      tz,
      rx,
      rz,
      curvature: 0,
    });
  }

  // Second pass: signed horizontal curvature
  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 2 + sampleCount) % sampleCount];
    const next = samples[(i + 2) % sampleCount];
    const a1 = Math.atan2(-prev.tx, -prev.tz);
    const a2 = Math.atan2(-next.tx, -next.tz);
    let diff = a2 - a1;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const segLen = (totalLength / sampleCount) * 4;
    samples[i].curvature = diff / Math.max(segLen, 0.1);
  }

  return {
    def,
    samples,
    totalLength,
    halfWidth: def.roadWidth * 0.5,
    minX,
    maxX,
    minZ,
    maxZ,
  };
}

export function projectOntoTrack(
  track: CompiledTrack,
  x: number,
  z: number,
  hintIndex?: number
): TrackProjection {
  const { samples } = track;
  const n = samples.length;

  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    // Fast local window search first
    const windowRadius = 28;
    for (let offset = -windowRadius; offset <= windowRadius; offset++) {
      const idx = (hintIndex + offset + n) % n;
      const s = samples[idx];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    // Fallback to global search if far from hint (e.g. respawn or teleport)
    if (bestDistSq > track.def.roadWidth * track.def.roadWidth * 4) {
      for (let i = 0; i < n; i++) {
        const s = samples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const s0 = samples[bestIdx];
  const sNext = samples[(bestIdx + 1) % n];
  const segX = sNext.x - s0.x;
  const segZ = sNext.z - s0.z;
  const segLenSq = segX * segX + segZ * segZ || 1;
  const frac = Math.max(-0.5, Math.min(1.0, ((x - s0.x) * segX + (z - s0.z) * segZ) / segLenSq));

  const closestX = s0.x + segX * frac;
  const closestY = s0.y + (sNext.y - s0.y) * frac;
  const closestZ = s0.z + segZ * frac;

  const lateralOffset = (x - closestX) * s0.rx + (z - closestZ) * s0.rz;
  const headingRad = Math.atan2(-s0.tx, -s0.tz);

  let t = s0.t + (frac / n);
  if (t < 0) t += 1;
  if (t >= 1) t -= 1;

  return {
    sampleIndex: bestIdx,
    t,
    distance: t * track.totalLength,
    closestX,
    closestY,
    closestZ,
    lateralOffset,
    absLateral: Math.abs(lateralOffset),
    tx: s0.tx,
    ty: s0.ty,
    tz: s0.tz,
    rx: s0.rx,
    rz: s0.rz,
    headingRad,
  };
}

export function getTrackPointAtProgress(track: CompiledTrack, t: number): TrackSample {
  const wrapped = ((t % 1) + 1) % 1;
  const idx = Math.floor(wrapped * track.samples.length) % track.samples.length;
  return track.samples[idx];
}

export function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}
