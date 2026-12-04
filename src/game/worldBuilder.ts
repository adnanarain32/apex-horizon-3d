import * as THREE from 'three';
import type { ActiveWeather, TimePreset, TrackId, WeatherPreset } from '../shared/types.ts';
import {
  createAsphaltTextures,
  createCurbTexture,
  createGantrySignTexture,
  createGuardrailTexture,
  createRockStrataTexture,
  createTerrainTextures,
  createTowerFacadeTexture,
} from './proceduralTextures.ts';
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

function createCheckeredBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const size = 32;
  for (let y = 0; y < 128; y += size) {
    for (let x = 0; x < 512; x += size) {
      const dark = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = dark ? '#0f172a' : '#dce3ed';
      ctx.fillRect(x, y, size, size);
    }
  }
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, 42, 512, 44);
  ctx.fillStyle = '#0b0f17';
  ctx.font = 'bold 25px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX HORIZON · START / FINISH', 256, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBoostPadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(6, 182, 212, 0.24)';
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
  yOffset: number,
  uvRepeatDivisor = 14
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

    const v = (i / n) * (track.totalLength / uvRepeatDivisor);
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

function buildRoadbedSkirtGeometry(
  track: CompiledTrack,
  lateralOffset: number,
  topYOffset: number,
  bottomYOffset: number,
  flipSide: boolean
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
    positions.push(bx, s.y + bottomYOffset, bz);
    positions.push(bx, s.y + topYOffset, bz);
    const u = (i / n) * 90;
    uvs.push(u, 0);
    uvs.push(u, 1);
  }

  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    if (flipSide) {
      indices.push(a, b, c);
      indices.push(b, d, c);
    } else {
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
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
  baseYOffset: number,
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
    positions.push(bx, s.y + baseYOffset, bz);
    positions.push(bx, s.y + baseYOffset + height, bz);
    const u = (i / n) * 140;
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

function buildTrackTerrainHeightSampler(track: CompiledTrack): (x: number, z: number) => number {
  const { samples } = track;
  const theme = track.def.theme;
  const centerX = (track.minX + track.maxX) * 0.5;
  const centerZ = (track.minZ + track.maxZ) * 0.5;
  const spanRadius = Math.max(track.maxX - track.minX, track.maxZ - track.minZ) * 0.52;

  return (x: number, z: number) => {
    // On Neo-Harbor, eastern side (x > 60) slopes cleanly down into the bay seabed (-2.4) so zero terrain ever clips water (-0.95)
    if (theme === 'harbor' && x > 92) {
      return -2.4;
    }

    let bestDistSq = Infinity;
    let nearestY = 0;
    for (let i = 0; i < samples.length; i += 6) {
      const s = samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        nearestY = s.y;
      }
    }
    const dist = Math.sqrt(bestDistSq);
    const corridorClear = track.halfWidth + 15;
    const roadBaseY = theme === 'harbor' ? Math.max(-0.42, nearestY - 0.52) : nearestY - 0.58;

    const n1 = Math.sin(x * 0.011 + 0.4) * Math.cos(z * 0.011 - 0.2);
    const n2 = Math.sin(x * 0.027 - z * 0.021) * 0.45;
    const radialDist = Math.hypot(x - centerX, z - centerZ);
    const outerRim = Math.max(0, (radialDist - spanRadius - 90) / 260);

    let resultY = roadBaseY;
    if (dist > corridorClear) {
      const blend = Math.min(1, (dist - corridorClear) / 56);
      const smooth = blend * blend * (3 - 2 * blend);

      let naturalY = -0.5;
      if (theme === 'alpine') {
        naturalY = 2.0 + n1 * 11 + n2 * 6 + outerRim * outerRim * 46;
      } else if (theme === 'canyon') {
        naturalY = 1.0 + n1 * 7 + Math.abs(n2) * 8 + outerRim * outerRim * 36;
      } else if (theme === 'harbor') {
        naturalY = 0.4 + n1 * 2.1 + outerRim * 12;
      } else {
        naturalY = -0.55 + outerRim * 8;
      }
      resultY = roadBaseY + (naturalY - roadBaseY) * smooth;
    }

    if (theme === 'harbor' && x > 60) {
      const shoreT = Math.min(1, (x - 60) / 32);
      const shoreSmooth = shoreT * shoreT * (3 - 2 * shoreT);
      resultY = resultY + (-2.4 - resultY) * shoreSmooth;
    }

    return resultY;
  };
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

  // Lighting rig (1 shadow-casting directional key + sky/ground HemisphereLight fill)
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sunLight.position.set(120, 140, 80);
  if (!options.isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 420;
    const d = 185;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
  }
  worldGroup.add(sunLight);
  worldGroup.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x1e293b, 0.92);
  worldGroup.add(hemiLight);

  scene.fog = new THREE.FogExp2(0x111827, 0.0024);
  scene.background = new THREE.Color(0x111827);

  // Atmospheric Sky Dome with Sun/Moon Corona, Procedural Clouds & Night Stars
  const skyGeo = new THREE.SphereGeometry(980, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x0f172a) },
      uHorizon: { value: new THREE.Color(0x334155) },
      uSunColor: { value: new THREE.Color(0xfff4e0) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
      uCloudDensity: { value: 0.25 },
      uNightFactor: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vLocalPos;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uCloudDensity;
      uniform float uNightFactor;
      uniform float uTime;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbmClouds(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p = p * 2.03 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.52));

        // Sun / Moon atmospheric corona & crisp disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 10.0) * 0.34 * (1.0 - uCloudDensity * 0.55);
        col += uSunColor * smoothstep(0.9972, 0.9994, sunDot) * 1.15 * (1.0 - uCloudDensity * 0.65);

        // Subtle pinpoint night starfield (only visible at deep twilight/midnight)
        if (uNightFactor > 0.72 && h > 0.08) {
          vec2 starCoord = dir.xz / (dir.y + 0.35) * 140.0;
          vec2 starCell = floor(starCoord);
          vec2 starLocal = fract(starCoord) - 0.5;
          float starVal = hash21(starCell);
          if (starVal > 0.9935) {
            float pt = smoothstep(0.24, 0.03, length(starLocal));
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + starVal * 120.0);
            col += vec3(0.88, 0.93, 1.0) * pt * twinkle * smoothstep(0.72, 0.95, uNightFactor) * smoothstep(0.08, 0.32, h);
          }
        }

        // High-altitude drifting clouds
        if (dir.y > 0.03) {
          vec2 cloudUv = (dir.xz / (dir.y + 0.16)) * 0.85 + vec2(uTime * 0.011, uTime * 0.005);
          float cNoise = fbmClouds(cloudUv);
          float threshold = mix(0.62, 0.34, clamp(uCloudDensity, 0.0, 1.0));
          float cloudMask = smoothstep(threshold, threshold + 0.24, cNoise) * smoothstep(0.03, 0.22, dir.y);
          vec3 cloudLit = mix(uHorizon * 1.15 + vec3(0.18), uSunColor * 0.95 + vec3(0.25), 0.45 + 0.4 * sunDot);
          vec3 cloudShade = mix(uZenith, vec3(0.18, 0.22, 0.28), clamp(uCloudDensity, 0.0, 1.0));
          vec3 cloudCol = mix(cloudLit, cloudShade, clamp(uCloudDensity * 0.72, 0.0, 0.85));
          col = mix(col, cloudCol, cloudMask * mix(0.55, 0.88, uCloudDensity));
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  worldGroup.add(skyDome);
  disposableGeos.push(skyGeo);
  disposableMats.push(skyMat);

  // Sculpted Terrain Mesh (tracks road corridor height safely without clipping + textured ground)
  const terrainHeightAt = buildTrackTerrainHeightSampler(track);
  const terrainTex = createTerrainTextures(track.def.theme);
  terrainTex.map.anisotropy = options.maxAnisotropy;
  disposableTex.push(terrainTex.map, terrainTex.bumpMap);

  const terrainGeo = new THREE.PlaneGeometry(2400, 2400, 88, 88);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const vx = tPos.getX(i);
    const vz = tPos.getZ(i);
    tPos.setY(i, terrainHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: terrainTex.map,
    bumpMap: terrainTex.bumpMap,
    bumpScale: 0.14,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);
  disposableGeos.push(terrainGeo);
  disposableMats.push(terrainMat);

  // Distant Mountain Ridge Ring (for natural horizon silhouette)
  if (track.def.theme === 'alpine' || track.def.theme === 'canyon') {
    const ridgeCount = 36;
    const ridgeGeo = new THREE.ConeGeometry(130, 145, 6);
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: track.def.theme === 'canyon' ? 0x6b351b : 0x475569,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.2,
      flatShading: true,
    });
    const ridgeInst = new THREE.InstancedMesh(ridgeGeo, ridgeMat, ridgeCount);
    const rDummy = new THREE.Object3D();
    const rCenterX = (track.minX + track.maxX) * 0.5;
    const rCenterZ = (track.minZ + track.maxZ) * 0.5;
    for (let i = 0; i < ridgeCount; i++) {
      const a = (i / ridgeCount) * Math.PI * 2;
      const dist = 760 + (i % 3) * 55;
      rDummy.position.set(rCenterX + Math.cos(a) * dist, 52 + (i % 4) * 14, rCenterZ + Math.sin(a) * dist);
      rDummy.rotation.set(0, a + i * 0.4, 0);
      rDummy.scale.set(1.1 + (i % 3) * 0.35, 0.85 + (i % 4) * 0.28, 0.9 + (i % 2) * 0.3);
      rDummy.updateMatrix();
      ridgeInst.setMatrixAt(i, rDummy.matrix);
    }
    ridgeInst.computeBoundingSphere();
    worldGroup.add(ridgeInst);
    disposableGeos.push(ridgeGeo);
    disposableMats.push(ridgeMat);
  }

  // Harbor Animated Water Bay for Neo-Harbor (strictly east of x=72 shoreline)
  let waterShaderRef: { uniforms: { uTime: { value: number } } } | null = null;
  if (track.def.theme === 'harbor') {
    const waterGeo = new THREE.PlaneGeometry(1800, 2400);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b4666,
      roughness: 0.16,
      metalness: 0.54,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.85,
    });
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      waterShaderRef = shader as unknown as { uniforms: { uTime: { value: number } } };
      shader.vertexShader = 'varying vec3 vWaterWorldPos;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
      shader.fragmentShader = 'uniform float uTime;\nvarying vec3 vWaterWorldPos;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float wave = sin(vWaterWorldPos.x * 0.28 + uTime * 1.9) * cos(vWaterWorldPos.z * 0.24 - uTime * 1.4);
        roughnessFactor = clamp(roughnessFactor + wave * 0.08, 0.06, 0.38);`
      );
    };
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(972, -0.95, 0);
    worldGroup.add(waterMesh);
    disposableGeos.push(waterGeo);
    disposableMats.push(waterMat);
  }

  // Track PBR Asphalt Ribbon (Map + RoughnessMap + BumpMap)
  const { map: roadMap, roughnessMap: roadRough, bumpMap: roadBump } = createAsphaltTextures(track.def.theme);
  roadMap.anisotropy = options.maxAnisotropy;
  disposableTex.push(roadMap, roadRough, roadBump);

  const roadMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: roadMap,
    roughnessMap: roadRough,
    bumpMap: roadBump,
    bumpScale: 0.032,
    roughness: 0.84,
    metalness: 0.04,
    clearcoat: 0.06,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.38,
  });
  const roadGeo = buildClosedRibbonGeometry(track, track.halfWidth, track.halfWidth, 0.04, 14);
  const roadMesh = new THREE.Mesh(roadGeo, roadMaterial);
  roadMesh.receiveShadow = true;
  worldGroup.add(roadMesh);
  disposableGeos.push(roadGeo);
  disposableMats.push(roadMaterial);

  // Solid Concrete Viaduct Roadbed Skirt beneath edges so elevated curves and causeways look grounded
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0x2c3647,
    roughness: 0.86,
    metalness: 0.14,
  });
  const skirtGeoL = buildRoadbedSkirtGeometry(track, -track.halfWidth - 1.1, 0.06, -2.4, true);
  const skirtGeoR = buildRoadbedSkirtGeometry(track, track.halfWidth + 1.1, 0.06, -2.4, false);
  worldGroup.add(new THREE.Mesh(skirtGeoL, skirtMat), new THREE.Mesh(skirtGeoR, skirtMat));
  disposableGeos.push(skirtGeoL, skirtGeoR);
  disposableMats.push(skirtMat);

  // Alternating Motorsport Racing Rumble Curbs (Left & Right shoulders)
  const curbTex = createCurbTexture(track.def.theme);
  curbTex.anisotropy = options.maxAnisotropy;
  disposableTex.push(curbTex);

  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: curbTex,
    roughness: 0.72,
    metalness: 0.06,
  });
  const curbGeoL = buildClosedRibbonGeometry(track, track.halfWidth + 1.1, -track.halfWidth + 0.25, 0.075, 10);
  const curbGeoR = buildClosedRibbonGeometry(track, -track.halfWidth + 0.25, track.halfWidth + 1.1, 0.075, 10);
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
    emissiveIntensity: 1.75,
    transparent: true,
    roughness: 0.28,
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

  // Corrugated W-Beam Steel Guardrail Ribbon + Instanced Guardrail Posts
  const railTex = createGuardrailTexture();
  railTex.anisotropy = options.maxAnisotropy;
  disposableTex.push(railTex);

  const railMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: railTex,
    roughness: 0.36,
    metalness: 0.72,
  });
  const railGeoL = buildBarrierWallGeometry(track, -track.halfWidth - 1.02, 0.32, 0.56);
  const railGeoR = buildBarrierWallGeometry(track, track.halfWidth + 1.02, 0.32, 0.56);
  worldGroup.add(new THREE.Mesh(railGeoL, railMat), new THREE.Mesh(railGeoR, railMat));
  disposableGeos.push(railGeoL, railGeoR);
  disposableMats.push(railMat);

  const postCount = 160;
  const railPostGeo = new THREE.BoxGeometry(0.16, 0.92, 0.16);
  const railPostMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.45 });
  const railPostInst = new THREE.InstancedMesh(railPostGeo, railPostMat, postCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < postCount; i++) {
    const sIdx = Math.floor(((i >> 1) / (postCount >> 1)) * track.samples.length);
    const s = track.samples[sIdx % track.samples.length];
    const side = i % 2 === 0 ? -1 : 1;
    const dist = track.halfWidth + 1.12;
    dummy.position.set(s.x + s.rx * side * dist, s.y + 0.42, s.z + s.rz * side * dist);
    dummy.rotation.set(0, Math.atan2(-s.tx, -s.tz), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    railPostInst.setMatrixAt(i, dummy.matrix);
  }
  railPostInst.computeBoundingSphere();
  worldGroup.add(railPostInst);
  disposableGeos.push(railPostGeo);
  disposableMats.push(railPostMat);

  // Start / Finish Overhead Gantry Arch + 3 Sector Highway Distance Gantries
  const startSample = track.samples[0];
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startSample.x, startSample.y, startSample.z);
  gantryGroup.rotation.y = Math.atan2(-startSample.tx, -startSample.tz);

  const pillarGeo = new THREE.BoxGeometry(1.1, 9.5, 1.1);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.32 });
  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-track.halfWidth - 0.9, 4.75, 0);
  leftPillar.castShadow = true;
  const rightPillar = leftPillar.clone();
  rightPillar.position.x = track.halfWidth + 0.9;

  const bannerTex = createCheckeredBannerTexture();
  bannerTex.anisotropy = options.maxAnisotropy;
  disposableTex.push(bannerTex);
  const bannerGeo = new THREE.BoxGeometry(track.def.roadWidth + 2.6, 2.3, 0.9);
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    map: bannerTex,
    roughness: 0.68,
    metalness: 0.04,
    envMapIntensity: 0.35,
  });
  const bannerMesh = new THREE.Mesh(bannerGeo, bannerMat);
  bannerMesh.position.set(0, 8.6, 0);
  bannerMesh.castShadow = true;

  const startStripGeo = new THREE.PlaneGeometry(track.def.roadWidth - 0.5, 2.2);
  startStripGeo.rotateX(-Math.PI / 2);
  const startStripMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    map: bannerTex,
    roughness: 0.68,
    envMapIntensity: 0.3,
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

  // Additional Sector Highway Overhead Signs along the circuit
  const sectorSigns = [
    { frac: 0.25, title: 'SECTOR 1 · APEX RUN', sub: 'STAY ON RACING LINE · BOOST AHEAD', accent: '#22d3ee' },
    { frac: 0.54, title: 'SECTOR 2 · HIGH SPEED', sub: 'DRAFT RIVALS FOR SLIPSTREAM', accent: '#f59e0b' },
    { frac: 0.80, title: 'FINAL SECTOR', sub: 'CHECKERED STRAIGHT · FULL THROTTLE', accent: '#e879f9' },
  ];
  const sPillarGeo = new THREE.CylinderGeometry(0.28, 0.34, 8.8, 8);
  const sSignGeo = new THREE.BoxGeometry(track.def.roadWidth + 1.2, 1.85, 0.42);
  disposableGeos.push(sPillarGeo, sSignGeo);
  for (const sc of sectorSigns) {
    const s = track.samples[Math.floor(sc.frac * track.samples.length) % track.samples.length];
    const sg = new THREE.Group();
    sg.position.set(s.x, s.y, s.z);
    sg.rotation.y = Math.atan2(-s.tx, -s.tz);

    const pL = new THREE.Mesh(sPillarGeo, pillarMat);
    pL.position.set(-track.halfWidth - 1.1, 4.4, 0);
    const pR = new THREE.Mesh(sPillarGeo, pillarMat);
    pR.position.set(track.halfWidth + 1.1, 4.4, 0);

    const sTex = createGantrySignTexture(sc.title, sc.sub, sc.accent);
    sTex.anisotropy = options.maxAnisotropy;
    disposableTex.push(sTex);
    const sMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: sTex,
      roughness: 0.65,
      envMapIntensity: 0.35,
    });
    disposableMats.push(sMat);
    const sMesh = new THREE.Mesh(sSignGeo, sMat);
    sMesh.position.set(0, 8.0, 0);
    sg.add(pL, pR, sMesh);
    worldGroup.add(sg);
  }

  // Trackside Highway Streetlamps (InstancedMesh poles + cantilever arms + emissive lamp heads)
  const lampCount = 48;
  const poleGeo = new THREE.CylinderGeometry(0.13, 0.18, 7.6, 8);
  const armGeo = new THREE.BoxGeometry(1.55, 0.14, 0.16);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 });
  const headGeo = new THREE.BoxGeometry(1.25, 0.22, 0.46);
  const lampHeadMaterial = new THREE.MeshStandardMaterial({
    color: 0xffedd5,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const armInst = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
  const headInst = new THREE.InstancedMesh(headGeo, lampHeadMaterial, lampCount);

  for (let i = 0; i < lampCount; i++) {
    const sIdx = Math.floor((i / lampCount) * track.samples.length);
    const s = track.samples[sIdx];
    const side = i % 2 === 0 ? 1 : -1;
    const dist = track.halfWidth + 2.15;
    const px = s.x + s.rx * side * dist;
    const pz = s.z + s.rz * side * dist;
    const yaw = Math.atan2(-s.tx, -s.tz);

    dummy.position.set(px, s.y + 3.8, pz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px - s.rx * side * 0.68, s.y + 7.56, pz - s.rz * side * 0.68);
    dummy.rotation.set(0, yaw, side * -0.06);
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px - s.rx * side * 1.15, s.y + 7.46, pz - s.rz * side * 1.15);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    headInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  headInst.computeBoundingSphere();
  worldGroup.add(poleInst, armInst, headInst);
  disposableGeos.push(poleGeo, armGeo, headGeo);
  disposableMats.push(poleMat, lampHeadMaterial);

  // Highway Cat-Eye Road Reflector Studs along outer lane edges
  const reflectorCount = 128;
  const reflectorGeo = new THREE.BoxGeometry(0.18, 0.055, 0.28);
  const reflectorMaterial = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });
  const reflectorInst = new THREE.InstancedMesh(reflectorGeo, reflectorMaterial, reflectorCount);
  for (let i = 0; i < reflectorCount; i++) {
    const sIdx = Math.floor(((i >> 1) / (reflectorCount >> 1)) * track.samples.length);
    const s = track.samples[sIdx % track.samples.length];
    const side = i % 2 === 0 ? -1 : 1;
    const edgeOffset = track.halfWidth - 0.55;
    dummy.position.set(s.x + s.rx * side * edgeOffset, s.y + 0.065, s.z + s.rz * side * edgeOffset);
    dummy.rotation.set(0, Math.atan2(-s.tx, -s.tz), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    reflectorInst.setMatrixAt(i, dummy.matrix);
  }
  reflectorInst.computeBoundingSphere();
  worldGroup.add(reflectorInst);
  disposableGeos.push(reflectorGeo);
  disposableMats.push(reflectorMaterial);

  // Track-specific Multi-Part Instanced Environment Landmarks (grounded via terrainHeightAt)
  const isCity = track.def.theme === 'harbor' || track.def.theme === 'neon';
  const propCount = 104;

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

  // Pre-compute deterministic valid prop placements clear of track corridor
  const placements: Array<{ px: number; py: number; pz: number; sx: number; sy: number; sz: number; rot: number }> = [];
  for (let attempt = 0; attempt < 520 && placements.length < propCount; attempt++) {
    const s = track.samples[Math.floor(rand() * track.samples.length)];
    const side = rand() > 0.5 ? 1 : -1;
    const offset = track.halfWidth + 24 + rand() * 155;
    const px = s.x + s.rx * side * offset;
    const pz = s.z + s.rz * side * offset;

    let clearOfTrack = true;
    for (let k = 0; k < track.samples.length; k += 8) {
      const check = track.samples[k];
      if (Math.hypot(px - check.x, pz - check.z) < track.halfWidth + 18) {
        clearOfTrack = false;
        break;
      }
    }
    if (!clearOfTrack) continue;

    // On Neo-Harbor, keep skyscrapers solidly on the western shoreline land (px <= 54)
    if (track.def.theme === 'harbor' && px > 54) continue;

    const py = terrainHeightAt(px, pz);
    placements.push({
      px,
      py,
      pz,
      sx: 0.72 + rand() * 0.85,
      sy: 0.62 + rand() * 1.32,
      sz: 0.72 + rand() * 0.85,
      rot: rand() * Math.PI * 2,
    });
  }

  const colorTmp = new THREE.Color();
  if (isCity) {
    // Multi-part Skyscrapers: Glass Curtain Wall Base + Architectural Penthouse Cap
    const towerTex = createTowerFacadeTexture(track.def.theme);
    towerTex.anisotropy = options.maxAnisotropy;
    towerTex.repeat.set(1, 3);
    disposableTex.push(towerTex);

    const towerGeo = new THREE.BoxGeometry(13, 44, 13);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: towerTex,
      roughness: 0.36,
      metalness: 0.48,
      envMapIntensity: 0.55,
    });
    const crownGeo = new THREE.BoxGeometry(11.6, 1.8, 11.6);
    const crownMat =
      track.def.theme === 'neon'
        ? new THREE.MeshStandardMaterial({
            color: 0xc026d3,
            emissive: 0xa21caf,
            emissiveIntensity: 0.85,
            roughness: 0.3,
          })
        : new THREE.MeshStandardMaterial({
            color: 0x1e293b,
            roughness: 0.58,
            metalness: 0.42,
          });

    const towerInst = new THREE.InstancedMesh(towerGeo, towerMat, placements.length);
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, placements.length);

    placements.forEach((p, idx) => {
      const h = 44 * p.sy;
      dummy.position.set(p.px, p.py + h * 0.5 - 0.5, p.pz);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      towerInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.px, p.py + h - 0.2, p.pz);
      dummy.scale.set(p.sx, 1, p.sz);
      dummy.updateMatrix();
      crownInst.setMatrixAt(idx, dummy.matrix);

      if (track.def.theme === 'neon') {
        colorTmp.setHSL(0.72 + (idx % 4) * 0.04, 0.24, 0.72 + (idx % 3) * 0.06);
      } else {
        colorTmp.setHSL(0.58 + (idx % 3) * 0.02, 0.10, 0.78 + (idx % 3) * 0.06);
      }
      towerInst.setColorAt(idx, colorTmp);
    });
    towerInst.computeBoundingSphere();
    crownInst.computeBoundingSphere();
    worldGroup.add(towerInst, crownInst);
    disposableGeos.push(towerGeo, crownGeo);
    disposableMats.push(towerMat, crownMat);
  } else if (track.def.theme === 'canyon') {
    // Multi-part Stratified Sandstone Mesas: Lower Talus + Flat Mesa Cap Plateau
    const rockTex = createRockStrataTexture();
    rockTex.anisotropy = options.maxAnisotropy;
    disposableTex.push(rockTex);

    const baseGeo = new THREE.CylinderGeometry(9.5, 16.5, 28, 9);
    const capGeo = new THREE.CylinderGeometry(8.2, 9.8, 7, 8);
    const mesaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rockTex,
      roughness: 0.90,
      metalness: 0.04,
      flatShading: true,
    });
    const baseInst = new THREE.InstancedMesh(baseGeo, mesaMat, placements.length);
    const capInst = new THREE.InstancedMesh(capGeo, mesaMat, placements.length);

    placements.forEach((p, idx) => {
      const baseH = 28 * p.sy;
      dummy.position.set(p.px, p.py + baseH * 0.5 - 1.0, p.pz);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      baseInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.px, p.py + baseH + 2.2 * p.sy - 1.0, p.pz);
      dummy.rotation.set(0, p.rot + 0.4, 0);
      dummy.scale.set(p.sx * 0.96, p.sy * 0.9, p.sz * 0.96);
      dummy.updateMatrix();
      capInst.setMatrixAt(idx, dummy.matrix);

      colorTmp.setHSL(0.055 + (idx % 4) * 0.008, 0.36, 0.62 + (idx % 4) * 0.05);
      baseInst.setColorAt(idx, colorTmp);
      capInst.setColorAt(idx, colorTmp);
    });
    baseInst.computeBoundingSphere();
    capInst.computeBoundingSphere();
    worldGroup.add(baseInst, capInst);
    disposableGeos.push(baseGeo, capGeo);
    disposableMats.push(mesaMat);
  } else {
    // Alpine Multi-Tier Composite Pines (Timber Trunk + Deep Spruce Evergreen Cones)
    const trunkGeo = new THREE.CylinderGeometry(0.65, 1.0, 6.0, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.92, metalness: 0.02 });
    const lowerConeGeo = new THREE.ConeGeometry(4.6, 12.8, 9);
    const upperConeGeo = new THREE.ConeGeometry(3.2, 10.6, 9);
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.02,
      envMapIntensity: 0.25,
    });

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, placements.length);
    const lowerInst = new THREE.InstancedMesh(lowerConeGeo, foliageMat, placements.length);
    const upperInst = new THREE.InstancedMesh(upperConeGeo, foliageMat, placements.length);

    placements.forEach((p, idx) => {
      const s = p.sy;
      dummy.position.set(p.px, p.py + 2.8 * s - 0.4, p.pz);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(p.sx, s, p.sz);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.px, p.py + 9.8 * s - 0.4, p.pz);
      dummy.updateMatrix();
      lowerInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.px, p.py + 15.8 * s - 0.4, p.pz);
      dummy.updateMatrix();
      upperInst.setMatrixAt(idx, dummy.matrix);

      colorTmp.setHSL(0.36 + (idx % 3) * 0.015, 0.38, 0.12 + (idx % 3) * 0.025);
      lowerInst.setColorAt(idx, colorTmp);
      colorTmp.lerp(new THREE.Color(0xdbe4ee), idx % 3 === 0 ? 0.20 : 0.06);
      upperInst.setColorAt(idx, colorTmp);
    });
    trunkInst.computeBoundingSphere();
    lowerInst.computeBoundingSphere();
    upperInst.computeBoundingSphere();
    worldGroup.add(trunkInst, lowerInst, upperInst);
    disposableGeos.push(trunkGeo, lowerConeGeo, upperConeGeo);
    disposableMats.push(trunkMat, foliageMat);
  }

  // Pooled 3D Rain Particle Streaks (LineSegments, zero GC)
  const rainCount = 650;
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
    color: 0xcbd5e1,
    transparent: true,
    opacity: 0.36,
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
  const sunDirTmp = new THREE.Vector3();

  function updateEnvironment(params: {
    timePreset: TimePreset;
    weatherPreset: WeatherPreset;
    elapsedSec: number;
    cameraPos: THREE.Vector3;
    dt: number;
  }): { activeWeather: ActiveWeather; dayPhaseLabel: string; nightFactor: number } {
    let phase = 0.5;
    if (params.timePreset === 'midnight') phase = 0.02;
    else if (params.timePreset === 'dawn') phase = 0.30;
    else if (params.timePreset === 'noon') phase = 0.5;
    else if (params.timePreset === 'sunset') phase = 0.70;
    else {
      phase = (0.70 + params.elapsedSec / 90) % 1;
    }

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

    if (daylight < 0.16) {
      skyColorTmp.setHex(0x060b16);
      zenithTmp.setHex(0x02040a);
      sunColorTmp.setHex(0x94a3b8);
      groundColorTmp.setHex(0x050811);
    } else if (daylight < 0.52) {
      skyColorTmp.setHex(0xd98648).lerp(new THREE.Color(0xf2a65a), 0.32);
      zenithTmp.setHex(0x1d345c);
      sunColorTmp.setHex(0xffe1a8);
      groundColorTmp.setHex(0x282d3b);
    } else {
      skyColorTmp.setHex(0x7dd3fc).lerp(new THREE.Color(0xbae6fd), 0.30);
      zenithTmp.setHex(0x0284c7);
      sunColorTmp.setHex(0xfff4e0);
      groundColorTmp.setHex(0x334155);
    }

    let fogDensity = 0.0017;
    let sunIntensity = 0.24 + daylight * 1.72;
    let wetSheen = 0.06;
    let roadRoughness = 0.84;
    let cloudDensity = 0.22;

    if (activeWeather === 'overcast') {
      skyColorTmp.lerp(new THREE.Color(0x64748b), 0.60);
      zenithTmp.lerp(new THREE.Color(0x334155), 0.64);
      fogDensity = 0.0030;
      sunIntensity *= 0.66;
      cloudDensity = 0.65;
    } else if (activeWeather === 'rain') {
      skyColorTmp.lerp(new THREE.Color(0x334155), 0.70);
      zenithTmp.lerp(new THREE.Color(0x0f172a), 0.74);
      fogDensity = 0.0042;
      sunIntensity *= 0.54;
      wetSheen = 0.86;
      roadRoughness = 0.24;
      cloudDensity = 0.80;
    } else if (activeWeather === 'storm') {
      skyColorTmp.lerp(new THREE.Color(0x111827), 0.84);
      zenithTmp.lerp(new THREE.Color(0x05070d), 0.88);
      fogDensity = 0.0062;
      sunIntensity *= 0.40;
      wetSheen = 0.96;
      roadRoughness = 0.16;
      cloudDensity = 0.92;
    }

    sunDirTmp.set(sunX * 150, Math.max(16, sunY * 160), 75).normalize();

    skyDome.position.set(params.cameraPos.x, 0, params.cameraPos.z);
    skyMat.uniforms.uHorizon.value.copy(skyColorTmp);
    skyMat.uniforms.uZenith.value.copy(zenithTmp);
    skyMat.uniforms.uSunColor.value.copy(sunColorTmp);
    skyMat.uniforms.uSunDir.value.copy(sunDirTmp);
    skyMat.uniforms.uCloudDensity.value = cloudDensity;
    skyMat.uniforms.uNightFactor.value = nightFactor;
    skyMat.uniforms.uTime.value = params.elapsedSec;

    if (waterShaderRef) {
      waterShaderRef.uniforms.uTime.value = params.elapsedSec;
    }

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
    hemiLight.intensity = 0.28 + daylight * 0.58;

    roadMaterial.roughness = roadRoughness;
    roadMaterial.clearcoat = wetSheen;

    const lampsLit = nightFactor > 0.3 || activeWeather === 'storm';
    lampHeadMaterial.emissiveIntensity = lampsLit ? 2.6 : 0.22;
    reflectorMaterial.emissiveIntensity = lampsLit ? 2.4 : 0.45;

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
