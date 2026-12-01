import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CAR_SPECS, TRACKS } from '../shared/catalog.ts';
import { createCarState } from './physics.ts';
import { compileTrack } from './trackMath.ts';
import {
  resolveTrafficInteractions,
  spawnTrafficFleet,
  stepTrafficFleet,
} from './traffic.ts';

describe('traffic simulation', () => {
  it('spawns one-way traffic moving forward and clear of starting grid', () => {
    const track = compileTrack(TRACKS['neo-harbor']);
    const fleet = spawnTrafficFleet(track, 'traffic-one-way', 20);
    assert.equal(fleet.length, 20);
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
    assert.equal(player.totalDriftScore, 150);
  });
});
