import * as THREE from 'three';
import type { ActiveWeather, TimePreset, TrackId, WeatherPreset } from '../shared/types.ts';
import { createBoostPads } from './raceAssists.ts';
import type { CompiledTrack } from './trackMath.ts';

export interface WorldEnvironmentRig {
  worldGroup: THREE.Group;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  roadMaterial: THREE.MeshPhysicalMaterial;
  lampHeadMaterial: THREE.MeshStandardMaterial;
  rainSystem: THREE.LineSegments;
  rainPositions: Float32Array;
  dispose: () => void;
  updateEnvironment: (params: {
    timePreset: TimePreset;
    weatherPreset: WeatherPreset;
    elapsedSec: number;
    cameraPos: THREE.Vector3;
    dt: number;
  }) => { activeWeather: ActiveWeather; dayPhaseLabel: string; nightFactor: number };
}

function createAsphaltTexture(theme: 'harbor' | 'canyon' | 'alpine' | 'neon'): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle =
    theme === 'canyon'
      ? '#2c2927'
      : theme === 'alpine'
        ? '#252b34'
        : theme === 'neon'
          ? '#151926'
          : '#1e232c';
  ctx.fillRect(0, 0, 512, 512);

  // Asphalt micro-aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 25 + Math.floor(Math.random() * 36);
    ctx.fillStyle = `rgb(${v},${v},${v + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer crisp shoulder stripes
  ctx.fillStyle = theme === 'neon' ? '#e879f9' : theme === 'harbor' ? '#22d3ee' : '#f59e0b';
  ctx.fillRect(14, 0, 12, 512);
  ctx.fillRect(486, 0, 12, 512);

  // Dashed center line
  ctx.fillStyle = '#e2e8f0';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(252, y + 8, 8, 34);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  // Bump texture
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 256;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const g = 90 + Math.floor(Math.random() * 75);
    bCtx.fillStyle = `rgb(${g},${g},${g})`;
    bCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

function createCheckeredBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const size = 32;
  for (let y = 0; y < 128; y += size) {
    for (let x = 0; x < 512; x += size) {
      const dark = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = dark ? '#0b0e14' : '#f8fafc';
      ctx.fillRect(x, y, size, size);
    }
  }
  ctx.fillStyle = 'rgba(245, 158, 11, 0.94)';
  ctx.fillRect(0, 44, 512, 40);
  ctx.fillStyle = '#090b10';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX HORIZON · START / FINISH', 256, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTowerFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 12; y < 500; y += 22) {
    for (let x = 12; x < 244; x += 28) {
      const lit = (x * 7 + y * 13) % 5 !== 0;
      ctx.fillStyle = lit
        ? (y % 44 === 12 ? '#38bdf8' : '#fde68a')
        : '#1e293b';
      ctx.fillRect(x, y, 16, 12);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createBoostPadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(6, 182, 212, 0.22)';
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 116, 244);

  const colors = ['#f59e0b', '#22d3ee', '#38bdf8'];
  for (let i = 0; i < 3; i++) {
    const y = 190 - i * 66;
    ctx.strokeStyle = colors[i];
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(22, y + 26);
    ctx.lineTo(64, y - 10);
    ctx.lineTo(106, y + 26);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildClosedRibbonGeometry(
  track: CompiledTrack,
  halfOffsetLeft: number,
  halfOffsetRight: number,
  yOffset: number
): THREE.BufferGeometry {
  const { samples } = track;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const lx = s.x - s.rx * halfOffsetLeft;
    const lz = s.z - s.rz * halfOffsetLeft;
    const rx = s.x + s.rx * halfOffsetRight;
    const rz = s.z + s.rz * halfOffsetRight;

    positions.push(lx, s.y + yOffset, lz);
    positions.push(rx, s.y + yOffset, rz);

    const v = (i / n) * (track.totalLength / 14);
    uvs.push(0, v);
    uvs.push(1, v);
  }

  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c);
    indices.push(b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBarrierWallGeometry(
  track: CompiledTrack,
  lateralOffset: number,
  height: number
): THREE.BufferGeometry {
  const { samples } = track;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const bx = s.x + s.rx * lateralOffset;
    const bz = s.z + s.rz * lateralOffset;
    positions.push(bx, s.y + 0.05, bz);
    positions.push(bx, s.y + height, bz);
    const u = (i / n) * 80;
    uvs.push(u, 0);
    uvs.push(u, 1);
  }

  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b);
    indices.push(b, c, d);
    // Double sided thickness via reverse winding
    indices.push(a, b, c);
    indices.push(b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildWorldEnvironment(
  scene: THREE.Scene,
  track: CompiledTrack,
  trackId: TrackId,
  options: { isSoftwareGl: boolean; maxAnisotropy: number }
): WorldEnvironmentRig {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];

  // Lighting rig (1 shadow-casting directional key + hemisphere fill)
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sunLight.position.set(120, 140, 80);
  if (!options.isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 420;
    const d = 180;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
  }
  worldGroup.add(sunLight);
  worldGroup.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x1e293b, 0.9);
  worldGroup.add(hemiLight);

  scene.fog = new THREE.FogExp2(0x111827, 0.0028);
  scene.background = new THREE.Color(0x111827);

  // Gradient Sky Dome so horizon & zenith blend seamlessly with fog
  const skyGeo = new THREE.SphereGeometry(950, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x0f172a) },
      uHorizon: { value: new THREE.Color(0x334155) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      void main() {
        float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  worldGroup.add(skyDome);
  disposableGeos.push(skyGeo);
  disposableMats.push(skyMat);

  // Extended terrain base
  const terrainColor =
    track.def.theme === 'canyon'
      ? 0x7c4629
      : track.def.theme === 'alpine'
        ? 0xcbd5e1
        : track.def.theme === 'neon'
          ? 0x0b0f1b
          : 0x182430;
  const terrainGeo = new THREE.PlaneGeometry(2400, 2400, 1, 1);
  terrainGeo.rotateX(-Math.PI / 2);
  const terrainMat = new THREE.MeshStandardMaterial({
    color: terrainColor,
    roughness: 0.92,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.position.y = -0.4;
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);
  disposableGeos.push(terrainGeo);
  disposableMats.push(terrainMat);

  // Harbor water bay for Neo-Harbor
  if (track.def.theme === 'harbor') {
    const waterGeo = new THREE.PlaneGeometry(2200, 2200);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b3a53,
      roughness: 0.14,
      metalness: 0.6,
      clearcoat: 0.9,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(520, -0.22, -200);
    worldGroup.add(waterMesh);
    disposableGeos.push(waterGeo);
    disposableMats.push(waterMat);
  }

  // Track Asphalt Ribbon
  const { map: roadMap, bumpMap: roadBump } = createAsphaltTexture(track.def.theme);
  roadMap.anisotropy = options.maxAnisotropy;
  disposableTex.push(roadMap, roadBump);

  const roadMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: roadMap,
    bumpMap: roadBump,
    bumpScale: 0.03,
    roughness: 0.78,
    metalness: 0.08,
    clearcoat: 0.05,
    clearcoatRoughness: 0.12,
  });
  const roadGeo = buildClosedRibbonGeometry(track, track.halfWidth, track.halfWidth, 0.04);
  const roadMesh = new THREE.Mesh(roadGeo, roadMaterial);
  roadMesh.receiveShadow = true;
  worldGroup.add(roadMesh);
  disposableGeos.push(roadGeo);
  disposableMats.push(roadMaterial);

  // Raised Apex Curbs (Left & Right shoulders)
  const curbMat = new THREE.MeshStandardMaterial({
    color:
      track.def.theme === 'neon'
        ? 0xd946ef
        : track.def.theme === 'harbor'
          ? 0x0ea5e9
          : 0xef4444,
    emissive: track.def.theme === 'neon' ? 0x701a75 : 0x000000,
    emissiveIntensity: track.def.theme === 'neon' ? 0.85 : 0,
    roughness: 0.65,
    metalness: 0.1,
  });
  const curbGeoL = buildClosedRibbonGeometry(track, track.halfWidth + 1.1, -track.halfWidth + 0.25, 0.07);
  const curbGeoR = buildClosedRibbonGeometry(track, -track.halfWidth + 0.25, track.halfWidth + 1.1, 0.07);
  worldGroup.add(new THREE.Mesh(curbGeoL, curbMat), new THREE.Mesh(curbGeoR, curbMat));
  disposableGeos.push(curbGeoL, curbGeoR);
  disposableMats.push(curbMat);

  // Glowing 3D Chevron Boost Pads placed along track straights/exits
  const boostPads = createBoostPads(track);
  const boostTex = createBoostPadTexture();
  boostTex.anisotropy = options.maxAnisotropy;
  disposableTex.push(boostTex);
  const boostGeo = new THREE.PlaneGeometry(3.6, 5.4);
  boostGeo.rotateX(-Math.PI / 2);
  const boostMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: boostTex,
    emissive: 0x22d3ee,
    emissiveMap: boostTex,
    emissiveIntensity: 1.6,
    transparent: true,
    roughness: 0.3,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  for (const pad of boostPads) {
    const padMesh = new THREE.Mesh(boostGeo, boostMat);
    padMesh.position.set(pad.x, pad.y + 0.09, pad.z);
    padMesh.rotation.y = pad.heading;
    worldGroup.add(padMesh);
  }
  disposableGeos.push(boostGeo);
  disposableMats.push(boostMat);

  // Guardrail Ribbon Walls
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.45,
    metalness: 0.65,
  });
  const railGeoL = buildBarrierWallGeometry(track, -track.halfWidth - 1.0, 0.85);
  const railGeoR = buildBarrierWallGeometry(track, track.halfWidth + 1.0, 0.85);
  worldGroup.add(new THREE.Mesh(railGeoL, railMat), new THREE.Mesh(railGeoR, railMat));
  disposableGeos.push(railGeoL, railGeoR);
  disposableMats.push(railMat);

  // Start / Finish Overhead Gantry Arch (tall landmark visible on spawn)
  const startSample = track.samples[0];
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startSample.x, startSample.y, startSample.z);
  gantryGroup.rotation.y = Math.atan2(-startSample.tx, -startSample.tz);

  const pillarGeo = new THREE.BoxGeometry(1.1, 9.5, 1.1);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 });
  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-track.halfWidth - 0.8, 4.75, 0);
  leftPillar.castShadow = true;
  const rightPillar = leftPillar.clone();
  rightPillar.position.x = track.halfWidth + 0.8;

  const bannerTex = createCheckeredBannerTexture();
  bannerTex.anisotropy = options.maxAnisotropy;
  disposableTex.push(bannerTex);
  const bannerGeo = new THREE.BoxGeometry(track.def.roadWidth + 2.4, 2.3, 0.9);
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: bannerTex,
    roughness: 0.35,
  });
  const bannerMesh = new THREE.Mesh(bannerGeo, bannerMat);
  bannerMesh.position.set(0, 8.6, 0);
  bannerMesh.castShadow = true;

  // Start line white strip on asphalt
  const startStripGeo = new THREE.PlaneGeometry(track.def.roadWidth - 0.5, 2.2);
  startStripGeo.rotateX(-Math.PI / 2);
  const startStripMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: bannerTex,
    roughness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const startStrip = new THREE.Mesh(startStripGeo, startStripMat);
  startStrip.position.set(0, 0.08, 0);

  gantryGroup.add(leftPillar, rightPillar, bannerMesh, startStrip);
  worldGroup.add(gantryGroup);
  disposableGeos.push(pillarGeo, bannerGeo, startStripGeo);
  disposableMats.push(pillarMat, bannerMat, startStripMat);

  // Trackside Streetlamps (InstancedMesh poles + emissive lamp heads)
  const lampCount = 48;
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.18, 7.5, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 });
  const headGeo = new THREE.BoxGeometry(1.4, 0.25, 0.5);
  const lampHeadMaterial = new THREE.MeshStandardMaterial({
    color: 0xffedd5,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const headInst = new THREE.InstancedMesh(headGeo, lampHeadMaterial, lampCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < lampCount; i++) {
    const sIdx = Math.floor((i / lampCount) * track.samples.length);
    const s = track.samples[sIdx];
    const side = i % 2 === 0 ? 1 : -1;
    const dist = track.halfWidth + 2.2;
    const px = s.x + s.rx * side * dist;
    const pz = s.z + s.rz * side * dist;
    const yaw = Math.atan2(-s.tx, -s.tz);

    dummy.position.set(px, s.y + 3.75, pz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px - s.rx * side * 0.65, s.y + 7.45, pz - s.rz * side * 0.65);
    dummy.updateMatrix();
    headInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.computeBoundingSphere();
  headInst.computeBoundingSphere();
  worldGroup.add(poleInst, headInst);
  disposableGeos.push(poleGeo, headGeo);
  disposableMats.push(poleMat, lampHeadMaterial);

  // Track-specific Instanced Environment Landmarks (keeps away from road corridor)
  const isCity = track.def.theme === 'harbor' || track.def.theme === 'neon';
  const propCount = 96;
  const propGeo = isCity
    ? new THREE.BoxGeometry(12, 42, 12)
    : track.def.theme === 'canyon'
      ? new THREE.CylinderGeometry(8, 15, 34, 7)
      : new THREE.ConeGeometry(5.5, 22, 7);

  let towerTex: THREE.CanvasTexture | null = null;
  if (isCity) {
    towerTex = createTowerFacadeTexture();
    towerTex.anisotropy = options.maxAnisotropy;
    towerTex.repeat.set(1, 3);
    disposableTex.push(towerTex);
  }

  const propMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: towerTex,
    roughness: isCity ? 0.38 : 0.88,
    metalness: isCity ? 0.45 : 0.05,
  });

  const propInst = new THREE.InstancedMesh(propGeo, propMat, propCount);
  const colorTmp = new THREE.Color();
  let placed = 0;

  // Deterministic pseudo-random generator per trackId
  let seed =
    trackId === 'neo-harbor'
      ? 101
      : trackId === 'redrock-canyon'
        ? 202
        : trackId === 'neon-skyline'
          ? 404
          : 303;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let attempt = 0; attempt < 420 && placed < propCount; attempt++) {
    const s = track.samples[Math.floor(rand() * track.samples.length)];
    const side = rand() > 0.5 ? 1 : -1;
    const offset = track.halfWidth + 24 + rand() * 145;
    const px = s.x + s.rx * side * offset;
    const pz = s.z + s.rz * side * offset;

    // Ensure prop doesn't encroach on any other curve segment
    let clearOfTrack = true;
    for (let k = 0; k < track.samples.length; k += 8) {
      const check = track.samples[k];
      if (Math.hypot(px - check.x, pz - check.z) < track.halfWidth + 16) {
        clearOfTrack = false;
        break;
      }
    }
    if (!clearOfTrack) continue;

    const sx = 0.65 + rand() * 0.9;
    const sy = 0.55 + rand() * 1.35;
    const sz = 0.65 + rand() * 0.9;
    const baseH = isCity ? 21 * sy : track.def.theme === 'canyon' ? 17 * sy : 11 * sy;

    dummy.position.set(px, baseH - 0.5, pz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    propInst.setMatrixAt(placed, dummy.matrix);

    if (track.def.theme === 'neon') {
      colorTmp.setHSL(0.74 + rand() * 0.14, 0.45, 0.2 + rand() * 0.16);
    } else if (track.def.theme === 'harbor') {
      colorTmp.setHSL(0.58 + rand() * 0.06, 0.25, 0.18 + rand() * 0.16);
    } else if (track.def.theme === 'canyon') {
      colorTmp.setHSL(0.05 + rand() * 0.04, 0.52, 0.34 + rand() * 0.15);
    } else {
      colorTmp.setHSL(0.38 + rand() * 0.05, 0.36, 0.22 + rand() * 0.14);
    }
    propInst.setColorAt(placed, colorTmp);
    placed++;
  }
  propInst.count = placed;
  propInst.computeBoundingSphere();
  worldGroup.add(propInst);
  disposableGeos.push(propGeo);
  disposableMats.push(propMat);

  // Pooled 3D Rain Particle Streaks (LineSegments, zero GC)
  const rainCount = 600;
  const rainPositions = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    const rx = (Math.random() - 0.5) * 90;
    const ry = Math.random() * 35;
    const rz = (Math.random() - 0.5) * 90;
    const idx = i * 6;
    rainPositions[idx] = rx;
    rainPositions[idx + 1] = ry;
    rainPositions[idx + 2] = rz;
    rainPositions[idx + 3] = rx - 0.25;
    rainPositions[idx + 4] = ry - 1.3;
    rainPositions[idx + 5] = rz;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.48,
  });
  const rainSystem = new THREE.LineSegments(rainGeo, rainMat);
  rainSystem.frustumCulled = false;
  rainSystem.visible = false;
  worldGroup.add(rainSystem);
  disposableGeos.push(rainGeo);
  disposableMats.push(rainMat);

  const skyColorTmp = new THREE.Color();
  const zenithTmp = new THREE.Color();
  const sunColorTmp = new THREE.Color();
  const groundColorTmp = new THREE.Color();

  function updateEnvironment(params: {
    timePreset: TimePreset;
    weatherPreset: WeatherPreset;
    elapsedSec: number;
    cameraPos: THREE.Vector3;
    dt: number;
  }): { activeWeather: ActiveWeather; dayPhaseLabel: string; nightFactor: number } {
    // 1. Resolve day-night phase (0..1, 0=midnight, 0.25=dawn, 0.5=noon, 0.75=sunset)
    let phase = 0.5;
    if (params.timePreset === 'midnight') phase = 0.02;
    else if (params.timePreset === 'dawn') phase = 0.30;
    else if (params.timePreset === 'noon') phase = 0.5;
    else if (params.timePreset === 'sunset') phase = 0.70;
    else {
      phase = (0.70 + params.elapsedSec / 90) % 1;
    }

    // 2. Resolve dynamic weather
    let activeWeather: ActiveWeather = 'clear';
    if (params.weatherPreset === 'dynamic') {
      const cycle = Math.floor(params.elapsedSec / 28) % 4;
      activeWeather = cycle === 0 ? 'clear' : cycle === 1 ? 'overcast' : cycle === 2 ? 'rain' : 'storm';
    } else {
      activeWeather = params.weatherPreset;
    }

    const sunAngle = (phase - 0.25) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const daylight = Math.max(0, Math.min(1, (sunY + 0.12) / 1.12));
    const nightFactor = 1 - daylight;

    const dayPhaseLabel =
      sunY < -0.05 ? 'Night' : sunY < 0.38 ? (sunX > 0 ? 'Dawn' : 'Sunset') : 'Daylight';

    // Sky & fog colors
    if (daylight < 0.16) {
      skyColorTmp.setHex(0x0b1220);
      zenithTmp.setHex(0x050811);
      sunColorTmp.setHex(0x64748b);
      groundColorTmp.setHex(0x090e18);
    } else if (daylight < 0.52) {
      skyColorTmp.setHex(0x8c4632).lerp(new THREE.Color(0xd97706), 0.35);
      zenithTmp.setHex(0x161b33);
      sunColorTmp.setHex(0xfdba74);
      groundColorTmp.setHex(0x1f1d2b);
    } else {
      skyColorTmp.setHex(0x7dd3fc).lerp(new THREE.Color(0xbae6fd), 0.3);
      zenithTmp.setHex(0x0284c7);
      sunColorTmp.setHex(0xfff4e0);
      groundColorTmp.setHex(0x334155);
    }

    // Weather atmosphere overrides
    let fogDensity = 0.0026;
    let sunIntensity = 0.55 + daylight * 2.0;
    let wetSheen = 0.05;
    let roadRoughness = 0.78;

    if (activeWeather === 'overcast') {
      skyColorTmp.lerp(new THREE.Color(0x64748b), 0.62);
      zenithTmp.lerp(new THREE.Color(0x334155), 0.65);
      fogDensity = 0.0038;
      sunIntensity *= 0.65;
    } else if (activeWeather === 'rain') {
      skyColorTmp.lerp(new THREE.Color(0x334155), 0.72);
      zenithTmp.lerp(new THREE.Color(0x0f172a), 0.75);
      fogDensity = 0.0052;
      sunIntensity *= 0.52;
      wetSheen = 0.85;
      roadRoughness = 0.22;
    } else if (activeWeather === 'storm') {
      skyColorTmp.lerp(new THREE.Color(0x111827), 0.85);
      zenithTmp.lerp(new THREE.Color(0x05070d), 0.9);
      fogDensity = 0.0074;
      sunIntensity *= 0.38;
      wetSheen = 0.95;
      roadRoughness = 0.15;
    }

    skyDome.position.set(params.cameraPos.x, 0, params.cameraPos.z);
    skyMat.uniforms.uHorizon.value.copy(skyColorTmp);
    skyMat.uniforms.uZenith.value.copy(zenithTmp);

    if (scene.background instanceof THREE.Color) {
      scene.background.copy(skyColorTmp);
    }
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(skyColorTmp);
      scene.fog.density = fogDensity;
    }

    sunLight.position.set(sunX * 150, Math.max(24, sunY * 160), 75);
    sunLight.color.copy(sunColorTmp);
    sunLight.intensity = sunIntensity;

    hemiLight.color.copy(skyColorTmp);
    hemiLight.groundColor.copy(groundColorTmp);
    hemiLight.intensity = 0.45 + daylight * 0.55;

    roadMaterial.roughness = roadRoughness;
    roadMaterial.clearcoat = wetSheen;

    lampHeadMaterial.emissiveIntensity = nightFactor > 0.3 || activeWeather === 'storm' ? 2.6 : 0.2;

    // Update pooled 3D rain streaks around camera
    const raining = activeWeather === 'rain' || activeWeather === 'storm';
    rainSystem.visible = raining;
    if (raining) {
      const fallSpeed = activeWeather === 'storm' ? 48 : 34;
      const windX = activeWeather === 'storm' ? -12 : -3;
      const cx = params.cameraPos.x;
      const cz = params.cameraPos.z;
      for (let i = 0; i < rainCount; i++) {
        const idx = i * 6;
        rainPositions[idx] += windX * params.dt;
        rainPositions[idx + 1] -= fallSpeed * params.dt;
        if (rainPositions[idx + 1] < 0) {
          rainPositions[idx] = cx + (Math.random() - 0.5) * 90;
          rainPositions[idx + 1] = 28 + Math.random() * 12;
          rainPositions[idx + 2] = cz + (Math.random() - 0.5) * 90;
        }
        // Keep streaks wrapped near moving camera
        if (Math.abs(rainPositions[idx] - cx) > 48) {
          rainPositions[idx] = cx + (Math.random() - 0.5) * 90;
        }
        if (Math.abs(rainPositions[idx + 2] - cz) > 48) {
          rainPositions[idx + 2] = cz + (Math.random() - 0.5) * 90;
        }
        rainPositions[idx + 3] = rainPositions[idx] + windX * 0.035;
        rainPositions[idx + 4] = rainPositions[idx + 1] - 1.35;
        rainPositions[idx + 5] = rainPositions[idx + 2];
      }
      (rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    return { activeWeather, dayPhaseLabel, nightFactor };
  }

  function dispose() {
    scene.remove(worldGroup);
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
    disposableTex.forEach((t) => t.dispose());
  }

  return {
    worldGroup,
    sunLight,
    hemiLight,
    roadMaterial,
    lampHeadMaterial,
    rainSystem,
    rainPositions,
    dispose,
    updateEnvironment,
  };
}
