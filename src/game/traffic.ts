import type { RaceMode } from '../shared/types.ts';
import type { CarPhysicsState } from './physics.ts';
import { type CompiledTrack, getTrackPointAtProgress } from './trackMath.ts';

export type TrafficMode = 'traffic-one-way' | 'traffic-two-way';
export type TrafficKind = 'sedan' | 'suv' | 'van' | 'truck';

export interface TrafficCarState {
  id: string;
  kind: TrafficKind;
  color: string;
  t: number; // 0..1 normalized progress around loop
  laneOffset: number; // lateral offset meters (+ right, - left)
  targetLaneOffset: number; // animated lane target for smooth highway merges
  direction: 1 | -1; // +1 forward along track, -1 oncoming
  speedMs: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  hitCooldown: number;
  nearMissAwarded: boolean;
}

export interface TrafficStepEvents {
  hits: Array<{ x: number; y: number; z: number; intensity: number; isPlayer: boolean }>;
  nearMisses: number;
  oncomingPasses: number;
  pointsEarned: number;
}

const TRAFFIC_COLORS = [
  '#cbd5e1',
  '#475569',
  '#f1f5f9',
  '#1d4ed8',
  '#0f766e',
  '#d97706',
  '#991b1b',
  '#64748b',
];

export function isTrafficMode(mode: RaceMode): mode is TrafficMode {
  return mode === 'traffic-one-way' || mode === 'traffic-two-way';
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function spawnTrafficFleet(
  track: CompiledTrack,
  mode: TrafficMode,
  count = 22
): TrafficCarState[] {
  const rng = createSeededRng(mode === 'traffic-two-way' ? 202602 : 202601);
  const usableHalf = Math.max(4.8, track.halfWidth - 1.9);
  const laneOffsets = [
    -usableHalf * 0.72,
    -usableHalf * 0.25,
    usableHalf * 0.25,
    usableHalf * 0.72,
  ];

  const fleet: TrafficCarState[] = [];
  for (let i = 0; i < count; i++) {
    // Spread vehicles evenly in [0.065 .. 0.915] so the starting grid stays clear
    const baseT = 0.065 + (i / count) * 0.85;
    const jitterT = (rng() - 0.5) * (0.5 / count);
    const t = ((baseT + jitterT) % 1 + 1) % 1;

    const laneIdx = i % laneOffsets.length;
    const laneOffset = laneOffsets[laneIdx];
    // In two-way traffic: left lanes (-offset) are oncoming (-1), right lanes (+offset) flow forward (+1)
    const direction: 1 | -1 =
      mode === 'traffic-two-way' && laneIdx < 2 ? -1 : 1;

    const rollKind = rng();
    const kind: TrafficKind =
      rollKind < 0.16
        ? 'truck'
        : rollKind < 0.34
          ? 'van'
          : rollKind < 0.64
            ? 'suv'
            : 'sedan';
    const baseSpeed =
      kind === 'truck'
        ? 13.5 + rng() * 2.5
        : kind === 'van'
          ? 15.0 + rng() * 3.0
          : kind === 'suv'
            ? 17.5 + rng() * 4.0
            : 19.5 + rng() * 5.5;

    const sample = getTrackPointAtProgress(track, t);
    const x = sample.x + sample.rx * laneOffset;
    const y = sample.y;
    const z = sample.z + sample.rz * laneOffset;
    const heading = Math.atan2(-sample.tx * direction, -sample.tz * direction);

    fleet.push({
      id: `tfc-${i}`,
      kind,
      color: kind === 'truck' ? (rng() > 0.5 ? '#e2e8f0' : '#334155') : TRAFFIC_COLORS[Math.floor(rng() * TRAFFIC_COLORS.length)],
      t,
      laneOffset,
      targetLaneOffset: laneOffset,
      direction,
      speedMs: baseSpeed,
      x,
      y,
      z,
      heading,
      hitCooldown: 0,
      nearMissAwarded: false,
    });
  }

  return fleet;
}

export function stepTrafficFleet(
  fleet: TrafficCarState[],
  track: CompiledTrack,
  dt: number
): void {
  const totalLen = Math.max(100, track.totalLength);
  const laneLerp = Math.min(1, 3.6 * dt);
  for (let i = 0; i < fleet.length; i++) {
    const car = fleet[i];
    if (car.hitCooldown > 0) {
      car.hitCooldown = Math.max(0, car.hitCooldown - dt);
    }

    car.laneOffset += (car.targetLaneOffset - car.laneOffset) * laneLerp;

    const deltaT = (car.direction * car.speedMs * dt) / totalLen;
    car.t = (((car.t + deltaT) % 1) + 1) % 1;

    const sample = getTrackPointAtProgress(track, car.t);
    car.x = sample.x + sample.rx * car.laneOffset;
    car.y = sample.y;
    car.z = sample.z + sample.rz * car.laneOffset;
    car.heading = Math.atan2(-sample.tx * car.direction, -sample.tz * car.direction);
  }
}

export function resolveTrafficInteractions(
  racers: CarPhysicsState[],
  fleet: TrafficCarState[]
): TrafficStepEvents {
  const events: TrafficStepEvents = { hits: [], nearMisses: 0, oncomingPasses: 0, pointsEarned: 0 };

  for (let i = 0; i < fleet.length; i++) {
    const tCar = fleet[i];
    const hitRadius = tCar.kind === 'truck' ? 3.5 : tCar.kind === 'van' ? 3.15 : 2.75;
    const nearMissRadius = tCar.kind === 'truck' ? 5.1 : 4.55;

    for (let j = 0; j < racers.length; j++) {
      const racer = racers[j];
      const dx = racer.x - tCar.x;
      const dy = Math.abs(racer.y - tCar.y);
      const dz = racer.z - tCar.z;
      if (dy > 2.6) continue;

      const dist = Math.hypot(dx, dz);

      if (dist < hitRadius && dist > 0.001) {
        const nx = dx / dist;
        const nz = dz / dist;
        const pushOut = hitRadius - dist + 0.15;
        racer.x += nx * pushOut;
        racer.z += nz * pushOut;

        if (tCar.hitCooldown <= 0) {
          tCar.hitCooldown = 0.75;
          tCar.nearMissAwarded = true;

          const tvx = -Math.sin(tCar.heading) * tCar.speedMs;
          const tvz = -Math.cos(tCar.heading) * tCar.speedMs;
          const rvx = racer.vx - tvx;
          const rvz = racer.vz - tvz;
          const closing = rvx * nx + rvz * nz;

          const impactNorm = Math.min(1, Math.hypot(rvx, rvz) / 38);
          if (closing < 0) {
            const impulse = -closing * 0.72;
            racer.vx += nx * impulse;
            racer.vz += nz * impulse;
          }
          const retention = racer.isPlayer ? Math.max(0.55, 0.9 - impactNorm * 0.35) : 0.72;
          racer.vx *= retention;
          racer.vz *= retention;

          events.hits.push({
            x: (racer.x + tCar.x) * 0.5,
            y: racer.y + 0.6,
            z: (racer.z + tCar.z) * 0.5,
            intensity: Math.max(0.3, impactNorm),
            isPlayer: racer.isPlayer,
          });
        }
      } else if (racer.isPlayer && !racer.finished) {
        // Near-miss bonus when slicing past highway traffic at speed without hitting it
        if (!tCar.nearMissAwarded && dist < nearMissRadius && racer.speedKmh >= 85 && tCar.hitCooldown <= 0) {
          tCar.nearMissAwarded = true;
          const isOncoming = tCar.direction === -1;
          const bonusPts = isOncoming ? 250 : 150;
          const bonusNitro = isOncoming ? 9 : 6;
          racer.driftComboScore += bonusPts;
          racer.totalDriftScore += bonusPts;
          racer.nitro = Math.min(100, racer.nitro + bonusNitro);
          events.nearMisses += 1;
          if (isOncoming) events.oncomingPasses += 1;
          events.pointsEarned += bonusPts;
        } else if (tCar.nearMissAwarded && dist > 15) {
          tCar.nearMissAwarded = false;
        }
      }
    }
  }

  return events;
}

export function nudgeTrafficFromHorn(
  player: CarPhysicsState,
  fleet: TrafficCarState[],
  track: CompiledTrack
): number {
  const fx = -Math.sin(player.heading);
  const fz = -Math.cos(player.heading);
  const maxLane = Math.max(4.5, track.halfWidth - 2.0);
  let nudged = 0;

  for (let i = 0; i < fleet.length; i++) {
    const tCar = fleet[i];
    if (tCar.direction !== 1) continue;
    if (Math.abs(tCar.y - player.y) > 2.4) continue;
    const dx = tCar.x - player.x;
    const dz = tCar.z - player.z;
    const fwdDist = dx * fx + dz * fz;
    if (fwdDist > 2.0 && fwdDist < 34.0) {
      const latPush = tCar.laneOffset >= 0 ? 1.85 : -1.85;
      tCar.targetLaneOffset = Math.max(-maxLane, Math.min(maxLane, tCar.targetLaneOffset + latPush));
      nudged++;
    }
  }
  return nudged;
}

