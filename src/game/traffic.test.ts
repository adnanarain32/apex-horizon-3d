import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CAR_SPECS, TRACKS } from '../shared/catalog.ts';
import { createCarState } from './physics.ts';
import { compileTrack } from './trackMath.ts';
import {
  nudgeTrafficFromHorn,
  resolveTrafficInteractions,
  spawnTrafficFleet,
  stepTrafficFleet,
} from './traffic.ts';

describe('traffic simulation', () => {
  it('spawns one-way traffic moving forward and clear of starting grid', () => {
    const track = compileTrack(TRACKS['neo-harbor']);
    const fleet = spawnTrafficFleet(track, 'traffic-one-way', 20);
    assert.equal(fleet.length, 20);
    assert.ok(fleet.some((c) => c.kind === 'truck'), 'Highway traffic should include box trucks');
    for (const car of fleet) {
      assert.equal(car.direction, 1);
      assert.ok(car.t >= 0.04 && car.t <= 0.94, `Traffic spawned too close to start grid: t=${car.t}`);
    }
  });

  it('spawns two-way traffic with oncoming left lanes and forward right lanes', () => {
    const track = compileTrack(TRACKS['redrock-canyon']);
    const fleet = spawnTrafficFleet(track, 'traffic-two-way', 20);
    const oncoming = fleet.filter((c) => c.direction === -1);
    const forward = fleet.filter((c) => c.direction === 1);
    assert.ok(oncoming.length > 0 && forward.length > 0);
    for (const car of oncoming) {
      assert.ok(car.laneOffset < 0, 'Oncoming cars should stay in left lanes');
    }
    for (const car of forward) {
      assert.ok(car.laneOffset > 0, 'Forward cars should stay in right lanes');
    }

    const firstOncomingT = oncoming[0].t;
    const firstForwardT = forward[0].t;
    stepTrafficFleet(fleet, track, 1.0);
    assert.ok(oncoming[0].t < firstOncomingT, 'Oncoming traffic progress should decrease');
    assert.ok(forward[0].t > firstForwardT, 'Forward traffic progress should increase');
  });

  it('awards near-miss bonus without false collision when slicing closely at high speed', () => {
    const track = compileTrack(TRACKS['neo-harbor']);
    const custom = structuredClone(CAR_SPECS['apex-gtr'].defaultCustomization);
    const player = createCarState({
      id: 'player',
      name: 'You',
      isPlayer: true,
      carId: 'apex-gtr',
      customization: custom,
      track,
      gridSlot: 0,
    });
    const fleet = spawnTrafficFleet(track, 'traffic-one-way', 10);
    const target = fleet[0];
    player.x = target.x + 3.6;
    player.y = target.y;
    player.z = target.z;
    player.speedKmh = 135;

    const events = resolveTrafficInteractions([player], fleet);
    assert.equal(events.hits.length, 0);
    assert.equal(events.nearMisses, 1);
    assert.equal(events.oncomingPasses, 0);
    assert.equal(player.totalDriftScore, 150);
  });

  it('awards oncoming pass bonus and smooth horn lane-change target', () => {
    const track = compileTrack(TRACKS['neo-harbor']);
    const custom = structuredClone(CAR_SPECS['apex-gtr'].defaultCustomization);
    const player = createCarState({
      id: 'player',
      name: 'You',
      isPlayer: true,
      carId: 'apex-gtr',
      customization: custom,
      track,
      gridSlot: 0,
    });
    const fleet = spawnTrafficFleet(track, 'traffic-two-way', 12);
    const oncomingCar = fleet.find((c) => c.direction === -1)!;
    player.x = oncomingCar.x + 3.6;
    player.y = oncomingCar.y;
    player.z = oncomingCar.z;
    player.speedKmh = 150;

    const events = resolveTrafficInteractions([player], fleet);
    assert.equal(events.nearMisses, 1);
    assert.equal(events.oncomingPasses, 1);
    assert.equal(events.pointsEarned, 250);

    // Test smooth horn nudge
    const fwdCar = fleet.find((c) => c.direction === 1)!;
    const prevTarget = fwdCar.targetLaneOffset;
    player.x = fwdCar.x - (-Math.sin(fwdCar.heading)) * 12;
    player.z = fwdCar.z - (-Math.cos(fwdCar.heading)) * 12;
    player.y = fwdCar.y;
    player.heading = fwdCar.heading;
    const nudged = nudgeTrafficFromHorn(player, fleet, track);
    assert.ok(nudged >= 1);
    assert.notEqual(fwdCar.targetLaneOffset, prevTarget);
    const prevActual = fwdCar.laneOffset;
    stepTrafficFleet(fleet, track, 0.2);
    assert.notEqual(fwdCar.laneOffset, prevActual);
  });
});
