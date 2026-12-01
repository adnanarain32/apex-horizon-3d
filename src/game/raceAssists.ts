import { computeCarPerformance, type CarPhysicsState } from './physics.ts';
import { type CompiledTrack, getTrackPointAtProgress } from './trackMath.ts';

export interface BoostPad {
  id: string;
  t: number;
  lateralOffset: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface BoostPadHit {
  carId: string;
  isPlayer: boolean;
  x: number;
  y: number;
  z: number;
}

export interface DraftTarget {
  id: string;
  x: number;
  y: number;
  z: number;
  speedMs: number;
}

const PAD_PROGRESS_SLOTS = [0.14, 0.33, 0.52, 0.71, 0.87];

export function createBoostPads(track: CompiledTrack): BoostPad[] {
  const laneMag = Math.max(2.0, track.halfWidth * 0.28);
  return PAD_PROGRESS_SLOTS.map((t, idx) => {
    const lateralOffset = idx % 2 === 0 ? laneMag : -laneMag;
    const s = getTrackPointAtProgress(track, t);
    return {
      id: `pad-${idx}`,
      t,
      lateralOffset,
      x: s.x + s.rx * lateralOffset,
      y: s.y,
      z: s.z + s.rz * lateralOffset,
      heading: Math.atan2(-s.tx, -s.tz),
    };
  });
}

export function stepBoostPadTriggers(
  cars: CarPhysicsState[],
  pads: BoostPad[],
  cooldowns: Map<string, number>,
  dt: number
): BoostPadHit[] {
  // Tick down active cooldowns
  for (const [key, rem] of cooldowns.entries()) {
    if (rem <= dt) {
      cooldowns.delete(key);
    } else {
      cooldowns.set(key, rem - dt);
    }
  }

  const hits: BoostPadHit[] = [];
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    if (car.finished || car.forwardSpeedMs < 6) continue;
    const perf = computeCarPerformance(car.carId, car.customization);
    const maxBoosted = perf.maxSpeedMs * 1.32;

    for (let j = 0; j < pads.length; j++) {
      const pad = pads[j];
      const key = `${car.id}:${pad.id}`;
      if (cooldowns.has(key)) continue;

      if (Math.abs(car.y - pad.y) > 2.4) continue;
      const dist = Math.hypot(car.x - pad.x, car.z - pad.z);
      if (dist < 4.1) {
        cooldowns.set(key, 1.8);
        const fx = -Math.sin(car.heading);
        const fz = -Math.cos(car.heading);
        const curFwd = car.vx * fx + car.vz * fz;
        const targetFwd = Math.min(maxBoosted, Math.max(curFwd + 8.5, perf.maxSpeedMs * 0.92));
        const delta = Math.max(0, targetFwd - curFwd);
        car.vx += fx * delta;
        car.vz += fz * delta;
        car.nitro = Math.min(100, car.nitro + 28);
        car.speedMs = Math.hypot(car.vx, car.vz);
        car.speedKmh = car.speedMs * 3.6;

        hits.push({
          carId: car.id,
          isPlayer: car.isPlayer,
          x: pad.x,
          y: pad.y + 0.35,
          z: pad.z,
        });
      }
    }
  }

  return hits;
}

export function computeSlipstreamFactor(
  player: CarPhysicsState,
  rivals: DraftTarget[]
): number {
  if (player.finished || player.forwardSpeedMs < 15) return 0;

  const fx = -Math.sin(player.heading);
  const fz = -Math.cos(player.heading);
  const rx = Math.cos(player.heading);
  const rz = -Math.sin(player.heading);

  let best = 0;
  for (let i = 0; i < rivals.length; i++) {
    const r = rivals[i];
    if (r.id === player.id || r.speedMs < 15) continue;
    if (Math.abs(r.y - player.y) > 2.6) continue;

    const dx = r.x - player.x;
    const dz = r.z - player.z;
    const fwdDist = dx * fx + dz * fz;
    if (fwdDist < 4.5 || fwdDist > 26.0) continue;

    const latDist = Math.abs(dx * rx + dz * rz);
    if (latDist > 3.1) continue;

    const distScore = fwdDist <= 16 ? 1.0 : 1.0 - (fwdDist - 16) / 10.0;
    const latScore = 1.0 - latDist / 3.1;
    const score = Math.max(0, Math.min(1, distScore * (0.45 + 0.55 * latScore)));
    if (score > best) best = score;
  }

  return best;
}

export function applySlipstreamPull(
  player: CarPhysicsState,
  slipstreamFactor: number,
  dt: number
): void {
  if (slipstreamFactor <= 0.05 || player.finished || player.forwardSpeedMs < 15) return;
  const perf = computeCarPerformance(player.carId, player.customization);
  const fx = -Math.sin(player.heading);
  const fz = -Math.cos(player.heading);
  const curFwd = player.vx * fx + player.vz * fz;
  const draftCap = perf.maxSpeedMs * (player.nitroActive ? perf.nitroMultiplier * 1.05 : 1.08);
  if (curFwd < draftCap) {
    const add = Math.min(draftCap - curFwd, 6.2 * slipstreamFactor * dt);
    player.vx += fx * add;
    player.vz += fz * add;
  }
}
