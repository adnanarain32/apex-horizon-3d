import { CAR_SPECS, SPOILER_STYLES } from '../shared/catalog.ts';
import type {
  ActiveWeather,
  CarCustomization,
  CarId,
  RaceMode,
} from '../shared/types.ts';
import {
  type CompiledTrack,
  getTrackPointAtProgress,
  normalizeAngleDiff,
  projectOntoTrack,
} from './trackMath.ts';

export interface DerivedCarPerformance {
  maxSpeedMs: number;
  maxSpeedKmh: number;
  accel: number;
  lateralGrip: number;
  steerResponse: number;
  braking: number;
  driftControl: number;
  nitroMultiplier: number;
  nitroCapacity: number;
  nitroDrainRate: number;
  nitroRechargeRate: number;
  ratingSummary: {
    speed: number;
    acceleration: number;
    handling: number;
    nitro: number;
  };
}

export interface WeatherPhysicsModifiers {
  gripMultiplier: number;
  brakeMultiplier: number;
  dragMultiplier: number;
  driftScoreMultiplier: number;
  windCrossForce: number;
}

export interface CarInputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  nitro: boolean;
}

export interface CarPhysicsState {
  id: string;
  name: string;
  isPlayer: boolean;
  carId: CarId;
  customization: CarCustomization;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number; // radians, 0 = -Z
  yawRate: number;
  speedMs: number;
  speedKmh: number;
  forwardSpeedMs: number;
  lateralSpeedMs: number;
  steerAngle: number; // visual wheel angle rad
  steerInputSmooth: number; // smoothed steering command -1..1
  wheelSpin: number; // cumulative wheel rotation rad
  rpm: number; // 1000..8500
  gear: number; // -1 (R), 1..6
  nitro: number; // 0..100
  nitroActive: boolean;
  drifting: boolean;
  driftAngleDeg: number;
  driftComboScore: number;
  totalDriftScore: number;
  pitchRad: number;
  rollRad: number;
  sampleIndex: number;
  trackProgress: number; // 0..1 along current lap
  maxCheckpointProgress: number; // monotonic gate inside lap
  lap: number; // 1-indexed current lap
  totalProgress: number; // (lap - 1) + trackProgress
  lapStartTimeMs: number;
  bestLapMs: number;
  lastLapMs: number;
  finished: boolean;
  finishTimeMs: number;
  topSpeedReachedKmh: number;
  wallHitIntensity: number; // 0..1 instantaneous event flag
  aiLaneOffset: number;
  aiSkill: number;
}

export function computeCarPerformance(
  carId: CarId,
  customization: CarCustomization
): DerivedCarPerformance {
  const spec = CAR_SPECS[carId];
  const u = customization.upgrades;
  const spoilerDef = SPOILER_STYLES.find((s) => s.id === customization.spoiler);
  const aeroBonus = spoilerDef ? spoilerDef.aeroBonus : 0;

  const topSpeedKmh = spec.baseStats.topSpeedKmh + (u.engine - 1) * 9.5 + (u.turbo - 1) * 3.5;
  const maxSpeedMs = topSpeedKmh / 3.6;
  const accel = spec.baseStats.accel + (u.engine - 1) * 1.4 + (u.turbo - 1) * 2.2;
  const handlingScore = Math.min(100, spec.baseStats.handling + (u.tires - 1) * 3.5 + (u.suspension - 1) * 3 + aeroBonus * 0.6);
  const lateralGrip = 10.6 + (handlingScore / 100) * 5.4;
  const steerResponse = 2.85 + (u.suspension - 1) * 0.14 + aeroBonus * 0.015;
  const braking = spec.baseStats.braking + (u.brakes - 1) * 3.4;
  const driftControl = Math.min(100, spec.baseStats.driftControl + (u.suspension - 1) * 2.5);
  const nitroMultiplier = spec.baseStats.nitroPower + (u.nitrous - 1) * 0.045;
  const nitroCapacity = 100;
  const nitroDrainRate = Math.max(15, 25 - (u.nitrous - 1) * 2.0);
  const nitroRechargeRate = 4.2 + (u.nitrous - 1) * 0.9;

  return {
    maxSpeedMs,
    maxSpeedKmh: topSpeedKmh,
    accel,
    lateralGrip,
    steerResponse,
    braking,
    driftControl,
    nitroMultiplier,
    nitroCapacity,
    nitroDrainRate,
    nitroRechargeRate,
    ratingSummary: {
      speed: Math.min(100, Math.round((topSpeedKmh / 315) * 100)),
      acceleration: Math.min(100, Math.round((accel / 44) * 100)),
      handling: Math.round(handlingScore),
      nitro: Math.min(100, Math.round(((nitroMultiplier - 1.2) / 0.42) * 100)),
    },
  };
}

export function getWeatherModifiers(weather: ActiveWeather, tireLevel = 1): WeatherPhysicsModifiers {
  // Higher tire upgrade reduces wet-weather traction penalty
  const wetMitigation = (tireLevel - 1) * 0.032;
  switch (weather) {
    case 'clear':
      return {
        gripMultiplier: 1.0,
        brakeMultiplier: 1.0,
        dragMultiplier: 1.0,
        driftScoreMultiplier: 1.0,
        windCrossForce: 0,
      };
    case 'overcast':
      return {
        gripMultiplier: 0.95,
        brakeMultiplier: 0.96,
        dragMultiplier: 1.02,
        driftScoreMultiplier: 1.05,
        windCrossForce: 0.25,
      };
    case 'rain':
      return {
        gripMultiplier: Math.min(0.94, 0.78 + wetMitigation),
        brakeMultiplier: Math.min(0.92, 0.8 + wetMitigation),
        dragMultiplier: 1.06,
        driftScoreMultiplier: 1.25,
        windCrossForce: 0.45,
      };
    case 'storm':
      return {
        gripMultiplier: Math.min(0.88, 0.68 + wetMitigation),
        brakeMultiplier: Math.min(0.86, 0.72 + wetMitigation),
        dragMultiplier: 1.12,
        driftScoreMultiplier: 1.4,
        windCrossForce: 1.15,
      };
  }
}

export function createCarState(params: {
  id: string;
  name: string;
  isPlayer: boolean;
  carId: CarId;
  customization: CarCustomization;
  track: CompiledTrack;
  gridSlot: number;
  aiSkill?: number;
}): CarPhysicsState {
  const { id, name, isPlayer, carId, customization, track, gridSlot, aiSkill = 0.92 } = params;
  // Stagger grid slightly behind start line (t = 0.985 - slot * 0.015)
  const slotRow = Math.floor(gridSlot / 2);
  const slotCol = gridSlot % 2 === 0 ? -1 : 1;
  const startT = 1 - (0.01 + slotRow * 0.018);
  const sample = getTrackPointAtProgress(track, startT);
  const lateralOffset = slotCol * 3.4;

  const x = sample.x + sample.rx * lateralOffset;
  const y = sample.y;
  const z = sample.z + sample.rz * lateralOffset;
  const heading = Math.atan2(-sample.tx, -sample.tz);

  return {
    id,
    name,
    isPlayer,
    carId,
    customization,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    heading,
    yawRate: 0,
    speedMs: 0,
    speedKmh: 0,
    forwardSpeedMs: 0,
    lateralSpeedMs: 0,
    steerAngle: 0,
    steerInputSmooth: 0,
    wheelSpin: 0,
    rpm: 1100,
    gear: 1,
    nitro: 100,
    nitroActive: false,
    drifting: false,
    driftAngleDeg: 0,
    driftComboScore: 0,
    totalDriftScore: 0,
    pitchRad: 0,
    rollRad: 0,
    sampleIndex: sample.index,
    trackProgress: startT,
    maxCheckpointProgress: 0,
    lap: 0, // Crosses start line at 0 -> becomes lap 1
    totalProgress: startT - 1,
    lapStartTimeMs: 0,
    bestLapMs: 0,
    lastLapMs: 0,
    finished: false,
    finishTimeMs: 0,
    topSpeedReachedKmh: 0,
    wallHitIntensity: 0,
    aiLaneOffset: slotCol * (2.6 + (gridSlot % 3) * 0.8),
    aiSkill,
  };
}

export function computeAiInput(
  state: CarPhysicsState,
  track: CompiledTrack,
  raceTimeMs: number,
  rivals: Array<{ id: string; x: number; z: number }> = [],
  playerTotalProgress?: number
): CarInputState {
  const proj = projectOntoTrack(track, state.x, state.z, state.sampleIndex);

  // Tighter steering lookahead prevents corner-cutting into guardrails on sharp hairpins
  const lookAheadT = 0.013 + Math.min(0.015, (state.speedMs / 82) * 0.015);
  const targetSample = getTrackPointAtProgress(track, proj.t + lookAheadT);

  // Scan ahead across 4 points to gauge true corner severity before turn-in
  let peakCurv = 0;
  let signedCurv = 0;
  for (const probeOffset of [0.014, 0.026, 0.04, 0.056]) {
    const s = getTrackPointAtProgress(track, proj.t + probeOffset);
    const absC = Math.abs(s.curvature);
    if (absC > peakCurv) {
      peakCurv = absC;
      signedCurv = s.curvature;
    }
  }

  const cornerSeverity = Math.min(1, peakCurv * 28);
  const laneWave = Math.sin(raceTimeMs * 0.00055 + state.aiSkill * 11) * 1.1;
  // Bias toward inside apex on bends, staying clear of walls
  const apexBias = Math.abs(signedCurv) > 0.007 ? -Math.sign(signedCurv) * track.halfWidth * 0.28 : 0;

  // Avoid rear-ending or locking bumpers with nearby cars ahead
  let avoidOffset = 0;
  for (let i = 0; i < rivals.length; i++) {
    const other = rivals[i];
    if (other.id === state.id) continue;
    const dx = other.x - state.x;
    const dz = other.z - state.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > 340) continue; // > 18.4m
    const forwardDist = dx * proj.tx + dz * proj.tz;
    if (forwardDist > 1.0 && forwardDist < 22.0) {
      const latDiff = dx * proj.rx + dz * proj.rz;
      if (Math.abs(latDiff) < 3.8) {
        // Pick the clearer side toward centerline
        const pushDir = latDiff >= 0 ? -1 : 1;
        avoidOffset += pushDir * (4.1 - Math.abs(latDiff));
      }
    }
  }

  let desiredOffset = state.aiLaneOffset * 0.65 + laneWave * 0.5 + apexBias + avoidOffset;
  // Pull decisively back toward track center if running close to guardrail
  if (proj.absLateral > track.halfWidth * 0.56) {
    desiredOffset = -Math.sign(proj.lateralOffset) * track.halfWidth * 0.18;
  }
  const safeLimit = track.halfWidth * 0.44;
  desiredOffset = Math.max(-safeLimit, Math.min(safeLimit, desiredOffset));

  const tx = targetSample.x + targetSample.rx * desiredOffset;
  const tz = targetSample.z + targetSample.rz * desiredOffset;

  const desiredHeading = Math.atan2(-(tx - state.x), -(tz - state.z));
  const angleErr = normalizeAngleDiff(desiredHeading, state.heading);

  const steer = Math.max(-1, Math.min(1, angleErr * 2.95));
  const targetCornerSpeed = Math.max(25, 80 - cornerSeverity * 46);

  // Adaptive competitive pace keeps AI wheel-to-wheel without runaway blowouts
  let paceMult = state.aiSkill;
  let catchupUrgency = false;
  if (playerTotalProgress !== undefined) {
    const gap = playerTotalProgress - state.totalProgress;
    if (gap > 0.025) {
      paceMult = Math.min(1.08, state.aiSkill + Math.min(0.14, gap * 0.9));
      catchupUrgency = true;
    } else if (gap < -0.14) {
      paceMult = Math.max(0.88, state.aiSkill - Math.min(0.1, (-gap - 0.14) * 0.45));
    }
  }

  let throttle = paceMult;
  let brake = 0;
  // Never brake at low speed — only trim entry speed when approaching sharp corners fast
  if (state.speedMs > targetCornerSpeed + 3.5 && cornerSeverity > 0.32 && Math.abs(angleErr) > 0.16) {
    throttle = 0.42;
    brake = Math.min(0.65, (state.speedMs - targetCornerSpeed) * 0.06);
  } else if (state.speedMs < 20) {
    throttle = Math.max(1.0, paceMult);
    brake = 0;
  }

  const nitro =
    Math.abs(angleErr) < 0.14 &&
    cornerSeverity < 0.25 &&
    state.nitro > (catchupUrgency ? 22 : 38) &&
    state.speedMs > 20;

  return {
    throttle,
    brake,
    steer,
    handbrake: false,
    nitro,
  };
}

export function stepCarPhysics(
  state: CarPhysicsState,
  input: CarInputState,
  track: CompiledTrack,
  weather: ActiveWeather,
  dt: number,
  raceTimeMs: number,
  totalLaps: number,
  mode: RaceMode
): void {
  const perf = computeCarPerformance(state.carId, state.customization);
  const weatherMod = getWeatherModifiers(weather, state.customization.upgrades.tires);

  state.wallHitIntensity = 0;

  // Forward & right unit vectors in XZ plane (heading = 0 -> -Z)
  const fx = -Math.sin(state.heading);
  const fz = -Math.cos(state.heading);
  const rx = Math.cos(state.heading);
  const rz = -Math.sin(state.heading);

  // Decompose current world velocity into car-local forward & lateral components
  let vForward = state.vx * fx + state.vz * fz;
  let vLateral = state.vx * rx + state.vz * rz;

  // Nitrous boost management
  const wantsNitro = input.nitro && state.nitro > 2 && input.throttle > 0.1 && !state.finished;
  state.nitroActive = wantsNitro;
  if (wantsNitro) {
    state.nitro = Math.max(0, state.nitro - perf.nitroDrainRate * dt);
  } else {
    const driftBonusRecharge = state.drifting ? 6.5 : 0;
    state.nitro = Math.min(
      perf.nitroCapacity,
      state.nitro + (perf.nitroRechargeRate + driftBonusRecharge) * dt
    );
  }

  const activeMaxSpeed = perf.maxSpeedMs * (wantsNitro ? perf.nitroMultiplier : 1.0);
  const activeAccel = perf.accel * (wantsNitro ? perf.nitroMultiplier * 1.15 : 1.0);

  // Steering & yaw dynamics (progressive keyboard/touch ramp, responsive turn-in, counter-steer drift stability)
  const absFwd = Math.abs(vForward);
  const speedNorm = Math.min(1, absFwd / 62);
  const lowSpeedFactor = absFwd > 0.2 ? Math.max(0.32, Math.min(1, absFwd / 2.2)) : 0;
  const highSpeedDamp = 1.0 - speedNorm * 0.28;
  const reverseSign = vForward < -0.2 ? -1 : 1;

  // Smooth yet immediate steering ramp for crisp highway lane-changes at high speed
  const steerSlew = Math.abs(input.steer) > Math.abs(state.steerInputSmooth) ? 18.0 : 22.0;
  state.steerInputSmooth += (input.steer - state.steerInputSmooth) * Math.min(1, steerSlew * dt);

  const targetSteerAngle = state.steerInputSmooth * 0.46;
  state.steerAngle += (targetSteerAngle - state.steerAngle) * Math.min(1, 18 * dt);

  // Counter-steering against active lateral slide stabilizes drift angle cleanly
  const isCounterSteering =
    Math.abs(vLateral) > 2.0 &&
    Math.abs(state.steerInputSmooth) > 0.15 &&
    Math.sign(state.steerInputSmooth) === Math.sign(vLateral);

  const driftSteerBoost = input.handbrake ? (isCounterSteering ? 0.92 : 1.24) : 1.0;
  const targetYawRate =
    state.steerInputSmooth *
    perf.steerResponse *
    lowSpeedFactor *
    highSpeedDamp *
    driftSteerBoost *
    reverseSign;

  const yawTrackRate = isCounterSteering ? 22 : 17.5;
  state.yawRate += (targetYawRate - state.yawRate) * Math.min(1, yawTrackRate * dt);
  state.heading += state.yawRate * dt;

  // Project existing world momentum onto updated chassis axes
  const nfx = -Math.sin(state.heading);
  const nfTargetZ = -Math.cos(state.heading);
  const nrx = Math.cos(state.heading);
  const nrz = -Math.sin(state.heading);

  vForward = state.vx * nfx + state.vz * nfTargetZ;
  vLateral = state.vx * nrx + state.vz * nrz;

  // Apply longitudinal throttle / brake / reverse along new heading
  if (input.throttle > 0) {
    const speedRatio = Math.max(0, vForward / activeMaxSpeed);
    const torqueCurve = Math.max(0.24, 1.08 - speedRatio * speedRatio * 0.72);
    vForward += input.throttle * activeAccel * torqueCurve * dt;
  }

  if (input.brake > 0) {
    if (vForward > 1.2) {
      vForward -= input.brake * perf.braking * 0.78 * weatherMod.brakeMultiplier * dt;
      if (vForward < 0) vForward = 0;
    } else {
      vForward -= input.brake * perf.accel * 0.62 * dt;
      vForward = Math.max(-20, vForward);
    }
  }

  // Rolling resistance & aerodynamic drag
  const dragCoeff = 0.0026 * weatherMod.dragMultiplier;
  const rollingDrag = 1.15;
  if (input.throttle <= 0.02 && input.brake <= 0.02) {
    if (Math.abs(vForward) < 0.25) {
      vForward = 0;
    } else {
      vForward -= Math.sign(vForward) * rollingDrag * dt;
    }
  }
  vForward -= vForward * Math.abs(vForward) * dragCoeff * dt;

  // Lateral tire friction (high grip carves corners cleanly; handbrake drops rear grip smoothly for drifts)
  const slipGripFactor = input.handbrake
    ? 3.1 + (perf.driftControl / 100) * 1.6
    : perf.lateralGrip * weatherMod.gripMultiplier;

  const lateralDamp = Math.exp(-slipGripFactor * dt);
  const prevLat = vLateral;
  vLateral *= lateralDamp;
  if (!input.handbrake) {
    const absorbed = Math.abs(prevLat - vLateral);
    vForward += absorbed * 0.08;
  } else {
    // Gentle speed scrub during deep handbrake drifts
    vForward *= Math.exp(-0.35 * dt);
  }
  vForward = Math.min(activeMaxSpeed, vForward);

  // Subtle crosswind perturbation in storms at high speed
  if (weatherMod.windCrossForce > 0 && absFwd > 25) {
    vLateral += Math.sin(raceTimeMs * 0.0017) * weatherMod.windCrossForce * dt;
  }

  state.vx = nfx * vForward + nrx * vLateral;
  state.vz = nfTargetZ * vForward + nrz * vLateral;

  // Integrate position
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // Track projection, elevation & barrier containment
  const proj = projectOntoTrack(track, state.x, state.z, state.sampleIndex);
  state.sampleIndex = proj.sampleIndex;
  state.y = proj.closestY;

  const barrierLimit = track.halfWidth - 1.35;
  if (proj.absLateral > barrierLimit) {
    const sign = Math.sign(proj.lateralOffset);
    // Clamp cleanly inside guardrail
    state.x = proj.closestX + proj.rx * sign * barrierLimit;
    state.z = proj.closestZ + proj.rz * sign * barrierLimit;

    // Soft slide along guardrail without pinball bouncing
    const vOut = state.vx * proj.rx + state.vz * proj.rz;
    if (vOut * sign > 0) {
      const impact = Math.abs(vOut);
      state.wallHitIntensity = impact > 2.8 ? Math.min(1, impact / 22) : 0;
      const bounce = impact > 4.0 ? 1.07 : 1.02;
      state.vx -= proj.rx * vOut * bounce;
      state.vz -= proj.rz * vOut * bounce;
      const scrapeRetention = impact > 2.8 ? Math.max(0.88, 1.0 - impact * 0.008) : 0.995;
      state.vx *= scrapeRetention;
      state.vz *= scrapeRetention;
      // Gently align nose along barrier tangent when scraping
      if (impact > 1.4) {
        const tangentHeading = Math.atan2(-proj.tx, -proj.tz);
        const hDiff = normalizeAngleDiff(tangentHeading, state.heading);
        state.heading += hDiff * Math.min(0.16, impact * 0.01);
      }
    }
  }

  // Recompute derived metrics
  state.forwardSpeedMs = state.vx * nfx + state.vz * nfTargetZ;
  state.lateralSpeedMs = state.vx * nrx + state.vz * nrz;
  state.speedMs = Math.hypot(state.vx, state.vz);
  state.speedKmh = state.speedMs * 3.6;
  if (state.speedKmh > state.topSpeedReachedKmh) {
    state.topSpeedReachedKmh = state.speedKmh;
  }

  // Wheel spin & suspension pitch/roll
  state.wheelSpin += (state.forwardSpeedMs / 0.36) * dt;
  const accelPitch = (input.throttle * 0.032 - input.brake * 0.045) * (wantsNitro ? 1.35 : 1.0);
  const turnRoll = -Math.max(-0.065, Math.min(0.065, state.yawRate * 0.022 + state.lateralSpeedMs * 0.002));
  state.pitchRad += (accelPitch - state.pitchRad) * Math.min(1, 10 * dt);
  state.rollRad += (turnRoll - state.rollRad) * Math.min(1, 10 * dt);

  // 6-speed gearbox & RPM calculation
  if (state.forwardSpeedMs < -0.5) {
    state.gear = -1;
    state.rpm = Math.min(7200, 1500 + (Math.abs(state.forwardSpeedMs) / 18) * 5200);
  } else {
    const speedRatio = Math.min(1, state.speedMs / Math.max(40, perf.maxSpeedMs));
    const gearThresholds = [0, 0.16, 0.33, 0.51, 0.70, 0.87, 1.05];
    let gear = 1;
    for (let g = 1; g <= 6; g++) {
      if (speedRatio >= gearThresholds[g - 1]) gear = g;
    }
    state.gear = gear;
    const gMin = gearThresholds[gear - 1];
    const gMax = gearThresholds[gear];
    const inGearRatio = Math.max(0, Math.min(1, (speedRatio - gMin) / (gMax - gMin)));
    const targetRpm = 2200 + inGearRatio * 5900 + (input.throttle > 0.2 ? 350 : 0);
    state.rpm += (Math.min(8400, targetRpm) - state.rpm) * Math.min(1, 14 * dt);
  }

  // Drift detection & scoring
  const slipAngleRad = state.speedMs > 8 ? Math.atan2(Math.abs(state.lateralSpeedMs), Math.abs(state.forwardSpeedMs) + 0.1) : 0;
  state.driftAngleDeg = (slipAngleRad * 180) / Math.PI;
  const isDrifting = state.speedKmh > 40 && state.driftAngleDeg > 9;
  state.drifting = isDrifting;

  if (isDrifting && !state.finished) {
    const ptsPerSec = state.driftAngleDeg * (state.speedKmh / 65) * 4.5 * weatherMod.driftScoreMultiplier;
    state.driftComboScore += ptsPerSec * dt;
    state.totalDriftScore += ptsPerSec * dt;
  } else {
    state.driftComboScore = Math.max(0, state.driftComboScore - 180 * dt);
  }

  // Lap & checkpoint progression
  const prevT = state.trackProgress;
  const currT = proj.t;
  state.trackProgress = currT;

  // Advance monotonic checkpoint inside the current lap
  if (currT > state.maxCheckpointProgress && currT - state.maxCheckpointProgress < 0.45) {
    state.maxCheckpointProgress = currT;
  }

  // Crossing start/finish line forward (from ~0.85+ to ~0.0-0.15)
  if (prevT > 0.82 && currT < 0.18) {
    if (state.lap === 0) {
      // Initial rolling cross over start line
      state.lap = 1;
      state.lapStartTimeMs = raceTimeMs;
      state.maxCheckpointProgress = currT;
    } else if (state.maxCheckpointProgress > 0.65) {
      const lapDuration = raceTimeMs - state.lapStartTimeMs;
      if (lapDuration > 4000) {
        state.lastLapMs = lapDuration;
        if (state.bestLapMs === 0 || lapDuration < state.bestLapMs) {
          state.bestLapMs = lapDuration;
        }
      }
      state.lapStartTimeMs = raceTimeMs;
      state.maxCheckpointProgress = currT;

      if (state.lap >= totalLaps && !state.finished) {
        state.finished = true;
        state.finishTimeMs = raceTimeMs;
      } else {
        state.lap += 1;
      }
    }
  }

  state.totalProgress =
    state.lap === 0 ? currT - 1 : state.lap - 1 + currT;
}

export function resolveCarCollisions(cars: CarPhysicsState[]): void {
  const minDist = 2.65;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001 && dist < minDist) {
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = (minDist - dist) * 0.5;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;
        if (velAlongNormal < 0) {
          const impulse = -velAlongNormal * 0.65;
          a.vx -= nx * impulse;
          a.vz -= nz * impulse;
          b.vx += nx * impulse;
          b.vz += nz * impulse;
        }
      }
    }
  }
}
