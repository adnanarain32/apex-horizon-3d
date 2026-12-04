import * as THREE from 'three';
import { CAR_SPECS, LIGHT_TINTS } from '../shared/catalog.ts';
import type { CarCustomization, CarId, LiveryStyle, PaintFinish, RimStyle, SpoilerStyle } from '../shared/types.ts';
import type { TrafficKind } from './traffic.ts';

export interface CarVisualRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  bodyMeshes: THREE.Mesh[];
  bodyMaterial: THREE.MeshPhysicalMaterial;
  glassMaterial: THREE.MeshPhysicalMaterial;
  rimMaterial: THREE.MeshStandardMaterial;
  caliperMaterial: THREE.MeshStandardMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  taillightMaterial: THREE.MeshStandardMaterial;
  underglowMaterial: THREE.MeshBasicMaterial;
  frontWheels: THREE.Group[]; // steer pivot -> spin group
  wheelSpinGroups: THREE.Group[];
  spoilerGroups: Record<SpoilerStyle, THREE.Group>;
  rimMeshesByStyle: Record<RimStyle, THREE.Object3D[]>;
  flameCones: THREE.Mesh[];
  headlightSpot: THREE.SpotLight | null;
  liveryTexture: THREE.CanvasTexture;
}

interface LoftStation {
  z: number;
  halfW: number;
  yBottom: number;
  yMid: number;
  yShoulder: number;
  yCenter: number;
}

/**
 * Builds a smooth sculpted multi-station lofted BufferGeometry with outward normals
 * and clean top-down planar UVs (u across X width, v along Z length).
 */
function buildLoftedHullGeometry(stations: LoftStation[], uvWidthSpan = 2.0, uvLengthSpan = 4.45): THREE.BufferGeometry {
  const ringPts = 8; // 0:top-center, 1:R-shoulder, 2:R-mid, 3:R-bottom, 4:bottom-center, 5:L-bottom, 6:L-mid, 7:L-shoulder
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const w = st.halfW;
    const wShoulder = w * 0.78;
    const wBot = w * 0.90;

    const ring: Array<[number, number]> = [
      [0, st.yCenter],
      [wShoulder, st.yShoulder],
      [w, st.yMid],
      [wBot, st.yBottom],
      [0, st.yBottom],
      [-wBot, st.yBottom],
      [-w, st.yMid],
      [-wShoulder, st.yShoulder],
    ];

    for (let r = 0; r < ringPts; r++) {
      const [px, py] = ring[r];
      positions.push(px, py, st.z);
      const u = THREE.MathUtils.clamp(px / uvWidthSpan + 0.5, 0.01, 0.99);
      const v = THREE.MathUtils.clamp(st.z / uvLengthSpan + 0.5, 0.01, 0.99);
      uvs.push(u, v);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const base0 = s * ringPts;
    const base1 = (s + 1) * ringPts;
    for (let r = 0; r < ringPts; r++) {
      const rNext = (r + 1) % ringPts;
      const a = base0 + r;
      const b = base0 + rNext;
      const d = base1 + r;
      const c = base1 + rNext;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // Front cap (station 0, outward -Z) & Rear cap (last station, outward +Z)
  const frontCenterIdx = positions.length / 3;
  const f0 = stations[0];
  positions.push(0, (f0.yBottom + f0.yCenter) * 0.5, f0.z);
  uvs.push(0.5, 0.02);
  for (let r = 0; r < ringPts; r++) {
    const rNext = (r + 1) % ringPts;
    indices.push(frontCenterIdx, r, rNext);
  }

  const lastBase = (stations.length - 1) * ringPts;
  const rearCenterIdx = positions.length / 3;
  const fN = stations[stations.length - 1];
  positions.push(0, (fN.yBottom + fN.yCenter) * 0.5, fN.z);
  uvs.push(0.5, 0.98);
  for (let r = 0; r < ringPts; r++) {
    const rNext = (r + 1) % ringPts;
    indices.push(rearCenterIdx, lastBase + rNext, lastBase + r);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function getCarStations(archetype: 'coupe' | 'roadster' | 'muscle' | 'hyper'): {
  hull: LoftStation[];
  cabin: LoftStation[];
  roofZStart: number;
  roofZEnd: number;
  roofY: number;
  roofW: number;
} {
  if (archetype === 'hyper') {
    return {
      hull: [
        { z: -2.22, halfW: 0.76, yBottom: 0.21, yMid: 0.34, yShoulder: 0.42, yCenter: 0.44 },
        { z: -1.85, halfW: 0.91, yBottom: 0.20, yMid: 0.46, yShoulder: 0.58, yCenter: 0.56 },
        { z: -1.35, halfW: 0.97, yBottom: 0.20, yMid: 0.54, yShoulder: 0.68, yCenter: 0.65 },
        { z: -0.82, halfW: 0.94, yBottom: 0.20, yMid: 0.56, yShoulder: 0.70, yCenter: 0.72 },
        { z: 0.45, halfW: 0.95, yBottom: 0.20, yMid: 0.58, yShoulder: 0.74, yCenter: 0.76 },
        { z: 1.32, halfW: 0.99, yBottom: 0.21, yMid: 0.62, yShoulder: 0.80, yCenter: 0.80 },
        { z: 1.98, halfW: 0.92, yBottom: 0.23, yMid: 0.58, yShoulder: 0.75, yCenter: 0.77 },
        { z: 2.18, halfW: 0.84, yBottom: 0.26, yMid: 0.54, yShoulder: 0.70, yCenter: 0.72 },
      ],
      cabin: [
        { z: -0.96, halfW: 0.72, yBottom: 0.64, yMid: 0.68, yShoulder: 0.70, yCenter: 0.71 },
        { z: -0.44, halfW: 0.61, yBottom: 0.68, yMid: 0.92, yShoulder: 1.05, yCenter: 1.07 },
        { z: 0.22, halfW: 0.59, yBottom: 0.70, yMid: 0.94, yShoulder: 1.06, yCenter: 1.08 },
        { z: 1.02, halfW: 0.68, yBottom: 0.72, yMid: 0.77, yShoulder: 0.80, yCenter: 0.81 },
      ],
      roofZStart: -0.42,
      roofZEnd: 0.30,
      roofY: 1.085,
      roofW: 0.96,
    };
  }

  if (archetype === 'muscle') {
    return {
      hull: [
        { z: -2.20, halfW: 0.82, yBottom: 0.23, yMid: 0.48, yShoulder: 0.64, yCenter: 0.66 },
        { z: -1.78, halfW: 0.93, yBottom: 0.22, yMid: 0.54, yShoulder: 0.72, yCenter: 0.76 },
        { z: -1.32, halfW: 0.96, yBottom: 0.22, yMid: 0.58, yShoulder: 0.76, yCenter: 0.80 },
        { z: -0.82, halfW: 0.94, yBottom: 0.22, yMid: 0.60, yShoulder: 0.78, yCenter: 0.81 },
        { z: 0.60, halfW: 0.95, yBottom: 0.22, yMid: 0.62, yShoulder: 0.81, yCenter: 0.83 },
        { z: 1.35, halfW: 0.98, yBottom: 0.23, yMid: 0.64, yShoulder: 0.84, yCenter: 0.85 },
        { z: 1.98, halfW: 0.92, yBottom: 0.24, yMid: 0.62, yShoulder: 0.80, yCenter: 0.82 },
        { z: 2.18, halfW: 0.88, yBottom: 0.26, yMid: 0.58, yShoulder: 0.76, yCenter: 0.78 },
      ],
      cabin: [
        { z: -0.88, halfW: 0.74, yBottom: 0.72, yMid: 0.76, yShoulder: 0.79, yCenter: 0.80 },
        { z: -0.40, halfW: 0.63, yBottom: 0.75, yMid: 1.04, yShoulder: 1.19, yCenter: 1.21 },
        { z: 0.42, halfW: 0.62, yBottom: 0.76, yMid: 1.05, yShoulder: 1.20, yCenter: 1.22 },
        { z: 1.06, halfW: 0.72, yBottom: 0.78, yMid: 0.83, yShoulder: 0.86, yCenter: 0.87 },
      ],
      roofZStart: -0.38,
      roofZEnd: 0.44,
      roofY: 1.225,
      roofW: 1.02,
    };
  }

  if (archetype === 'roadster') {
    return {
      hull: [
        { z: -2.14, halfW: 0.76, yBottom: 0.21, yMid: 0.38, yShoulder: 0.48, yCenter: 0.50 },
        { z: -1.75, halfW: 0.89, yBottom: 0.20, yMid: 0.48, yShoulder: 0.62, yCenter: 0.64 },
        { z: -1.28, halfW: 0.95, yBottom: 0.20, yMid: 0.54, yShoulder: 0.70, yCenter: 0.71 },
        { z: -0.78, halfW: 0.92, yBottom: 0.20, yMid: 0.56, yShoulder: 0.72, yCenter: 0.74 },
        { z: 0.50, halfW: 0.93, yBottom: 0.20, yMid: 0.58, yShoulder: 0.74, yCenter: 0.76 },
        { z: 1.30, halfW: 0.96, yBottom: 0.21, yMid: 0.60, yShoulder: 0.77, yCenter: 0.78 },
        { z: 1.92, halfW: 0.88, yBottom: 0.23, yMid: 0.56, yShoulder: 0.72, yCenter: 0.74 },
        { z: 2.10, halfW: 0.82, yBottom: 0.25, yMid: 0.52, yShoulder: 0.68, yCenter: 0.70 },
      ],
      cabin: [
        { z: -0.86, halfW: 0.71, yBottom: 0.66, yMid: 0.70, yShoulder: 0.72, yCenter: 0.73 },
        { z: -0.36, halfW: 0.60, yBottom: 0.68, yMid: 0.95, yShoulder: 1.08, yCenter: 1.10 },
        { z: 0.28, halfW: 0.58, yBottom: 0.70, yMid: 0.96, yShoulder: 1.09, yCenter: 1.11 },
        { z: 0.94, halfW: 0.67, yBottom: 0.72, yMid: 0.76, yShoulder: 0.78, yCenter: 0.79 },
      ],
      roofZStart: -0.34,
      roofZEnd: 0.30,
      roofY: 1.115,
      roofW: 0.94,
    };
  }

  // coupe (Apex GT-R)
  return {
    hull: [
      { z: -2.18, halfW: 0.78, yBottom: 0.22, yMid: 0.42, yShoulder: 0.53, yCenter: 0.55 },
      { z: -1.80, halfW: 0.91, yBottom: 0.21, yMid: 0.50, yShoulder: 0.65, yCenter: 0.68 },
      { z: -1.34, halfW: 0.96, yBottom: 0.21, yMid: 0.56, yShoulder: 0.72, yCenter: 0.74 },
      { z: -0.84, halfW: 0.93, yBottom: 0.21, yMid: 0.58, yShoulder: 0.74, yCenter: 0.77 },
      { z: 0.52, halfW: 0.94, yBottom: 0.21, yMid: 0.60, yShoulder: 0.77, yCenter: 0.80 },
      { z: 1.32, halfW: 0.97, yBottom: 0.22, yMid: 0.63, yShoulder: 0.81, yCenter: 0.83 },
      { z: 1.96, halfW: 0.90, yBottom: 0.24, yMid: 0.60, yShoulder: 0.77, yCenter: 0.79 },
      { z: 2.16, halfW: 0.84, yBottom: 0.26, yMid: 0.55, yShoulder: 0.72, yCenter: 0.74 },
    ],
    cabin: [
      { z: -0.94, halfW: 0.73, yBottom: 0.68, yMid: 0.73, yShoulder: 0.75, yCenter: 0.76 },
      { z: -0.40, halfW: 0.62, yBottom: 0.72, yMid: 1.00, yShoulder: 1.15, yCenter: 1.17 },
      { z: 0.30, halfW: 0.60, yBottom: 0.74, yMid: 1.01, yShoulder: 1.16, yCenter: 1.18 },
      { z: 1.06, halfW: 0.70, yBottom: 0.76, yMid: 0.80, yShoulder: 0.83, yCenter: 0.84 },
    ],
    roofZStart: -0.38,
    roofZEnd: 0.34,
    roofY: 1.185,
    roofW: 0.98,
  };
}

function createLiveryTexture(
  paintHex: string,
  livery: LiveryStyle,
  liveryHex: string,
  finish: PaintFinish
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = paintHex;
  ctx.fillRect(0, 0, 512, 512);

  if (finish === 'carbon') {
    ctx.fillStyle = 'rgba(10, 14, 20, 0.44)';
    for (let y = 0; y < 512; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 4); x < 512; x += 8) {
        ctx.fillRect(x, y, 4, 4);
      }
    }
  }

  ctx.fillStyle = liveryHex;
  if (livery === 'rally-stripes') {
    ctx.fillRect(204, 0, 40, 512);
    ctx.fillRect(268, 0, 40, 512);
  } else if (livery === 'side-aero') {
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.lineTo(512, 160);
    ctx.lineTo(512, 232);
    ctx.lineTo(0, 412);
    ctx.closePath();
    ctx.fill();
  } else if (livery === 'number-plate') {
    ctx.fillRect(190, 0, 132, 512);
    ctx.fillStyle = '#0b0f17';
    ctx.beginPath();
    ctx.arc(256, 256, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 74px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('07', 256, 260);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.62, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

function buildWheelUnit(
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  rotorMat: THREE.Material,
  caliperMat: THREE.Material,
  isFront: boolean
): {
  steerGroup: THREE.Group;
  spinGroup: THREE.Group;
  rimMeshesByStyle: Record<RimStyle, THREE.Object3D[]>;
} {
  const steerGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  steerGroup.add(spinGroup);

  const tireGeo = new THREE.CylinderGeometry(0.355, 0.355, 0.27, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  spinGroup.add(tireMesh);

  const sidewallGeo = new THREE.TorusGeometry(0.285, 0.064, 8, 22);
  sidewallGeo.rotateY(Math.PI / 2);
  const sidewallOuter = new THREE.Mesh(sidewallGeo, tireMat);
  sidewallOuter.position.x = 0.095;
  spinGroup.add(sidewallOuter);

  const rotorGeo = new THREE.CylinderGeometry(0.20, 0.20, 0.036, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMesh = new THREE.Mesh(rotorGeo, rotorMat);
  rotorMesh.position.x = -0.02;
  spinGroup.add(rotorMesh);

  const caliperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.11), caliperMat);
  caliperMesh.position.set(0.03, 0.06, isFront ? 0.13 : -0.13);
  steerGroup.add(caliperMesh);

  const rimMeshesByStyle: Record<RimStyle, THREE.Object3D[]> = {
    'multi-spoke': [],
    'deep-dish': [],
    'aero-disc': [],
  };

  // Style 1: Multi-spoke twin-Y alloy rim
  const multiGroup = new THREE.Group();
  const rimBarrel1 = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.02, 8, 22), rimMat);
  rimBarrel1.rotation.y = Math.PI / 2;
  rimBarrel1.position.x = 0.115;
  multiGroup.add(rimBarrel1);
  const centerHub1 = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 14), rimMat);
  centerHub1.rotation.z = Math.PI / 2;
  centerHub1.position.x = 0.09;
  multiGroup.add(centerHub1);
  for (let s = 0; s < 5; s++) {
    const angle = (s * Math.PI * 2) / 5;
    for (const spread of [-0.14, 0.14]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.024), rimMat);
      const a = angle + spread;
      spoke.position.set(0.11, Math.cos(a) * 0.12, Math.sin(a) * 0.12);
      spoke.rotation.x = a;
      multiGroup.add(spoke);
    }
  }
  spinGroup.add(multiGroup);
  rimMeshesByStyle['multi-spoke'].push(multiGroup);

  // Style 2: Deep dish stepped lip + concave 6-spoke star
  const dishGroup = new THREE.Group();
  const dishRing = new THREE.Mesh(new THREE.TorusGeometry(0.238, 0.03, 10, 22), rimMat);
  dishRing.rotation.y = Math.PI / 2;
  dishRing.position.x = 0.12;
  dishGroup.add(dishRing);
  const dishCore = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 14), rimMat);
  dishCore.rotation.z = Math.PI / 2;
  dishCore.position.x = 0.04;
  dishGroup.add(dishCore);
  for (let s = 0; s < 6; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.41, 0.038), rimMat);
    spoke.position.x = 0.06;
    spoke.rotation.x = (s * Math.PI) / 6;
    dishGroup.add(spoke);
  }
  spinGroup.add(dishGroup);
  rimMeshesByStyle['deep-dish'].push(dishGroup);

  // Style 3: Aero turbofan disc
  const aeroGroup = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.14, 22), rimMat);
  disc.rotation.z = Math.PI / 2;
  disc.position.x = 0.085;
  aeroGroup.add(disc);
  const aeroRing = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.018, 8, 22), rimMat);
  aeroRing.rotation.y = Math.PI / 2;
  aeroRing.position.x = 0.155;
  aeroGroup.add(aeroRing);
  spinGroup.add(aeroGroup);
  rimMeshesByStyle['aero-disc'].push(aeroGroup);

  return { steerGroup, spinGroup, rimMeshesByStyle };
}

export function buildCompositeCar(
  carId: CarId,
  customization: CarCustomization,
  options: { isSoftwareGl: boolean; enableSpotLight?: boolean; maxAnisotropy?: number }
): CarVisualRig {
  const spec = CAR_SPECS[carId];
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  const liveryTexture = createLiveryTexture(
    customization.paintColor,
    customization.livery,
    customization.liveryColor,
    customization.finish
  );
  if (options.maxAnisotropy) {
    liveryTexture.anisotropy = options.maxAnisotropy;
  }

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: liveryTexture,
    metalness: customization.finish === 'matte' ? 0.25 : 0.80,
    roughness: customization.finish === 'matte' ? 0.62 : 0.19,
    clearcoat: customization.finish === 'matte' ? 0.1 : 1.0,
    clearcoatRoughness: 0.06,
  });

  // Solid primary paint material for small accent parts (mirrors, wing endplates) so racing stripes never smear onto them
  const accentPaintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customization.paintColor),
    metalness: customization.finish === 'matte' ? 0.25 : 0.80,
    roughness: customization.finish === 'matte' ? 0.62 : 0.19,
    clearcoat: customization.finish === 'matte' ? 0.1 : 1.0,
    clearcoatRoughness: 0.06,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x151a22,
    roughness: 0.48,
    metalness: 0.42,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0x080b10,
    roughness: 0.85,
    metalness: 0.18,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0a1320,
    metalness: 0.20,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.88,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x12151a,
    roughness: 0.88,
    metalness: 0.06,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    metalness: 0.90,
    roughness: 0.20,
  });

  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.88,
    roughness: 0.34,
  });

  const caliperMaterial = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x991b1b,
    emissiveIntensity: 0.0,
    roughness: 0.32,
    metalness: 0.38,
  });

  const lightTintHex =
    LIGHT_TINTS.find((l) => l.id === customization.lightTint)?.hex ?? '#f8fafc';

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(lightTintHex),
    emissive: new THREE.Color(lightTintHex),
    emissiveIntensity: 2.2,
    roughness: 0.12,
  });

  const taillightMaterial = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    emissive: 0xff1e1e,
    emissiveIntensity: 2.5,
    roughness: 0.16,
  });

  const underglowMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(lightTintHex),
    transparent: true,
    opacity: 0.0,
  });

  const layout = getCarStations(spec.archetype);

  // 1. Sculpted Tapered Lofted Body Shell
  const lowerBodyGeo = buildLoftedHullGeometry(layout.hull, 2.0, 4.45);
  const lowerBodyMesh = new THREE.Mesh(lowerBodyGeo, bodyMaterial);
  lowerBodyMesh.castShadow = true;
  lowerBodyMesh.receiveShadow = true;
  chassisGroup.add(lowerBodyMesh);

  // 2. Sculpted Sloped Cabin Greenhouse + Flush Tapered Roof Deck
  const cabinGeo = buildLoftedHullGeometry(layout.cabin, 1.5, 2.4);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMaterial);
  chassisGroup.add(cabinMesh);

  const roofStations: LoftStation[] = [
    { z: layout.roofZStart, halfW: layout.roofW * 0.50, yBottom: layout.roofY - 0.04, yMid: layout.roofY - 0.01, yShoulder: layout.roofY, yCenter: layout.roofY + 0.01 },
    { z: (layout.roofZStart + layout.roofZEnd) * 0.5, halfW: layout.roofW * 0.51, yBottom: layout.roofY - 0.03, yMid: layout.roofY, yShoulder: layout.roofY + 0.015, yCenter: layout.roofY + 0.025 },
    { z: layout.roofZEnd, halfW: layout.roofW * 0.49, yBottom: layout.roofY - 0.04, yMid: layout.roofY - 0.01, yShoulder: layout.roofY, yCenter: layout.roofY + 0.01 },
  ];
  const roofGeo = buildLoftedHullGeometry(roofStations, 2.0, 4.45);
  const roofCapMesh = new THREE.Mesh(roofGeo, bodyMaterial);
  roofCapMesh.castShadow = true;
  chassisGroup.add(roofCapMesh);

  // 3. Recessed Inner Wheel-Well Liners (tucked cleanly inside fender line — never poking out!)
  const wheelPositions: Array<{ x: number; z: number; front: boolean }> = [
    { x: -0.83, z: -1.34, front: true },
    { x: 0.83, z: -1.34, front: true },
    { x: -0.85, z: 1.32, front: false },
    { x: 0.85, z: 1.32, front: false },
  ];
  const archWellGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 16);
  archWellGeo.rotateZ(Math.PI / 2);
  for (const wp of wheelPositions) {
    const well = new THREE.Mesh(archWellGeo, grilleMat);
    well.position.set(wp.x * 0.78, 0.36, wp.z);
    chassisGroup.add(well);
  }

  // 4. Aerodynamic Side Mirrors (clean solid body paint, no smeared stripe)
  for (const side of [-1, 1]) {
    const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.05), carbonMat);
    mirrorStalk.position.set(side * 0.84, 0.80, -0.50);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.11), accentPaintMat);
    mirrorCap.position.set(side * 0.92, 0.82, -0.48);
    chassisGroup.add(mirrorStalk, mirrorCap);
  }

  // 5. Carbon Front Splitter, Intake Grille, Side Skirts & Rear Multi-Fin Diffuser (fitted snugly to hull front/rear stations)
  const frontStation = layout.hull[0];
  const rearStation = layout.hull[layout.hull.length - 1];
  const frontW = frontStation.halfW * 2;
  const rearW = rearStation.halfW * 2;
  const frontZ = frontStation.z;
  const rearZ = rearStation.z;

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(frontW * 0.96, 0.05, 0.30), carbonMat);
  splitter.position.set(0, frontStation.yBottom, frontZ + 0.14);
  splitter.castShadow = true;
  chassisGroup.add(splitter);

  const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(frontW * 0.66, 0.13, 0.07), grilleMat);
  frontGrille.position.set(0, frontStation.yBottom + 0.11, frontZ + 0.01);
  chassisGroup.add(frontGrille);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(rearW * 0.88, 0.10, 0.24), carbonMat);
  diffuser.position.set(0, rearStation.yBottom + 0.02, rearZ - 0.08);
  chassisGroup.add(diffuser);
  for (const sx of [-0.46, -0.16, 0.16, 0.46]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.18), carbonMat);
    fin.position.set(sx, rearStation.yBottom + 0.02, rearZ - 0.02);
    chassisGroup.add(fin);
  }

  const leftSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.98), carbonMat);
  leftSkirt.position.set(-0.88, 0.20, 0.0);
  const rightSkirt = leftSkirt.clone();
  rightSkirt.position.x = 0.88;
  chassisGroup.add(leftSkirt, rightSkirt);

  // 6. Recessed Twin Headlight Lenses & Crisp Full-Width Crimson Rear LED Lightbar
  const hlOffsetX = frontStation.halfW * 0.70;
  for (const sx of [-1, 1]) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.10, 0.08), grilleMat);
    bezel.position.set(sx * hlOffsetX, frontStation.yShoulder - 0.06, frontZ + 0.06);
    bezel.rotation.y = sx * -0.18;
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.055, 0.07), headlightMaterial);
    hl.position.set(sx * hlOffsetX, frontStation.yShoulder - 0.06, frontZ + 0.03);
    hl.rotation.y = sx * -0.18;
    chassisGroup.add(bezel, hl);
  }

  const tlY = rearStation.yShoulder - 0.07;
  const rearBezel = new THREE.Mesh(new THREE.BoxGeometry(rearW * 0.84, 0.12, 0.07), grilleMat);
  rearBezel.position.set(0, tlY, rearZ - 0.01);
  const tlBar = new THREE.Mesh(new THREE.BoxGeometry(rearW * 0.78, 0.062, 0.06), taillightMaterial);
  tlBar.position.set(0, tlY, rearZ + 0.02);
  chassisGroup.add(rearBezel, tlBar);

  // 7. Twin Chrome Exhaust Tips & Nitrous Flame Cones
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
  });
  const flameCones: THREE.Mesh[] = [];
  for (const exX of [-0.40, 0.40]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.18, 14), rimMaterial);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(exX, rearStation.yBottom + 0.03, rearZ + 0.02);
    chassisGroup.add(pipe);

    const coneGeo = new THREE.ConeGeometry(0.08, 0.74, 12);
    coneGeo.rotateX(Math.PI / 2);
    const cone = new THREE.Mesh(coneGeo, flameMat);
    cone.position.set(exX, rearStation.yBottom + 0.03, rearZ + 0.44);
    cone.visible = false;
    chassisGroup.add(cone);
    flameCones.push(cone);
  }

  // 8. Underglow strip (only visible at dusk/night)
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 3.05), underglowMaterial);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(0, 0.05, 0);
  chassisGroup.add(underglow);

  // 9. Three Spoiler Variants
  const stockSpoiler = new THREE.Group();
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.055, 0.18), carbonMat);
  lip.position.set(0, 0.81, 1.98);
  stockSpoiler.add(lip);

  const gtWing = new THREE.Group();
  const gtBlade = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.05, 0.30), carbonMat);
  gtBlade.position.set(0, 1.07, 1.92);
  gtBlade.castShadow = true;
  const gtStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.30, 0.15), carbonMat);
  gtStrutL.position.set(-0.52, 0.91, 1.92);
  const gtStrutR = gtStrutL.clone();
  gtStrutR.position.x = 0.52;
  const gtEndL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.20, 0.34), accentPaintMat);
  gtEndL.position.set(-0.91, 1.07, 1.92);
  const gtEndR = gtEndL.clone();
  gtEndR.position.x = 0.91;
  gtWing.add(gtBlade, gtStrutL, gtStrutR, gtEndL, gtEndR);

  const twinAero = new THREE.Group();
  const mainPlane = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.05, 0.34), carbonMat);
  mainPlane.position.set(0, 1.15, 1.94);
  mainPlane.castShadow = true;
  const subPlane = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.04, 0.22), carbonMat);
  subPlane.position.set(0, 0.99, 1.88);
  const taStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.18), carbonMat);
  taStrutL.position.set(-0.54, 0.95, 1.92);
  const taStrutR = taStrutL.clone();
  taStrutR.position.x = 0.54;
  twinAero.add(mainPlane, subPlane, taStrutL, taStrutR);

  chassisGroup.add(stockSpoiler, gtWing, twinAero);
  const spoilerGroups: Record<SpoilerStyle, THREE.Group> = {
    stock: stockSpoiler,
    'gt-wing': gtWing,
    'twin-aero': twinAero,
  };

  // 10. Four Articulated Wheels (Front Steerable + Spin + Brake Rotors + Calipers)
  const frontWheels: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];
  const rimMeshesByStyle: Record<RimStyle, THREE.Object3D[]> = {
    'multi-spoke': [],
    'deep-dish': [],
    'aero-disc': [],
  };

  for (const wp of wheelPositions) {
    const unit = buildWheelUnit(tireMat, rimMaterial, rotorMat, caliperMaterial, wp.front);
    unit.steerGroup.position.set(wp.x, 0.355, wp.z);
    if (wp.x < 0) unit.spinGroup.scale.x = -1;
    root.add(unit.steerGroup);
    if (wp.front) frontWheels.push(unit.steerGroup);
    wheelSpinGroups.push(unit.spinGroup);
    for (const style of ['multi-spoke', 'deep-dish', 'aero-disc'] as RimStyle[]) {
      rimMeshesByStyle[style].push(...unit.rimMeshesByStyle[style]);
    }
  }

  // 11. Ground Contact Shadow Disc
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 5.05),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  // 12. Optional Forward SpotLight for Player Headlights at Dusk/Night
  let headlightSpot: THREE.SpotLight | null = null;
  if (options.enableSpotLight && !options.isSoftwareGl) {
    headlightSpot = new THREE.SpotLight(new THREE.Color(lightTintHex), 0, 105, Math.PI / 5.2, 0.52, 1.25);
    headlightSpot.position.set(0, 0.85, -2.0);
    headlightSpot.target.position.set(0, 0.1, -30);
    chassisGroup.add(headlightSpot);
    chassisGroup.add(headlightSpot.target);
  }

  // Keep accentPaintMat synced whenever customization updates
  rigUserDataAccent.set(chassisGroup, accentPaintMat);

  const rig: CarVisualRig = {
    root,
    chassisGroup,
    bodyMeshes: [lowerBodyMesh, roofCapMesh, gtEndL, gtEndR],
    bodyMaterial,
    glassMaterial,
    rimMaterial,
    caliperMaterial,
    headlightMaterial,
    taillightMaterial,
    underglowMaterial,
    frontWheels,
    wheelSpinGroups,
    spoilerGroups,
    rimMeshesByStyle,
    flameCones,
    headlightSpot,
    liveryTexture,
  };

  applyCarCustomizationToRig(rig, customization);
  return rig;
}

const rigUserDataAccent = new WeakMap<THREE.Group, THREE.MeshPhysicalMaterial>();

export function applyCarCustomizationToRig(
  rig: CarVisualRig,
  customization: CarCustomization
): void {
  const newTex = createLiveryTexture(
    customization.paintColor,
    customization.livery,
    customization.liveryColor,
    customization.finish
  );
  newTex.anisotropy = rig.liveryTexture.anisotropy;
  rig.liveryTexture.dispose();
  rig.liveryTexture = newTex;

  rig.bodyMaterial.map = newTex;
  const metalness = customization.finish === 'matte' ? 0.25 : customization.finish === 'carbon' ? 0.55 : 0.82;
  const roughness = customization.finish === 'matte' ? 0.65 : customization.finish === 'pearl' ? 0.15 : 0.19;
  const clearcoat = customization.finish === 'matte' ? 0.08 : 1.0;
  rig.bodyMaterial.metalness = metalness;
  rig.bodyMaterial.roughness = roughness;
  rig.bodyMaterial.clearcoat = clearcoat;
  rig.bodyMaterial.needsUpdate = true;

  const accentMat = rigUserDataAccent.get(rig.chassisGroup);
  if (accentMat) {
    accentMat.color.set(customization.paintColor);
    accentMat.metalness = metalness;
    accentMat.roughness = roughness;
    accentMat.clearcoat = clearcoat;
  }

  rig.rimMaterial.color.set(customization.rimColor);

  const tintHex = LIGHT_TINTS.find((l) => l.id === customization.lightTint)?.hex ?? '#f8fafc';
  rig.headlightMaterial.color.set(tintHex);
  rig.headlightMaterial.emissive.set(tintHex);
  rig.underglowMaterial.color.set(tintHex);
  if (rig.headlightSpot) {
    rig.headlightSpot.color.set(tintHex);
  }

  (Object.keys(rig.spoilerGroups) as SpoilerStyle[]).forEach((style) => {
    rig.spoilerGroups[style].visible = style === customization.spoiler;
  });

  (Object.keys(rig.rimMeshesByStyle) as RimStyle[]).forEach((style) => {
    rig.rimMeshesByStyle[style].forEach((obj) => {
      obj.visible = style === customization.rimStyle;
    });
  });
}

// Cached sculpted lofted geometries for traffic vehicles
const trafficGeoCache = new Map<
  TrafficKind,
  { lower: THREE.BufferGeometry; cabin: THREE.BufferGeometry; wheel: THREE.CylinderGeometry; rim: THREE.CylinderGeometry }
>();

function getTrafficGeometries(kind: TrafficKind) {
  const cached = trafficGeoCache.get(kind);
  if (cached) return cached;

  const bodyW = kind === 'truck' ? 2.18 : kind === 'van' ? 1.98 : kind === 'suv' ? 1.90 : 1.80;
  const hw = bodyW * 0.5;

  const lowerStations: LoftStation[] =
    kind === 'truck'
      ? [
          { z: -2.76, halfW: hw * 0.94, yBottom: 0.34, yMid: 0.96, yShoulder: 1.56, yCenter: 1.62 },
          { z: -2.35, halfW: hw * 0.98, yBottom: 0.32, yMid: 1.18, yShoulder: 2.28, yCenter: 2.34 },
          { z: -1.35, halfW: hw * 0.98, yBottom: 0.32, yMid: 1.24, yShoulder: 2.34, yCenter: 2.38 },
        ]
      : kind === 'van'
        ? [
            { z: -2.42, halfW: hw * 0.86, yBottom: 0.26, yMid: 0.65, yShoulder: 1.04, yCenter: 1.08 },
            { z: -1.78, halfW: hw * 0.98, yBottom: 0.25, yMid: 0.90, yShoulder: 1.66, yCenter: 1.72 },
            { z: 0.0, halfW: hw, yBottom: 0.25, yMid: 0.95, yShoulder: 1.70, yCenter: 1.75 },
            { z: 2.15, halfW: hw * 0.98, yBottom: 0.26, yMid: 0.95, yShoulder: 1.68, yCenter: 1.73 },
            { z: 2.40, halfW: hw * 0.90, yBottom: 0.28, yMid: 0.88, yShoulder: 1.60, yCenter: 1.64 },
          ]
        : kind === 'suv'
          ? [
              { z: -2.22, halfW: hw * 0.84, yBottom: 0.26, yMid: 0.54, yShoulder: 0.78, yCenter: 0.82 },
              { z: -1.35, halfW: hw, yBottom: 0.25, yMid: 0.64, yShoulder: 0.94, yCenter: 0.98 },
              { z: 1.25, halfW: hw, yBottom: 0.25, yMid: 0.68, yShoulder: 0.98, yCenter: 1.02 },
              { z: 2.18, halfW: hw * 0.90, yBottom: 0.28, yMid: 0.64, yShoulder: 0.94, yCenter: 0.96 },
            ]
          : [
              { z: -2.14, halfW: hw * 0.82, yBottom: 0.24, yMid: 0.46, yShoulder: 0.66, yCenter: 0.68 },
              { z: -1.25, halfW: hw, yBottom: 0.23, yMid: 0.56, yShoulder: 0.79, yCenter: 0.82 },
              { z: 1.25, halfW: hw, yBottom: 0.23, yMid: 0.60, yShoulder: 0.84, yCenter: 0.86 },
              { z: 2.12, halfW: hw * 0.88, yBottom: 0.26, yMid: 0.56, yShoulder: 0.79, yCenter: 0.81 },
            ];

  const cabinStations: LoftStation[] =
    kind === 'truck'
      ? [
          { z: -2.68, halfW: hw * 0.88, yBottom: 1.38, yMid: 1.68, yShoulder: 2.10, yCenter: 2.14 },
          { z: -2.20, halfW: hw * 0.92, yBottom: 1.38, yMid: 1.82, yShoulder: 2.16, yCenter: 2.20 },
          { z: -1.48, halfW: hw * 0.92, yBottom: 1.38, yMid: 1.82, yShoulder: 2.16, yCenter: 2.20 },
        ]
      : kind === 'van'
        ? [
            { z: -2.26, halfW: hw * 0.86, yBottom: 1.06, yMid: 1.26, yShoulder: 1.48, yCenter: 1.50 },
            { z: -1.68, halfW: hw * 0.88, yBottom: 1.08, yMid: 1.44, yShoulder: 1.63, yCenter: 1.65 },
            { z: -0.95, halfW: hw * 0.88, yBottom: 1.08, yMid: 1.44, yShoulder: 1.63, yCenter: 1.65 },
          ]
        : kind === 'suv'
          ? [
              { z: -1.08, halfW: hw * 0.82, yBottom: 0.90, yMid: 0.95, yShoulder: 0.98, yCenter: 0.99 },
              { z: -0.42, halfW: hw * 0.72, yBottom: 0.94, yMid: 1.32, yShoulder: 1.52, yCenter: 1.55 },
              { z: 1.35, halfW: hw * 0.72, yBottom: 0.94, yMid: 1.32, yShoulder: 1.50, yCenter: 1.53 },
              { z: 1.98, halfW: hw * 0.80, yBottom: 0.94, yMid: 1.02, yShoulder: 1.05, yCenter: 1.06 },
            ]
          : [
              { z: -0.98, halfW: hw * 0.80, yBottom: 0.76, yMid: 0.80, yShoulder: 0.83, yCenter: 0.84 },
              { z: -0.38, halfW: hw * 0.68, yBottom: 0.78, yMid: 1.14, yShoulder: 1.32, yCenter: 1.34 },
              { z: 0.56, halfW: hw * 0.68, yBottom: 0.80, yMid: 1.14, yShoulder: 1.31, yCenter: 1.33 },
              { z: 1.46, halfW: hw * 0.78, yBottom: 0.81, yMid: 0.86, yShoulder: 0.89, yCenter: 0.90 },
            ];

  const lower = buildLoftedHullGeometry(lowerStations, 2.2, 5.6);
  const cabin = buildLoftedHullGeometry(cabinStations, 2.2, 5.6);

  const wRad = kind === 'truck' ? 0.42 : 0.34;
  const wheel = new THREE.CylinderGeometry(wRad, wRad, kind === 'truck' ? 0.30 : 0.24, 16);
  wheel.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(wRad * 0.58, wRad * 0.58, kind === 'truck' ? 0.31 : 0.25, 12);
  rim.rotateZ(Math.PI / 2);

  const bundle = { lower, cabin, wheel, rim };
  trafficGeoCache.set(kind, bundle);
  return bundle;
}

export function buildTrafficVehicle(
  kind: TrafficKind,
  colorHex: string,
  nightFactor = 0.5
): THREE.Group {
  const root = new THREE.Group();
  const geos = getTrafficGeometries(kind);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.28,
    metalness: 0.62,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0c1322',
    roughness: 0.08,
    metalness: 0.88,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#181e28',
    roughness: 0.72,
    metalness: 0.2,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#11161f', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.26, metalness: 0.85 });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#fefce8',
    emissive: '#fef3c7',
    emissiveIntensity: nightFactor > 0.25 ? 3.4 : 1.5,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    emissive: '#ef4444',
    emissiveIntensity: 2.3,
  });

  if (kind === 'truck') {
    const truckW = 2.18;
    const truckL = 5.56;

    // Cab-over tractor front
    const cabMesh = new THREE.Mesh(geos.lower, bodyMat);
    cabMesh.castShadow = true;
    root.add(cabMesh);

    const cabGlass = new THREE.Mesh(geos.cabin, glassMat);
    root.add(cabGlass);

    // Tall Highway Cargo Box Trailer
    const cargoMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.48,
      metalness: 0.24,
    });
    const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(truckW, 2.26, 4.05), cargoMat);
    cargoBox.position.set(0, 1.56, 0.76);
    cargoBox.castShadow = true;
    root.add(cargoBox);

    // Metallic side rub-rails & rear steel ICC bumper
    const sideRailGeo = new THREE.BoxGeometry(truckW + 0.05, 0.10, 4.06);
    const sideRail = new THREE.Mesh(sideRailGeo, trimMat);
    sideRail.position.set(0, 0.56, 0.76);
    root.add(sideRail);

    const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(truckW * 0.62, 0.44, 0.08), trimMat);
    frontGrille.position.set(0, 0.82, -2.76);
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(truckW * 0.96, 0.24, 0.14), trimMat);
    frontBumper.position.set(0, 0.46, -2.76);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(truckW * 0.92, 0.18, 0.14), trimMat);
    rearBumper.position.set(0, 0.44, 2.78);
    root.add(frontGrille, frontBumper, rearBumper);

    // Side wing mirrors on tractor cab
    for (const sx of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.14), trimMat);
      mirror.position.set(sx * (truckW * 0.54), 1.72, -2.18);
      root.add(mirror);
    }

    // Amber roof clearance markers + twin headlights + rear trailer brake bars
    const amberMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 2.2,
    });
    for (const ax of [-0.62, 0, 0.62]) {
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.10), amberMat);
      marker.position.set(ax, 2.38, -2.35);
      root.add(marker);
    }

    const hlGeo = new THREE.BoxGeometry(0.36, 0.16, 0.08);
    const tlGeo = new THREE.BoxGeometry(0.38, 0.16, 0.08);
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(hlGeo, headMat);
      hl.position.set(sx * 0.74, 0.76, -2.77);
      const tl = new THREE.Mesh(tlGeo, tailMat);
      tl.position.set(sx * 0.76, 0.68, 2.79);
      const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.08), tailMat);
      topMarker.position.set(sx * 0.88, 2.58, 2.79);
      root.add(hl, tl, topMarker);
    }

    // 6-Wheel Heavy Truck Axle Layout (Front + Dual Tandem Rear)
    const wx = truckW * 0.42;
    for (const [x, z] of [
      [-wx, -1.92],
      [wx, -1.92],
      [-wx, 1.32],
      [wx, 1.32],
      [-wx, 2.18],
      [wx, 2.18],
    ]) {
      const w = new THREE.Mesh(geos.wheel, tireMat);
      w.position.set(x, 0.42, z);
      const r = new THREE.Mesh(geos.rim, rimMat);
      r.position.set(x, 0.42, z);
      root.add(w, r);
    }

    if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(truckW * 1.28, truckL * 1.08),
      new THREE.MeshBasicMaterial({
        map: sharedShadowTex,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    root.add(shadow);

    return root;
  }

  const bodyW = kind === 'van' ? 1.98 : kind === 'suv' ? 1.90 : 1.80;
  const bodyL = kind === 'van' ? 4.82 : kind === 'suv' ? 4.40 : 4.26;

  const lowerMesh = new THREE.Mesh(geos.lower, bodyMat);
  lowerMesh.castShadow = true;
  root.add(lowerMesh);

  const cabinMesh = new THREE.Mesh(geos.cabin, glassMat);
  root.add(cabinMesh);

  if (kind !== 'van') {
    const roofW = bodyW * 0.64;
    const roofL = kind === 'suv' ? 1.72 : 0.90;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.04, roofL), bodyMat);
    roof.position.set(0, kind === 'suv' ? 1.545 : 1.335, kind === 'suv' ? 0.45 : 0.09);
    root.add(roof);
  }

  const grille = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.50, 0.16, 0.08), trimMat);
  grille.position.set(0, 0.48, -bodyL * 0.5 - 0.01);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.88, 0.12, 0.10), trimMat);
  bumper.position.set(0, 0.34, bodyL * 0.49);
  root.add(grille, bumper);

  const lightGeo = new THREE.BoxGeometry(0.32, 0.12, 0.08);
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(lightGeo, headMat);
    hl.position.set(sx * (bodyW * 0.31), 0.58, -bodyL * 0.5 - 0.01);
    root.add(hl);

    const tl = new THREE.Mesh(lightGeo, tailMat);
    tl.position.set(sx * (bodyW * 0.31), 0.68, bodyL * 0.5 + 0.01);
    root.add(tl);
  }

  const wx = bodyW * 0.415;
  const wz = bodyL * 0.305;
  for (const [x, z] of [
    [-wx, -wz],
    [wx, -wz],
    [-wx, wz],
    [wx, wz],
  ]) {
    const w = new THREE.Mesh(geos.wheel, tireMat);
    w.position.set(x, 0.34, z);
    const r = new THREE.Mesh(geos.rim, rimMat);
    r.position.set(x, 0.34, z);
    root.add(w, r);
  }

  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyW * 1.25, bodyL * 1.10),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  return root;
}

export function createNameplateSprite(username: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(9, 13, 22, 0.86)';
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = username.length > 14 ? `${username.slice(0, 13)}…` : username;
  ctx.fillText(label, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.75, 0.44, 1);
  sprite.position.set(0, 1.82, 0);
  return sprite;
}
