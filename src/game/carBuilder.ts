import * as THREE from 'three';
import { CAR_SPECS, LIGHT_TINTS } from '../shared/catalog.ts';
import type { CarCustomization, CarId, LiveryStyle, PaintFinish, RimStyle, SpoilerStyle } from '../shared/types.ts';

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

  // Subtle automotive metallic flake sheen & panel shading
  const sheen = ctx.createLinearGradient(0, 0, 512, 512);
  sheen.addColorStop(0, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.5, 'rgba(0,0,0,0.0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 512);

  if (finish === 'carbon') {
    ctx.fillStyle = 'rgba(10, 14, 20, 0.46)';
    for (let y = 0; y < 512; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 4); x < 512; x += 8) {
        ctx.fillRect(x, y, 4, 4);
      }
    }
  }

  ctx.fillStyle = liveryHex;
  if (livery === 'rally-stripes') {
    ctx.fillRect(200, 0, 42, 512);
    ctx.fillRect(270, 0, 42, 512);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(194, 0, 3, 512);
    ctx.fillRect(315, 0, 3, 512);
  } else if (livery === 'side-aero') {
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.lineTo(512, 150);
    ctx.lineTo(512, 235);
    ctx.lineTo(0, 420);
    ctx.closePath();
    ctx.fill();
  } else if (livery === 'number-plate') {
    ctx.fillRect(186, 0, 140, 512);
    ctx.fillStyle = '#0b0f17';
    ctx.beginPath();
    ctx.arc(256, 256, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 76px sans-serif';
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
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.76)');
  grad.addColorStop(0.62, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

function createLowerBodyGeometry(archetype: 'coupe' | 'roadster' | 'muscle' | 'hyper'): THREE.ExtrudeGeometry {
  // Lower beltline hull profile (smooth curved hood, fenders, rear haunches)
  const shape = new THREE.Shape();
  if (archetype === 'hyper') {
    shape.moveTo(-2.14, 0.22);
    shape.lineTo(2.12, 0.22);
    shape.quadraticCurveTo(2.24, 0.38, 2.08, 0.56);
    shape.quadraticCurveTo(1.52, 0.72, 0.92, 0.74);
    shape.lineTo(-0.98, 0.80);
    shape.quadraticCurveTo(-1.68, 0.78, -2.16, 0.58);
    shape.lineTo(-2.14, 0.22);
  } else if (archetype === 'muscle') {
    shape.moveTo(-2.18, 0.24);
    shape.lineTo(2.14, 0.24);
    shape.quadraticCurveTo(2.24, 0.52, 2.12, 0.74);
    shape.lineTo(1.02, 0.82);
    shape.lineTo(-1.05, 0.86);
    shape.lineTo(-2.16, 0.74);
    shape.lineTo(-2.18, 0.24);
  } else if (archetype === 'roadster') {
    shape.moveTo(-2.06, 0.22);
    shape.lineTo(2.04, 0.22);
    shape.quadraticCurveTo(2.16, 0.44, 1.98, 0.66);
    shape.quadraticCurveTo(1.38, 0.76, 0.75, 0.77);
    shape.lineTo(-1.05, 0.79);
    shape.quadraticCurveTo(-1.72, 0.76, -2.08, 0.54);
    shape.lineTo(-2.06, 0.22);
  } else {
    // coupe
    shape.moveTo(-2.12, 0.23);
    shape.lineTo(2.08, 0.23);
    shape.quadraticCurveTo(2.20, 0.48, 2.06, 0.68);
    shape.quadraticCurveTo(1.45, 0.78, 0.88, 0.80);
    shape.lineTo(-1.05, 0.84);
    shape.quadraticCurveTo(-1.75, 0.80, -2.14, 0.58);
    shape.lineTo(-2.12, 0.23);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.08,
    bevelThickness: 0.10,
    curveSegments: 10,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();

  // Assign clean top-down longitudinal planar UVs so racing stripes run cleanly front-to-back
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const u = THREE.MathUtils.clamp((px / 1.94) + 0.5, 0.01, 0.99);
    const v = THREE.MathUtils.clamp((pz / 4.45) + 0.5, 0.01, 0.99);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;

  return geo;
}

function createGreenhouseGeometry(
  archetype: 'coupe' | 'roadster' | 'muscle' | 'hyper',
  depth: number,
  bevelSize: number
): THREE.ExtrudeGeometry {
  // Sloped windshield + curved roof + fastback rear glass
  const shape = new THREE.Shape();
  if (archetype === 'hyper') {
    shape.moveTo(-1.12, 0.68);
    shape.lineTo(0.86, 0.68);
    shape.quadraticCurveTo(0.56, 1.04, 0.22, 1.08);
    shape.lineTo(-0.46, 1.08);
    shape.quadraticCurveTo(-0.88, 0.94, -1.12, 0.68);
  } else if (archetype === 'muscle') {
    shape.moveTo(-1.02, 0.74);
    shape.lineTo(0.88, 0.74);
    shape.lineTo(0.50, 1.22);
    shape.lineTo(-0.56, 1.22);
    shape.lineTo(-1.02, 0.74);
  } else if (archetype === 'roadster') {
    shape.moveTo(-0.92, 0.70);
    shape.lineTo(0.76, 0.70);
    shape.quadraticCurveTo(0.45, 1.08, 0.14, 1.10);
    shape.lineTo(-0.52, 1.06);
    shape.lineTo(-0.92, 0.70);
  } else {
    shape.moveTo(-1.08, 0.72);
    shape.lineTo(0.86, 0.72);
    shape.quadraticCurveTo(0.52, 1.14, 0.18, 1.18);
    shape.lineTo(-0.52, 1.17);
    shape.quadraticCurveTo(-0.88, 0.98, -1.08, 0.72);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
    curveSegments: 8,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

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

  // Outer rubber tire with subtle sidewall bevel ring
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.27, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  spinGroup.add(tireMesh);

  const sidewallGeo = new THREE.TorusGeometry(0.285, 0.068, 8, 22);
  sidewallGeo.rotateY(Math.PI / 2);
  const sidewallOuter = new THREE.Mesh(sidewallGeo, tireMat);
  sidewallOuter.position.x = 0.095;
  spinGroup.add(sidewallOuter);

  // Cross-drilled metallic brake rotor (spins with wheel) + painted brake caliper (fixed on knuckle)
  const rotorGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.036, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMesh = new THREE.Mesh(rotorGeo, rotorMat);
  rotorMesh.position.x = -0.02;
  spinGroup.add(rotorMesh);

  const caliperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.15, 0.12), caliperMat);
  caliperMesh.position.set(0.03, 0.06, isFront ? 0.14 : -0.14);
  steerGroup.add(caliperMesh);

  const rimMeshesByStyle: Record<RimStyle, THREE.Object3D[]> = {
    'multi-spoke': [],
    'deep-dish': [],
    'aero-disc': [],
  };

  // Style 1: Multi-spoke twin-Y alloy rim + outer barrel lip
  const multiGroup = new THREE.Group();
  const rimBarrel1 = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.022, 8, 22), rimMat);
  rimBarrel1.rotation.y = Math.PI / 2;
  rimBarrel1.position.x = 0.115;
  multiGroup.add(rimBarrel1);
  const centerHub1 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 14), rimMat);
  centerHub1.rotation.z = Math.PI / 2;
  centerHub1.position.x = 0.09;
  multiGroup.add(centerHub1);
  for (let s = 0; s < 5; s++) {
    const angle = (s * Math.PI * 2) / 5;
    for (const spread of [-0.14, 0.14]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.23, 0.026), rimMat);
      const a = angle + spread;
      spoke.position.set(0.11, Math.cos(a) * 0.125, Math.sin(a) * 0.125);
      spoke.rotation.x = a;
      multiGroup.add(spoke);
    }
  }
  spinGroup.add(multiGroup);
  rimMeshesByStyle['multi-spoke'].push(multiGroup);

  // Style 2: Deep dish stepped lip + concave 6-spoke star
  const dishGroup = new THREE.Group();
  const dishRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 10, 22), rimMat);
  dishRing.rotation.y = Math.PI / 2;
  dishRing.position.x = 0.12;
  dishGroup.add(dishRing);
  const dishCore = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 14), rimMat);
  dishCore.rotation.z = Math.PI / 2;
  dishCore.position.x = 0.04;
  dishGroup.add(dishCore);
  for (let s = 0; s < 6; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.042), rimMat);
    spoke.position.x = 0.06;
    spoke.rotation.x = (s * Math.PI) / 6;
    dishGroup.add(spoke);
  }
  spinGroup.add(dishGroup);
  rimMeshesByStyle['deep-dish'].push(dishGroup);

  // Style 3: Aero turbofan disc with cooling vanes
  const aeroGroup = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.14, 22), rimMat);
  disc.rotation.z = Math.PI / 2;
  disc.position.x = 0.085;
  aeroGroup.add(disc);
  const aeroRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.018, 8, 22), rimMat);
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
    roughness: customization.finish === 'matte' ? 0.62 : 0.20,
    clearcoat: customization.finish === 'matte' ? 0.1 : 1.0,
    clearcoatRoughness: 0.07,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x151a22,
    roughness: 0.50,
    metalness: 0.42,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0x090c11,
    roughness: 0.86,
    metalness: 0.18,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0d1522,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transmission: options.isSoftwareGl ? 0 : 0.35,
    transparent: true,
    opacity: options.isSoftwareGl ? 0.82 : 0.92,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x13161b,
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
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.0,
    roughness: 0.32,
    metalness: 0.38,
  });

  const lightTintHex =
    LIGHT_TINTS.find((l) => l.id === customization.lightTint)?.hex ?? '#f8fafc';

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(lightTintHex),
    emissive: new THREE.Color(lightTintHex),
    emissiveIntensity: 2.3,
    roughness: 0.12,
  });

  const taillightMaterial = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff1a1a,
    emissiveIntensity: 2.4,
    roughness: 0.16,
  });

  const underglowMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(lightTintHex),
    transparent: true,
    opacity: 0.62,
  });

  // 1. Sculpted Lower Body Shell (with curved nose & rear haunches)
  const lowerBodyGeo = createLowerBodyGeometry(spec.archetype);
  const lowerBodyMesh = new THREE.Mesh(lowerBodyGeo, bodyMaterial);
  lowerBodyMesh.position.y = 0.51;
  lowerBodyMesh.castShadow = true;
  lowerBodyMesh.receiveShadow = true;
  chassisGroup.add(lowerBodyMesh);

  // 2. Sculpted Sloped Cabin Glass + Flush Roof Shell Frame (tapered greenhouse)
  const glassGreenGeo = createGreenhouseGeometry(spec.archetype, 1.32, 0.04);
  const glassGreenMesh = new THREE.Mesh(glassGreenGeo, glassMaterial);
  glassGreenMesh.position.set(0, 0.92, 0.08);
  chassisGroup.add(glassGreenMesh);

  const roofCapGeo = new THREE.BoxGeometry(1.10, 0.04, spec.archetype === 'muscle' ? 0.94 : 0.72);
  const roofCapPos = roofCapGeo.attributes.position as THREE.BufferAttribute;
  const roofCapUv = roofCapGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < roofCapPos.count; i++) {
    roofCapUv.setXY(
      i,
      THREE.MathUtils.clamp(roofCapPos.getX(i) / 1.94 + 0.5, 0.01, 0.99),
      THREE.MathUtils.clamp(roofCapPos.getZ(i) / 4.45 + 0.5, 0.01, 0.99)
    );
  }
  roofCapUv.needsUpdate = true;
  const roofCapMesh = new THREE.Mesh(roofCapGeo, bodyMaterial);
  roofCapMesh.position.set(0, spec.archetype === 'muscle' ? 1.18 : spec.archetype === 'hyper' ? 1.07 : 1.15, 0.14);
  roofCapMesh.castShadow = true;
  chassisGroup.add(roofCapMesh);

  // 3. Sculpted Widebody Fender Flares & Dark Wheel-Arch Wells
  const archWellGeo = new THREE.CylinderGeometry(0.41, 0.41, 0.34, 16, 1, false, 0, Math.PI);
  archWellGeo.rotateZ(Math.PI / 2);
  const flareArchGeo = new THREE.TorusGeometry(0.42, 0.065, 8, 16, Math.PI);
  flareArchGeo.rotateY(Math.PI / 2);

  const wheelPositions: Array<{ x: number; z: number; front: boolean }> = [
    { x: -0.92, z: -1.35, front: true },
    { x: 0.92, z: -1.35, front: true },
    { x: -0.94, z: 1.32, front: false },
    { x: 0.94, z: 1.32, front: false },
  ];

  for (const wp of wheelPositions) {
    const well = new THREE.Mesh(archWellGeo, grilleMat);
    well.position.set(wp.x * 0.85, 0.37, wp.z);
    chassisGroup.add(well);

    const flare = new THREE.Mesh(flareArchGeo, bodyMaterial);
    flare.position.set(wp.x * 0.97, 0.38, wp.z);
    flare.castShadow = true;
    chassisGroup.add(flare);
  }

  // 4. Aerodynamic Side Mirrors (left & right)
  for (const side of [-1, 1]) {
    const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.06), carbonMat);
    mirrorStalk.position.set(side * 0.88, 0.84, -0.52);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.12), bodyMaterial);
    mirrorCap.position.set(side * 0.97, 0.87, -0.50);
    chassisGroup.add(mirrorStalk, mirrorCap);
  }

  // 5. Carbon Front Splitter, Intake Grille & Side Skirts
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.065, 0.46), carbonMat);
  splitter.position.set(0, 0.20, -2.06);
  splitter.castShadow = true;
  chassisGroup.add(splitter);

  const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.18, 0.12), grilleMat);
  frontGrille.position.set(0, 0.36, -2.20);
  chassisGroup.add(frontGrille);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.13, 0.38), carbonMat);
  diffuser.position.set(0, 0.24, 2.08);
  chassisGroup.add(diffuser);
  for (const sx of [-0.55, -0.18, 0.18, 0.55]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.15, 0.30), carbonMat);
    fin.position.set(sx, 0.23, 2.16);
    chassisGroup.add(fin);
  }

  const leftSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 2.2), carbonMat);
  leftSkirt.position.set(-0.95, 0.21, 0);
  const rightSkirt = leftSkirt.clone();
  rightSkirt.position.x = 0.95;
  chassisGroup.add(leftSkirt, rightSkirt);

  // 6. Recessed Headlight Bezels, LED Light Blades & Full-Width Rear Taillight Bar
  for (const sx of [-1, 1]) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.13), grilleMat);
    bezel.position.set(sx * 0.65, 0.53, -2.17);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.075, 0.10), headlightMaterial);
    hl.position.set(sx * 0.65, 0.53, -2.21);
    hl.rotation.y = sx * -0.12;
    chassisGroup.add(bezel, hl);
  }

  const rearBezel = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.15, 0.10), grilleMat);
  rearBezel.position.set(0, 0.62, 2.20);
  const tlBar = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.085, 0.09), taillightMaterial);
  tlBar.position.set(0, 0.62, 2.23);
  chassisGroup.add(rearBezel, tlBar);

  // 7. Twin Chrome Exhaust Tips & Nitrous Flame Cones
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
  });
  const flameCones: THREE.Mesh[] = [];
  for (const exX of [-0.44, 0.44]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.22, 14), rimMaterial);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(exX, 0.25, 2.18);
    chassisGroup.add(pipe);

    const coneGeo = new THREE.ConeGeometry(0.085, 0.78, 12);
    coneGeo.rotateX(Math.PI / 2);
    const cone = new THREE.Mesh(coneGeo, flameMat);
    cone.position.set(exX, 0.25, 2.62);
    cone.visible = false;
    chassisGroup.add(cone);
    flameCones.push(cone);
  }

  // 8. Underglow strip
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 3.1), underglowMaterial);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(0, 0.06, 0);
  chassisGroup.add(underglow);

  // 9. Three Spoiler Variants
  const stockSpoiler = new THREE.Group();
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.20), carbonMat);
  lip.position.set(0, 0.83, 1.98);
  stockSpoiler.add(lip);

  const gtWing = new THREE.Group();
  const gtBlade = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.055, 0.34), carbonMat);
  gtBlade.position.set(0, 1.12, 1.92);
  gtBlade.castShadow = true;
  const gtStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.16), carbonMat);
  gtStrutL.position.set(-0.55, 0.94, 1.92);
  const gtStrutR = gtStrutL.clone();
  gtStrutR.position.x = 0.55;
  const gtEndL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, 0.38), bodyMaterial);
  gtEndL.position.set(-0.95, 1.12, 1.92);
  const gtEndR = gtEndL.clone();
  gtEndR.position.x = 0.95;
  gtWing.add(gtBlade, gtStrutL, gtStrutR, gtEndL, gtEndR);

  const twinAero = new THREE.Group();
  const mainPlane = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.055, 0.38), carbonMat);
  mainPlane.position.set(0, 1.21, 1.95);
  mainPlane.castShadow = true;
  const subPlane = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.045, 0.24), carbonMat);
  subPlane.position.set(0, 1.03, 1.88);
  const taStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 0.2), carbonMat);
  taStrutL.position.set(-0.58, 1.0, 1.93);
  const taStrutR = taStrutL.clone();
  taStrutR.position.x = 0.58;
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
    unit.steerGroup.position.set(wp.x, 0.36, wp.z);
    if (wp.x < 0) unit.spinGroup.scale.x = -1;
    root.add(unit.steerGroup);
    if (wp.front) frontWheels.push(unit.steerGroup);
    wheelSpinGroups.push(unit.spinGroup);
    for (const style of ['multi-spoke', 'deep-dish', 'aero-disc'] as RimStyle[]) {
      rimMeshesByStyle[style].push(...unit.rimMeshesByStyle[style]);
    }
  }

  // 11. Contact shadow disc grounded cleanly beneath vehicle
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.75, 5.15),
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

  // 12. Optional forward SpotLight for player headlights at dusk/night
  let headlightSpot: THREE.SpotLight | null = null;
  if (options.enableSpotLight && !options.isSoftwareGl) {
    headlightSpot = new THREE.SpotLight(new THREE.Color(lightTintHex), 0, 105, Math.PI / 5.2, 0.52, 1.25);
    headlightSpot.position.set(0, 0.85, -2.0);
    headlightSpot.target.position.set(0, 0.1, -30);
    chassisGroup.add(headlightSpot);
    chassisGroup.add(headlightSpot.target);
  }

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
  rig.bodyMaterial.metalness =
    customization.finish === 'matte' ? 0.25 : customization.finish === 'carbon' ? 0.55 : 0.82;
  rig.bodyMaterial.roughness =
    customization.finish === 'matte' ? 0.65 : customization.finish === 'pearl' ? 0.15 : 0.20;
  rig.bodyMaterial.clearcoat = customization.finish === 'matte' ? 0.08 : 1.0;
  rig.bodyMaterial.needsUpdate = true;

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

// Cached sculpted geometry templates for civilian traffic fleet (zero per-car geometry overhead)
const trafficGeoCache = new Map<
  'sedan' | 'suv' | 'van',
  { lower: THREE.ExtrudeGeometry; cabin: THREE.ExtrudeGeometry; wheel: THREE.CylinderGeometry; rim: THREE.CylinderGeometry }
>();

function getTrafficGeometries(kind: 'sedan' | 'suv' | 'van') {
  const cached = trafficGeoCache.get(kind);
  if (cached) return cached;

  const bodyW = kind === 'van' ? 2.02 : kind === 'suv' ? 1.92 : 1.82;
  const lowerShape = new THREE.Shape();
  if (kind === 'van') {
    lowerShape.moveTo(-2.42, 0.28);
    lowerShape.lineTo(2.38, 0.28);
    lowerShape.quadraticCurveTo(2.48, 0.68, 2.34, 1.12);
    lowerShape.lineTo(1.72, 1.72);
    lowerShape.lineTo(-2.36, 1.72);
    lowerShape.lineTo(-2.44, 0.45);
    lowerShape.closePath();
  } else if (kind === 'suv') {
    lowerShape.moveTo(-2.22, 0.28);
    lowerShape.lineTo(2.20, 0.28);
    lowerShape.quadraticCurveTo(2.30, 0.58, 2.15, 0.88);
    lowerShape.lineTo(1.12, 0.98);
    lowerShape.lineTo(-2.18, 1.02);
    lowerShape.lineTo(-2.24, 0.42);
    lowerShape.closePath();
  } else {
    // sedan
    lowerShape.moveTo(-2.16, 0.26);
    lowerShape.lineTo(2.14, 0.26);
    lowerShape.quadraticCurveTo(2.24, 0.52, 2.10, 0.74);
    lowerShape.lineTo(1.06, 0.84);
    lowerShape.lineTo(-1.35, 0.86);
    lowerShape.lineTo(-2.16, 0.74);
    lowerShape.closePath();
  }

  const lower = new THREE.ExtrudeGeometry(lowerShape, {
    depth: bodyW - 0.14,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.06,
    bevelThickness: 0.07,
  });
  lower.center();
  lower.rotateY(Math.PI / 2);
  lower.computeVertexNormals();

  const cabShape = new THREE.Shape();
  if (kind === 'van') {
    cabShape.moveTo(1.62, 1.12);
    cabShape.lineTo(2.22, 1.12);
    cabShape.lineTo(1.75, 1.66);
    cabShape.lineTo(-1.85, 1.66);
    cabShape.lineTo(-1.85, 1.12);
    cabShape.closePath();
  } else if (kind === 'suv') {
    cabShape.moveTo(-1.88, 0.94);
    cabShape.lineTo(1.18, 0.94);
    cabShape.lineTo(0.70, 1.56);
    cabShape.lineTo(-1.55, 1.56);
    cabShape.closePath();
  } else {
    cabShape.moveTo(-1.26, 0.82);
    cabShape.lineTo(1.02, 0.82);
    cabShape.lineTo(0.46, 1.34);
    cabShape.lineTo(-0.72, 1.34);
    cabShape.closePath();
  }

  const cabin = new THREE.ExtrudeGeometry(cabShape, {
    depth: bodyW * 0.78,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.04,
    bevelThickness: 0.05,
  });
  cabin.center();
  cabin.rotateY(Math.PI / 2);
  cabin.computeVertexNormals();

  const wheel = new THREE.CylinderGeometry(0.35, 0.35, 0.25, 16);
  wheel.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.21, 0.21, 0.26, 12);
  rim.rotateZ(Math.PI / 2);

  const bundle = { lower, cabin, wheel, rim };
  trafficGeoCache.set(kind, bundle);
  return bundle;
}

export function buildTrafficVehicle(
  kind: 'sedan' | 'suv' | 'van',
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
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 2.3,
  });

  const bodyW = kind === 'van' ? 2.02 : kind === 'suv' ? 1.92 : 1.82;
  const bodyL = kind === 'van' ? 4.86 : kind === 'suv' ? 4.46 : 4.32;

  const lowerMesh = new THREE.Mesh(geos.lower, bodyMat);
  lowerMesh.position.y = kind === 'van' ? 0.98 : kind === 'suv' ? 0.63 : 0.54;
  lowerMesh.castShadow = true;
  root.add(lowerMesh);

  const cabinMesh = new THREE.Mesh(geos.cabin, glassMat);
  cabinMesh.position.set(0, kind === 'van' ? 1.38 : kind === 'suv' ? 1.24 : 1.06, kind === 'van' ? -0.18 : 0.16);
  root.add(cabinMesh);

  // Roof cap painted in body color for sedan/suv
  if (kind !== 'van') {
    const roofW = bodyW * 0.72;
    const roofL = kind === 'suv' ? 1.95 : 1.15;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.05, roofL), bodyMat);
    roof.position.set(0, kind === 'suv' ? 1.58 : 1.36, kind === 'suv' ? 0.28 : 0.14);
    root.add(roof);
  }

  // Front grille & rear bumper trim
  const grille = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.54, 0.18, 0.08), trimMat);
  grille.position.set(0, 0.58, -bodyL * 0.5 - 0.01);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, 0.14, 0.14), trimMat);
  bumper.position.set(0, 0.34, bodyL * 0.49);
  root.add(grille, bumper);

  // Headlights (-Z) & Taillights (+Z)
  const lightGeo = new THREE.BoxGeometry(0.36, 0.14, 0.08);
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(lightGeo, headMat);
    hl.position.set(sx * (bodyW * 0.35), 0.66, -bodyL * 0.5 - 0.01);
    root.add(hl);

    const tl = new THREE.Mesh(lightGeo, tailMat);
    tl.position.set(sx * (bodyW * 0.35), 0.72, bodyL * 0.5 + 0.01);
    root.add(tl);
  }

  // Wheels + Alloy Rims
  const wx = bodyW * 0.47;
  const wz = bodyL * 0.31;
  for (const [x, z] of [
    [-wx, -wz],
    [wx, -wz],
    [-wx, wz],
    [wx, wz],
  ]) {
    const w = new THREE.Mesh(geos.wheel, tireMat);
    w.position.set(x, 0.35, z);
    const r = new THREE.Mesh(geos.rim, rimMat);
    r.position.set(x, 0.35, z);
    root.add(w, r);
  }

  // Ground contact shadow
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyW * 1.25, bodyL * 1.12),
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
