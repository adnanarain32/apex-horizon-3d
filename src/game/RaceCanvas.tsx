import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CAR_SPECS, TRACKS } from '../shared/catalog.ts';
import type {
  ActiveWeather,
  CarCustomization,
  CarId,
  RaceFinishPayload,
  RaceMode,
  RemoteCarTelemetry,
  TimePreset,
  TrackId,
  WeatherPreset,
} from '../shared/types.ts';
import { ProceduralAudio } from './audio.ts';
import { applyCarCustomizationToRig, buildCompositeCar, type CarVisualRig } from './carBuilder.ts';
import {
  type CarInputState,
  type CarPhysicsState,
  computeAiInput,
  createCarState,
  resolveCarCollisions,
  stepCarPhysics,
} from './physics.ts';
import { type CompiledTrack, compileTrack } from './trackMath.ts';
import { buildWorldEnvironment, type WorldEnvironmentRig } from './worldBuilder.ts';

export type CameraMode = 'chase' | 'hood' | 'far';

export interface RaceHudRefs {
  speedText: HTMLElement | null;
  needleGroup: SVGGElement | null;
  rpmArc: SVGPathElement | null;
  gearText: HTMLElement | null;
  nitroBar: HTMLElement | null;
  minimapPlayerDot: SVGCircleElement | null;
}

export interface DiscreteHudSnapshot {
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  raceTimeMs: number;
  bestLapMs: number;
  driftCombo: number;
  totalDriftScore: number;
  countdownText: string | null;
  activeWeather: ActiveWeather;
  dayPhaseLabel: string;
  cameraMode: CameraMode;
  topSpeedKmh: number;
  rivalsMinimap: Array<{ id: string; x: number; z: number; isPlayer: boolean }>;
}

interface RaceCanvasProps {
  scenePhase: 'title' | 'garage' | 'playing' | 'paused' | 'gameover';
  trackId: TrackId;
  mode: RaceMode;
  weatherPreset: WeatherPreset;
  timePreset: TimePreset;
  activeCarId: CarId;
  customization: CarCustomization;
  isMultiplayer: boolean;
  gridSlot?: number;
  muted: boolean;
  cameraCycleTrigger: number;
  respawnTrigger: number;
  raceResetKey: number;
  hudRefs: React.MutableRefObject<RaceHudRefs>;
  touchInputRef: React.MutableRefObject<CarInputState>;
  remoteTelemetryRef: React.MutableRefObject<Map<string, RemoteCarTelemetry>>;
  onSendTelemetry: (telemetry: RemoteCarTelemetry) => void;
  onHudSnapshot: (snap: DiscreteHudSnapshot) => void;
  onRaceFinish: (payload: RaceFinishPayload, standings: Array<{ name: string; pos: number; timeMs: number; driftScore: number; isPlayer: boolean }>) => void;
  onTogglePause: () => void;
  audioRef: React.MutableRefObject<ProceduralAudio | null>;
}

const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
const _dummyMatrix = new THREE.Matrix4();
const _dummyVec = new THREE.Vector3();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export default function RaceCanvas(props: RaceCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  // Mutable simulation bridge refs so WebGL mount stays 100% persistent
  const simBridgeRef = useRef<{
    rebuildWorld: (trackId: TrackId) => void;
    rebuildPlayerCar: (carId: CarId, custom: CarCustomization) => void;
    updatePlayerCustomization: (custom: CarCustomization) => void;
    resetRace: () => void;
    cycleCamera: () => void;
    respawnPlayer: () => void;
  } | null>(null);

  // Sync track changes without remounting renderer
  useEffect(() => {
    simBridgeRef.current?.rebuildWorld(props.trackId);
  }, [props.trackId]);

  // Sync car model swap
  useEffect(() => {
    simBridgeRef.current?.rebuildPlayerCar(props.activeCarId, props.customization);
  }, [props.activeCarId]);

  // Sync live garage paint/part changes
  useEffect(() => {
    simBridgeRef.current?.updatePlayerCustomization(props.customization);
  }, [props.customization]);

  // Sync new race start / restart
  useEffect(() => {
    simBridgeRef.current?.resetRace();
  }, [props.raceResetKey, props.mode, props.isMultiplayer]);

  // Camera toggle button trigger
  useEffect(() => {
    if (props.cameraCycleTrigger > 0) {
      simBridgeRef.current?.cycleCamera();
    }
  }, [props.cameraCycleTrigger]);

  // Respawn trigger
  useEffect(() => {
    if (props.respawnTrigger > 0) {
      simBridgeRef.current?.respawnPlayer();
    }
  }, [props.respawnTrigger]);

  // Mute sync
  useEffect(() => {
    props.audioRef.current?.setMuted(props.muted);
  }, [props.muted, props.audioRef]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.2,
      1400
    );

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const audio = new ProceduralAudio();
    propsRef.current.audioRef.current = audio;

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Pooled smoke / spark particle buffer (InstancedMesh, zero GC)
    const PARTICLE_POOL = 96;
    const particleGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const particleMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    const particleInst = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_POOL);
    particleInst.frustumCulled = false;
    scene.add(particleInst);

    const pData = Array.from({ length: PARTICLE_POOL }, () => ({
      active: false,
      x: 0,
      y: -50,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.5,
      scale: 1,
    }));
    let pCursor = 0;

    function spawnParticle(
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      scale: number,
      maxLife: number,
      hex: number
    ) {
      const p = pData[pCursor];
      pCursor = (pCursor + 1) % PARTICLE_POOL;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.life = 0;
      p.maxLife = maxLife;
      p.scale = scale;
      particleInst.setColorAt(pCursor, new THREE.Color(hex));
      if (particleInst.instanceColor) particleInst.instanceColor.needsUpdate = true;
    }

    // Dynamic world + cars state
    let compiledTrack: CompiledTrack = compileTrack(TRACKS[propsRef.current.trackId]);
    let worldRig: WorldEnvironmentRig = buildWorldEnvironment(scene, compiledTrack, propsRef.current.trackId, {
      isSoftwareGl,
      maxAnisotropy: maxAniso,
    });

    let playerState: CarPhysicsState;
    let playerRig: CarVisualRig;
    let aiStates: CarPhysicsState[] = [];
    let aiRigs: CarVisualRig[] = [];
    const remoteRigs = new Map<string, { rig: CarVisualRig; carId: CarId; x: number; y: number; z: number; heading: number }>();

    let cameraMode: CameraMode = 'chase';
    const camPos = new THREE.Vector3(0, 5, 12);
    const camLook = new THREE.Vector3(0, 1, 0);
    let trauma = 0;
    let hitstopTimer = 0;
    let showcaseOrbitAngle = 0.6;
    let isDraggingShowcase = false;
    let lastDragX = 0;

    let countdownTimer = 3.2;
    let lastBeepSec = 4;
    let raceElapsedMs = 0;
    let envElapsedSec = 0;
    let raceFinishedDispatched = false;
    let lastHudEmitTime = 0;
    let lastTelemetryEmitTime = 0;

    function clearAiAndRemoteCars() {
      aiRigs.forEach((r) => scene.remove(r.root));
      aiRigs = [];
      aiStates = [];
      remoteRigs.forEach((entry) => scene.remove(entry.rig.root));
      remoteRigs.clear();
    }

    function initCarsForCurrentTrack() {
      if (playerRig) scene.remove(playerRig.root);
      clearAiAndRemoteCars();

      const p = propsRef.current;
      playerState = createCarState({
        id: 'player',
        name: 'You',
        isPlayer: true,
        carId: p.activeCarId,
        customization: p.customization,
        track: compiledTrack,
        gridSlot: p.isMultiplayer ? (p.gridSlot ?? 0) : 0,
      });

      playerRig = buildCompositeCar(p.activeCarId, p.customization, {
        isSoftwareGl,
        enableSpotLight: true,
        maxAnisotropy: maxAniso,
      });
      playerRig.root.position.set(playerState.x, playerState.y, playerState.z);
      playerRig.root.rotation.y = playerState.heading;
      scene.add(playerRig.root);

      // Spawn 3 competitive AI rivals for Circuit / Drift solo modes
      if (!p.isMultiplayer && p.mode !== 'time-trial') {
        const u = p.customization.upgrades;
        const playerAvgLevel = (u.engine + u.turbo + u.tires + u.suspension + u.brakes + u.nitrous) / 6;
        const aiRoster: Array<{ id: string; name: string; carId: CarId; paint: string; skill: number; bonus: number }> = [
          { id: 'ai-1', name: 'Kaito R.', carId: 'valkyrie-rs', paint: '#06b6d4', skill: 0.99, bonus: 1 },
          { id: 'ai-2', name: 'Elena V.', carId: 'titan-v8', paint: '#ef4444', skill: 0.97, bonus: 0.5 },
          { id: 'ai-3', name: 'Marcus K.', carId: 'spectre-ev', paint: '#a3e635', skill: 0.94, bonus: 0 },
        ];
        aiRoster.forEach((ai, idx) => {
          const baseCust = structuredClone(CAR_SPECS[ai.carId].defaultCustomization);
          baseCust.paintColor = ai.paint;
          const lvl = Math.min(5, Math.max(2, Math.round(playerAvgLevel + ai.bonus)));
          baseCust.upgrades = {
            engine: lvl,
            turbo: lvl,
            tires: Math.min(5, lvl + 1),
            suspension: lvl,
            brakes: lvl,
            nitrous: lvl,
          };
          const st = createCarState({
            id: ai.id,
            name: ai.name,
            isPlayer: false,
            carId: ai.carId,
            customization: baseCust,
            track: compiledTrack,
            gridSlot: idx + 1,
            aiSkill: ai.skill,
          });
          const rig = buildCompositeCar(ai.carId, baseCust, {
            isSoftwareGl,
            enableSpotLight: false,
            maxAnisotropy: maxAniso,
          });
          rig.root.position.set(st.x, st.y, st.z);
          rig.root.rotation.y = st.heading;
          scene.add(rig.root);
          aiStates.push(st);
          aiRigs.push(rig);
        });
      }

      countdownTimer = 3.2;
      lastBeepSec = 4;
      raceElapsedMs = 0;
      raceFinishedDispatched = false;
      hitstopTimer = 0;
      trauma = 0;
    }

    initCarsForCurrentTrack();

    simBridgeRef.current = {
      rebuildWorld: (newTrackId: TrackId) => {
        worldRig.dispose();
        compiledTrack = compileTrack(TRACKS[newTrackId]);
        worldRig = buildWorldEnvironment(scene, compiledTrack, newTrackId, {
          isSoftwareGl,
          maxAnisotropy: maxAniso,
        });
        initCarsForCurrentTrack();
      },
      rebuildPlayerCar: (newCarId: CarId, custom: CarCustomization) => {
        if (playerRig) scene.remove(playerRig.root);
        playerState.carId = newCarId;
        playerState.customization = custom;
        playerRig = buildCompositeCar(newCarId, custom, {
          isSoftwareGl,
          enableSpotLight: true,
          maxAnisotropy: maxAniso,
        });
        playerRig.root.position.set(playerState.x, playerState.y, playerState.z);
        playerRig.root.rotation.y = playerState.heading;
        scene.add(playerRig.root);
      },
      updatePlayerCustomization: (custom: CarCustomization) => {
        if (playerRig && playerState) {
          playerState.customization = custom;
          applyCarCustomizationToRig(playerRig, custom);
        }
      },
      resetRace: () => {
        initCarsForCurrentTrack();
      },
      cycleCamera: () => {
        cameraMode = cameraMode === 'chase' ? 'hood' : cameraMode === 'hood' ? 'far' : 'chase';
      },
      respawnPlayer: () => {
        if (!playerState) return;
        const s = compiledTrack.samples[playerState.sampleIndex];
        playerState.x = s.x;
        playerState.y = s.y;
        playerState.z = s.z;
        playerState.vx = 0;
        playerState.vz = 0;
        playerState.heading = Math.atan2(-s.tx, -s.tz);
      },
    };

    // Unified Input Hygiene (held keys + blur cleanup)
    const keysHeld = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const code = e.code;
      keysHeld.add(code);

      if (propsRef.current.scenePhase === 'playing') {
        if (code === 'KeyC' && !e.repeat) {
          simBridgeRef.current?.cycleCamera();
        } else if (code === 'KeyR' && !e.repeat) {
          simBridgeRef.current?.respawnPlayer();
        } else if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
          propsRef.current.onTogglePause();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysHeld.delete(e.code);
    };
    const clearKeys = () => keysHeld.clear();

    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.scenePhase === 'garage' || propsRef.current.scenePhase === 'title') {
        isDraggingShowcase = true;
        lastDragX = e.clientX;
      }
      audio.ensureStarted();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (isDraggingShowcase) {
        const dx = e.clientX - lastDragX;
        lastDragX = e.clientX;
        showcaseOrbitAngle -= dx * 0.008;
      }
    };
    const onPointerUp = () => {
      isDraggingShowcase = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', clearKeys);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Pre-warm shaders on GPU devices
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function syncVisualCar(rig: CarVisualRig, state: CarPhysicsState, braking: boolean, nightFactor: number) {
      rig.root.position.set(state.x, state.y, state.z);
      rig.root.rotation.y = state.heading;
      rig.chassisGroup.rotation.x = state.pitchRad;
      rig.chassisGroup.rotation.z = state.rollRad;

      rig.frontWheels.forEach((fw) => {
        fw.rotation.y = state.steerAngle;
      });
      rig.wheelSpinGroups.forEach((wg) => {
        wg.rotation.x = -state.wheelSpin;
      });

      rig.flameCones.forEach((cone) => {
        cone.visible = state.nitroActive;
        if (state.nitroActive) {
          cone.scale.set(1, 1, 0.8 + Math.random() * 0.55);
        }
      });

      rig.taillightMaterial.emissiveIntensity = braking ? 4.0 : 1.4;
      rig.headlightMaterial.emissiveIntensity = nightFactor > 0.25 ? 3.5 : 1.4;
      if (rig.headlightSpot) {
        rig.headlightSpot.intensity = nightFactor > 0.2 ? 42 * nightFactor : 0;
      }
    }

    function updateDirectDomSpeedometer(state: CarPhysicsState) {
      const refs = propsRef.current.hudRefs.current;
      const kmh = Math.round(state.speedKmh);
      if (refs.speedText) {
        refs.speedText.textContent = String(kmh);
      }
      if (refs.gearText) {
        refs.gearText.textContent = state.gear === -1 ? 'R' : String(state.gear);
      }
      if (refs.needleGroup) {
        // Sweep from -128 deg (0 km/h) to +128 deg (300 km/h)
        const ratio = Math.min(1, kmh / 300);
        const deg = -128 + ratio * 256;
        refs.needleGroup.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      }
      if (refs.rpmArc) {
        const rpmRatio = Math.max(0, Math.min(1, (state.rpm - 1000) / 7400));
        const maxLen = 282;
        refs.rpmArc.style.strokeDashoffset = String((maxLen * (1 - rpmRatio)).toFixed(1));
      }
      if (refs.nitroBar) {
        refs.nitroBar.style.transform = `scaleX(${(state.nitro / 100).toFixed(3)})`;
      }
    }

    function tick(now = performance.now()) {
      if (disposed) return;
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      // Allow up to 0.25s real-time catchup via deterministic <=0.03s substeps for software WebGL
      const frameTime = Math.min(Math.max(rawDt, 0.001), 0.25);
      const dt = Math.min(frameTime, 0.05);

      const p = propsRef.current;
      envElapsedSec += frameTime;

      const envInfo = worldRig.updateEnvironment({
        timePreset: p.timePreset,
        weatherPreset: p.weatherPreset,
        elapsedSec: envElapsedSec,
        cameraPos: camera.position,
        dt,
      });

      if (p.scenePhase === 'title' || p.scenePhase === 'garage') {
        audio.updateDrivingLoops({
          active: false,
          rpm: 1100,
          throttle: 0,
          drifting: false,
          driftAngleDeg: 0,
          nitroActive: false,
        });

        if (!isDraggingShowcase) {
          showcaseOrbitAngle += frameTime * (p.scenePhase === 'garage' ? 0.35 : 0.18);
        }
        const radius = p.scenePhase === 'garage' ? 6.2 : 9.4;
        const height = p.scenePhase === 'garage' ? 2.1 : 2.6;
        const targetX = playerState.x + Math.sin(showcaseOrbitAngle) * radius;
        const targetZ = playerState.z + Math.cos(showcaseOrbitAngle) * radius;
        const damp = 1 - Math.exp(-5 * dt);
        camPos.lerp(_camDesiredPos.set(targetX, playerState.y + height, targetZ), damp);
        camLook.lerp(
          _camDesiredLook.set(
            playerState.x + (p.scenePhase === 'garage' ? 1.15 : 0),
            playerState.y + (p.scenePhase === 'garage' ? 0.85 : 0.1),
            playerState.z
          ),
          damp
        );
        camera.position.copy(camPos);
        camera.lookAt(camLook);
        camera.fov += (55 - camera.fov) * damp;
        camera.updateProjectionMatrix();

        syncVisualCar(playerRig, playerState, false, Math.max(0.45, envInfo.nightFactor));
      } else if (p.scenePhase === 'playing') {
        // Countdown before green light (advances in real wall time)
        let countdownText: string | null = null;
        if (countdownTimer > 0) {
          countdownTimer -= frameTime;
          const ceilSec = Math.ceil(countdownTimer);
          if (ceilSec >= 1 && ceilSec <= 3 && ceilSec < lastBeepSec) {
            lastBeepSec = ceilSec;
            audio.playCountdownTone(false);
          }
          if (countdownTimer <= 0) {
            audio.playCountdownTone(true);
            countdownText = 'GO!';
          } else {
            countdownText = String(Math.max(1, ceilSec));
          }
        }

        const raceLive = countdownTimer <= 0;

        if (hitstopTimer > 0) {
          hitstopTimer -= dt;
        } else {
          // Read player input (keyboard + mobile touch pads)
          const ti = p.touchInputRef.current;
          const kbThrottle = keysHeld.has('KeyW') || keysHeld.has('ArrowUp') ? 1 : 0;
          const kbBrake = keysHeld.has('KeyS') || keysHeld.has('ArrowDown') ? 1 : 0;
          const kbLeft = keysHeld.has('KeyA') || keysHeld.has('ArrowLeft') ? 1 : 0;
          const kbRight = keysHeld.has('KeyD') || keysHeld.has('ArrowRight') ? 1 : 0;
          const throttle = Math.max(kbThrottle, ti.throttle);
          const brake = Math.max(kbBrake, ti.brake);
          const steer = Math.max(-1, Math.min(1, kbLeft - kbRight + ti.steer));
          const handbrake = keysHeld.has('Space') || ti.handbrake;
          const nitro =
            keysHeld.has('ShiftLeft') || keysHeld.has('ShiftRight') || keysHeld.has('KeyN') || ti.nitro;

          const playerInput: CarInputState = raceLive && !playerState.finished
            ? { throttle, brake, steer, handbrake, nitro }
            : { throttle: 0, brake: 0.4, steer: 0, handbrake: false, nitro: false };

          const totalLaps = compiledTrack.def.defaultLaps;
          if (raceLive) {
            const steps = Math.max(1, Math.ceil(frameTime / 0.03));
            const subDt = frameTime / steps;

            for (let stepIdx = 0; stepIdx < steps; stepIdx++) {
              raceElapsedMs += subDt * 1000;
              const prevLap = playerState.lap;

              stepCarPhysics(
                playerState,
                playerInput,
                compiledTrack,
                envInfo.activeWeather,
                subDt,
                raceElapsedMs,
                totalLaps,
                p.mode
              );

              if (playerState.lap > prevLap && prevLap >= 1 && !playerState.finished) {
                audio.playLapChime(false);
              }

              if (playerState.wallHitIntensity > 0.25) {
                trauma = Math.min(1, trauma + playerState.wallHitIntensity * 0.7);
                if (playerState.wallHitIntensity > 0.55) hitstopTimer = 0.04;
                audio.playImpact(playerState.wallHitIntensity);
              }

              // Step AI rivals competitively with traffic awareness & adaptive pace
              const allCars = [playerState, ...aiStates];
              for (let i = 0; i < aiStates.length; i++) {
                const ai = aiStates[i];
                const aiInput = ai.finished
                  ? { throttle: 0, brake: 0.5, steer: 0, handbrake: false, nitro: false }
                  : computeAiInput(ai, compiledTrack, raceElapsedMs, allCars, playerState.totalProgress);
                stepCarPhysics(
                  ai,
                  aiInput,
                  compiledTrack,
                  envInfo.activeWeather,
                  subDt,
                  raceElapsedMs,
                  totalLaps,
                  p.mode
                );
              }

              resolveCarCollisions([playerState, ...aiStates]);
            }

            // Spawn tire smoke / drift particles
            if (playerState.drifting && Math.random() < 0.75) {
              const rx = Math.cos(playerState.heading) * 0.85;
              const rz = -Math.sin(playerState.heading) * 0.85;
              const bx = Math.sin(playerState.heading) * 1.35;
              const bz = Math.cos(playerState.heading) * 1.35;
              spawnParticle(
                playerState.x + bx + rx,
                playerState.y + 0.18,
                playerState.z + bz + rz,
                (Math.random() - 0.5) * 1.5,
                1.4 + Math.random(),
                (Math.random() - 0.5) * 1.5,
                0.7,
                0.55,
                envInfo.activeWeather === 'rain' ? 0x94a3b8 : 0xe2e8f0
              );
              spawnParticle(
                playerState.x + bx - rx,
                playerState.y + 0.18,
                playerState.z + bz - rz,
                (Math.random() - 0.5) * 1.5,
                1.4 + Math.random(),
                (Math.random() - 0.5) * 1.5,
                0.7,
                0.55,
                envInfo.activeWeather === 'rain' ? 0x94a3b8 : 0xe2e8f0
              );
            }
          }

          audio.updateDrivingLoops({
            active: raceLive && !playerState.finished,
            rpm: playerState.rpm,
            throttle: playerInput.throttle,
            drifting: playerState.drifting,
            driftAngleDeg: playerState.driftAngleDeg,
            nitroActive: playerState.nitroActive,
          });

          syncVisualCar(playerRig, playerState, playerInput.brake > 0.1, envInfo.nightFactor);
          for (let i = 0; i < aiStates.length; i++) {
            syncVisualCar(aiRigs[i], aiStates[i], false, envInfo.nightFactor);
          }

          // Sync Multiplayer remote cars
          if (p.isMultiplayer) {
            const remoteMap = p.remoteTelemetryRef.current;
            for (const [uid, tele] of remoteMap.entries()) {
              let entry = remoteRigs.get(uid);
              if (!entry || entry.carId !== tele.carId) {
                if (entry) scene.remove(entry.rig.root);
                const rig = buildCompositeCar(tele.carId, tele.customization, {
                  isSoftwareGl,
                  enableSpotLight: false,
                  maxAnisotropy: maxAniso,
                });
                scene.add(rig.root);
                entry = { rig, carId: tele.carId, x: tele.x, y: tele.y, z: tele.z, heading: tele.heading };
                remoteRigs.set(uid, entry);
              }
              const lerpF = 1 - Math.exp(-16 * dt);
              entry.x += (tele.x - entry.x) * lerpF;
              entry.y += (tele.y - entry.y) * lerpF;
              entry.z += (tele.z - entry.z) * lerpF;
              entry.heading = tele.heading;
              entry.rig.root.position.set(entry.x, entry.y, entry.z);
              entry.rig.root.rotation.y = entry.heading;
              entry.rig.frontWheels.forEach((fw) => (fw.rotation.y = tele.steerAngle));
              entry.rig.flameCones.forEach((c) => (c.visible = tele.nitroActive));
              entry.rig.taillightMaterial.emissiveIntensity = tele.braking ? 4.0 : 1.4;
              entry.rig.headlightMaterial.emissiveIntensity = envInfo.nightFactor > 0.25 ? 3.5 : 1.4;
            }

            if (now - lastTelemetryEmitTime > 50) {
              lastTelemetryEmitTime = now;
              p.onSendTelemetry({
                id: 'self',
                username: 'Player',
                carId: playerState.carId,
                customization: playerState.customization,
                x: playerState.x,
                y: playerState.y,
                z: playerState.z,
                heading: playerState.heading,
                speedMs: playerState.speedMs,
                steerAngle: playerState.steerAngle,
                nitroActive: playerState.nitroActive,
                braking: playerInput.brake > 0.1,
                lap: playerState.lap,
                progress: playerState.totalProgress,
                finished: playerState.finished,
                finishTimeMs: playerState.finishTimeMs,
              });
            }
          }

          // Check Race Finish
          if (playerState.finished && !raceFinishedDispatched) {
            raceFinishedDispatched = true;
            audio.playLapChime(true);
            audio.updateDrivingLoops({
              active: false,
              rpm: 1100,
              throttle: 0,
              drifting: false,
              driftAngleDeg: 0,
              nitroActive: false,
            });
            const remoteFinishEntries = p.isMultiplayer
              ? Array.from(p.remoteTelemetryRef.current.values()).map((tele) => ({
                  name: tele.username,
                  finished: tele.finished,
                  finishTimeMs: tele.finishTimeMs,
                  totalProgress: tele.progress,
                  totalDriftScore: 0,
                  isPlayer: false,
                }))
              : [];

            const allRacers = [
              ...(!p.isMultiplayer ? [playerState, ...aiStates] : [playerState]),
              ...remoteFinishEntries,
            ].sort((a, b) => {
              if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
              if (a.finished) return -1;
              if (b.finished) return 1;
              return b.totalProgress - a.totalProgress;
            });
            const pos = allRacers.findIndex((r) => r.isPlayer) + 1;
            const standings = allRacers.map((r, idx) => ({
              name: r.name,
              pos: idx + 1,
              timeMs: r.finished ? r.finishTimeMs : Math.round(raceElapsedMs + idx * 1400),
              driftScore: Math.round(r.totalDriftScore),
              isPlayer: r.isPlayer,
            }));

            p.onRaceFinish(
              {
                trackId: p.trackId,
                mode: p.mode,
                carId: playerState.carId,
                weather: envInfo.activeWeather,
                timePreset: p.timePreset,
                position: pos,
                totalRacers: allRacers.length,
                bestLapMs: playerState.bestLapMs || Math.round(raceElapsedMs / Math.max(1, totalLaps)),
                totalTimeMs: playerState.finishTimeMs || Math.round(raceElapsedMs),
                driftScore: Math.round(playerState.totalDriftScore),
                topSpeedKmh: Math.round(playerState.topSpeedReachedKmh),
                lapsCompleted: totalLaps,
                isMultiplayer: p.isMultiplayer,
              },
              standings
            );
          }
        }

        // Update pooled particles
        for (let i = 0; i < PARTICLE_POOL; i++) {
          const pt = pData[i];
          if (!pt.active) {
            _dummyMatrix.makeTranslation(0, -100, 0);
            particleInst.setMatrixAt(i, _dummyMatrix);
            continue;
          }
          pt.life += dt;
          if (pt.life >= pt.maxLife) {
            pt.active = false;
            _dummyMatrix.makeTranslation(0, -100, 0);
            particleInst.setMatrixAt(i, _dummyMatrix);
            continue;
          }
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.z += pt.vz * dt;
          const s = pt.scale * (1 + (pt.life / pt.maxLife) * 1.4) * (1 - pt.life / pt.maxLife);
          _dummyVec.set(pt.x, pt.y, pt.z);
          _dummyScale.set(s, s, s);
          _dummyMatrix.compose(_dummyVec, _dummyQuat, _dummyScale);
          particleInst.setMatrixAt(i, _dummyMatrix);
        }
        particleInst.instanceMatrix.needsUpdate = true;

        // Smooth Damped Chase / Hood / Far Camera + Speed FOV + Trauma Shake
        const fx = -Math.sin(playerState.heading);
        const fz = -Math.cos(playerState.heading);
        const camDamp = 1 - Math.exp(-9.5 * dt);

        if (cameraMode === 'hood') {
          _camDesiredPos.set(playerState.x + fx * 0.4, playerState.y + 1.38, playerState.z + fz * 0.4);
          _camDesiredLook.set(playerState.x + fx * 22, playerState.y + 1.0, playerState.z + fz * 22);
          camPos.lerp(_camDesiredPos, 1 - Math.exp(-22 * dt));
          camLook.lerp(_camDesiredLook, 1 - Math.exp(-22 * dt));
        } else {
          const distBack = cameraMode === 'far' ? 11.2 : 7.8;
          const heightUp = cameraMode === 'far' ? 4.2 : 2.95;
          _camDesiredPos.set(
            playerState.x - fx * distBack,
            playerState.y + heightUp,
            playerState.z - fz * distBack
          );
          _camDesiredLook.set(
            playerState.x + fx * 8.5,
            playerState.y + 1.05,
            playerState.z + fz * 8.5
          );
          camPos.lerp(_camDesiredPos, camDamp);
          camLook.lerp(_camDesiredLook, camDamp);
        }

        // Trauma shake
        trauma = Math.max(0, trauma - 2.4 * dt);
        const shake = trauma * trauma * 0.45;
        camera.position.set(
          camPos.x + (Math.random() - 0.5) * shake,
          camPos.y + (Math.random() - 0.5) * shake,
          camPos.z + (Math.random() - 0.5) * shake
        );
        camera.lookAt(camLook);

        const targetFov =
          60 +
          Math.min(16, (playerState.speedKmh / 240) * 14) +
          (playerState.nitroActive ? 5 : 0);
        camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6 * dt));
        camera.updateProjectionMatrix();

        // Direct DOM updates at 60Hz (Zero React reconciliation)
        updateDirectDomSpeedometer(playerState);

        // Discrete HUD snapshot throttled to ~8Hz
        if (now - lastHudEmitTime > 120) {
          lastHudEmitTime = now;
          const remoteProgress = p.isMultiplayer
            ? Array.from(p.remoteTelemetryRef.current.values()).map((tele) => ({
                isPlayer: false,
                totalProgress: tele.progress,
              }))
            : [];
          const allRacers = [
            playerState,
            ...aiStates,
            ...remoteProgress,
          ];
          allRacers.sort((a, b) => b.totalProgress - a.totalProgress);
          const pos = allRacers.findIndex((r) => r.isPlayer) + 1;

          const rivalsMinimap = [
            { id: 'player', x: playerState.x, z: playerState.z, isPlayer: true },
            ...aiStates.map((a) => ({ id: a.id, x: a.x, z: a.z, isPlayer: false })),
          ];
          for (const [rid, rdata] of remoteRigs.entries()) {
            rivalsMinimap.push({ id: rid, x: rdata.x, z: rdata.z, isPlayer: false });
          }

          p.onHudSnapshot({
            lap: Math.max(1, Math.min(compiledTrack.def.defaultLaps, playerState.lap || 1)),
            totalLaps: compiledTrack.def.defaultLaps,
            position: pos,
            totalRacers: allRacers.length,
            raceTimeMs: raceElapsedMs,
            bestLapMs: playerState.bestLapMs,
            driftCombo: Math.round(playerState.driftComboScore),
            totalDriftScore: Math.round(playerState.totalDriftScore),
            countdownText: countdownTimer > -0.7 ? countdownText : null,
            activeWeather: envInfo.activeWeather,
            dayPhaseLabel: envInfo.dayPhaseLabel,
            cameraMode,
            topSpeedKmh: Math.round(playerState.topSpeedReachedKmh),
            rivalsMinimap,
          });
        }
      } else {
        // Paused or Gameover: silence audio loops
        audio.updateDrivingLoops({
          active: false,
          rpm: 1100,
          throttle: 0,
          drifting: false,
          driftAngleDeg: 0,
          nitroActive: false,
        });
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(() => tick());
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', clearKeys);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      audio.dispose();
      worldRig.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="race-canvas-mount"
      className="fixed inset-0 w-full h-full select-none touch-none"
    />
  );
}
