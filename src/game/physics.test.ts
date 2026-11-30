import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_SPECS, TRACKS } from '../shared/catalog.ts';
import {
  computeAiInput,
  computeCarPerformance,
  createCarState,
  getWeatherModifiers,
  resolveCarCollisions,
  stepCarPhysics,
} from './physics.ts';
import { compileTrack } from './trackMath.ts';

test('upgrades increase derived top speed, acceleration, and handling', () => {
  const baseCustom = structuredClone(CAR_SPECS['apex-gtr'].defaultCustomization);
  const upgradedCustom = structuredClone(baseCustom);
  upgradedCustom.upgrades.engine = 5;
  upgradedCustom.upgrades.turbo = 5;
  upgradedCustom.upgrades.tires = 5;

  const basePerf = computeCarPerformance('apex-gtr', baseCustom);
  const upgPerf = computeCarPerformance('apex-gtr', upgradedCustom);

  assert.ok(upgPerf.maxSpeedKmh > basePerf.maxSpeedKmh + 30);
  assert.ok(upgPerf.accel > basePerf.accel + 10);
  assert.ok(upgPerf.lateralGrip > basePerf.lateralGrip + 0.5);
});

test('dry asphalt lateral grip prevents sloppy unbounded sliding on turn-in', () => {
  const track = compileTrack(TRACKS['neo-harbor']);
  const custom = structuredClone(CAR_SPECS['apex-gtr'].defaultCustomization);
  const car = createCarState({
    id: 'p1',
    name: 'Tester',
    isPlayer: true,
    carId: 'apex-gtr',
    customization: custom,
    track,
    gridSlot: 0,
  });

  // Accelerate straight for 2 seconds
  for (let i = 0; i < 120; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      track,
      'clear',
      1 / 60,
      i * 16.6,
      3,
      'circuit'
    );
  }
  assert.ok(car.speedKmh > 120, `Car should reach >120 km/h, got ${car.speedKmh}`);

  // Steer left for 0.25s in open track and measure lateral speed damping
  for (let i = 0; i < 15; i++) {
    stepCarPhysics(
      car,
      { throttle: 0.8, brake: 0, steer: 0.7, handbrake: false, nitro: false },
      track,
      'clear',
      1 / 60,
      2000 + i * 16.6,
      3,
      'circuit'
    );
  }
  const midSlipRatio = Math.abs(car.lateralSpeedMs) / (car.speedMs + 0.1);
  assert.ok(midSlipRatio < 0.22, `Grip should keep normal corner slip tight (<0.22), got ${midSlipRatio}`);
});

test('rain and storm reduce lateral grip compared to clear weather', () => {
  const clearMod = getWeatherModifiers('clear', 1);
  const rainMod = getWeatherModifiers('rain', 1);
  const stormMod = getWeatherModifiers('storm', 1);

  assert.ok(clearMod.gripMultiplier > rainMod.gripMultiplier);
  assert.ok(rainMod.gripMultiplier > stormMod.gripMultiplier);
});

test('handbrake induces controllable drift and earns drift score', () => {
  const track = compileTrack(TRACKS['neo-harbor']);
  const custom = structuredClone(CAR_SPECS['titan-v8'].defaultCustomization);
  const car = createCarState({
    id: 'p1',
    name: 'Drifter',
    isPlayer: true,
    carId: 'titan-v8',
    customization: custom,
    track,
    gridSlot: 0,
  });

  // Build speed
  for (let i = 0; i < 140; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: true },
      track,
      'clear',
      1 / 60,
      i * 16.6,
      3,
      'drift'
    );
  }
  // Initiate drift toward open right side of track
  for (let i = 0; i < 35; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: -1, handbrake: true, nitro: false },
      track,
      'clear',
      1 / 60,
      2400 + i * 16.6,
      3,
      'drift'
    );
  }

  assert.ok(car.totalDriftScore > 30, `Expected drift score > 30, got ${car.totalDriftScore}`);
});

test('guardrail containment keeps car within track bounds', () => {
  const track = compileTrack(TRACKS['neo-harbor']);
  const custom = structuredClone(CAR_SPECS['apex-gtr'].defaultCustomization);
  const car = createCarState({
    id: 'p1',
    name: 'Tester',
    isPlayer: true,
    carId: 'apex-gtr',
    customization: custom,
    track,
    gridSlot: 0,
  });

  // Steer hard into the right wall for 3 seconds
  for (let i = 0; i < 180; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: -1, handbrake: false, nitro: false },
      track,
      'clear',
      1 / 60,
      i * 16.6,
      3,
      'circuit'
    );
  }

  // Distance from nearest centerline should stay <= halfWidth
  const distFromCenter = Math.hypot(
    car.x - track.samples[car.sampleIndex].x,
    car.z - track.samples[car.sampleIndex].z
  );
  assert.ok(distFromCenter <= track.halfWidth + 0.5, `Car escaped track: ${distFromCenter}`);
});

test('AI rivals race competitively through technical hairpins without stalling', () => {
  const track = compileTrack(TRACKS['alpine-frost']);
  const cust = structuredClone(CAR_SPECS['valkyrie-rs'].defaultCustomization);
  const aiA = createCarState({
    id: 'ai-a',
    name: 'Kaito',
    isPlayer: false,
    carId: 'valkyrie-rs',
    customization: cust,
    track,
    gridSlot: 1,
    aiSkill: 0.98,
  });
  const aiB = createCarState({
    id: 'ai-b',
    name: 'Elena',
    isPlayer: false,
    carId: 'titan-v8',
    customization: structuredClone(CAR_SPECS['titan-v8'].defaultCustomization),
    track,
    gridSlot: 2,
    aiSkill: 0.96,
  });

  const fleet = [aiA, aiB];
  let minSpeedAfterLaunch = 999;
  for (let step = 0; step < 1200; step++) {
    const tMs = step * 30;
    for (const ai of fleet) {
      const input = computeAiInput(ai, track, tMs, fleet);
      stepCarPhysics(ai, input, track, 'clear', 0.03, tMs, 3, 'circuit');
      if (step > 120 && !ai.finished && ai.speedKmh < minSpeedAfterLaunch) {
        minSpeedAfterLaunch = ai.speedKmh;
      }
    }
    resolveCarCollisions(fleet);
  }

  assert.ok(minSpeedAfterLaunch >= 65, `AI car stalled too slow: ${minSpeedAfterLaunch.toFixed(1)} km/h`);
  assert.ok(aiA.totalProgress > 0.7 && aiB.totalProgress > 0.7, 'AI cars should make strong lap progress');
});

