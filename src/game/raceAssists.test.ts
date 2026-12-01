import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_SPECS, TRACKS } from '../shared/catalog.ts';
import { createCarState } from './physics.ts';
import {
  applySlipstreamPull,
  computeSlipstreamFactor,
  createBoostPads,
  stepBoostPadTriggers,
} from './raceAssists.ts';
import { compileTrack } from './trackMath.ts';

test('createBoostPads places 5 valid boost pads inside track bounds for every circuit', () => {
  for (const trackId of Object.keys(TRACKS) as Array<keyof typeof TRACKS>) {
    const track = compileTrack(TRACKS[trackId]);
    const pads = createBoostPads(track);
    assert.equal(pads.length, 5);
    for (const pad of pads) {
      assert.ok(Math.abs(pad.lateralOffset) < track.halfWidth - 1.5);
    }
  }
});

test('stepBoostPadTriggers surges speed, refills nitro, and enforces cooldown', () => {
  const track = compileTrack(TRACKS['neon-skyline']);
  const pads = createBoostPads(track);
  const pad = pads[0];
  const car = createCarState({
    id: 'player',
    name: 'You',
    isPlayer: true,
    carId: 'apex-gtr',
    customization: CAR_SPECS['apex-gtr'].defaultCustomization,
    track,
    gridSlot: 0,
  });

  car.x = pad.x;
  car.y = pad.y;
  car.z = pad.z;
  car.heading = pad.heading;
  car.vx = -Math.sin(pad.heading) * 28;
  car.vz = -Math.cos(pad.heading) * 28;
  car.forwardSpeedMs = 28;
  car.nitro = 40;

  const cooldowns = new Map<string, number>();
  const hits1 = stepBoostPadTriggers([car], pads, cooldowns, 0.016);
  assert.equal(hits1.length, 1);
  assert.ok(car.speedMs > 34, `Expected speed surge > 34 m/s, got ${car.speedMs}`);
  assert.equal(car.nitro, 68);

  // Immediate second step should not double-trigger
  const hits2 = stepBoostPadTriggers([car], pads, cooldowns, 0.016);
  assert.equal(hits2.length, 0);
});

test('slipstream drafting activates when closely trailing a fast rival ahead', () => {
  const track = compileTrack(TRACKS['neon-skyline']);
  const player = createCarState({
    id: 'player',
    name: 'You',
    isPlayer: true,
    carId: 'apex-gtr',
    customization: CAR_SPECS['apex-gtr'].defaultCustomization,
    track,
    gridSlot: 0,
  });

  const fx = -Math.sin(player.heading);
  const fz = -Math.cos(player.heading);
  player.vx = fx * 36;
  player.vz = fz * 36;
  player.forwardSpeedMs = 36;

  const factor = computeSlipstreamFactor(player, [
    {
      id: 'rival-1',
      x: player.x + fx * 12,
      y: player.y,
      z: player.z + fz * 12,
      speedMs: 36,
    },
  ]);
  assert.ok(factor > 0.75, `Expected strong slipstream factor, got ${factor}`);

  const beforeSpeed = Math.hypot(player.vx, player.vz);
  applySlipstreamPull(player, factor, 0.5);
  const afterSpeed = Math.hypot(player.vx, player.vz);
  assert.ok(afterSpeed > beforeSpeed, 'Slipstream pull should increase forward speed');
});
