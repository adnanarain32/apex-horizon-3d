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

  if (finish === 'carbon') {
    ctx.fillStyle = 'rgba(10, 14, 20, 0.42)';
    for (let y = 0; y < 512; y += 8) {
      for (let x = (y % 16 === 0 ? 0 : 4); x < 512; x += 8) {
        ctx.fillRect(x, y, 4, 4);
      }
    }
  }

  ctx.fillStyle = liveryHex;
  if (livery === 'rally-stripes') {
    ctx.fillRect(204, 0, 38, 512);
    ctx.fillRect(270, 0, 38, 512);
  } else if (livery === 'side-aero') {
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.lineTo(512, 160);
    ctx.lineTo(512, 230);
    ctx.lineTo(0, 410);
    ctx.closePath();
    ctx.fill();
  } else if (livery === 'number-plate') {
    ctx.fillRect(190, 0, 132, 512);
    ctx.fillStyle = '#0b0f17';
    ctx.beginPath();
    ctx.arc(256, 256, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 78px sans-serif';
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
  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.35)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

function createBodyProfileGeometry(archetype: 'coupe' | 'roadster' | 'muscle' | 'hyper'): THREE.ExtrudeGeometry {
  // Side profile in YZ plane (X becomes width via extrusion, then rotated so nose faces -Z)
  const shape = new THREE.Shape();
  if (archetype === 'hyper') {
    shape.moveTo(-2.15, 0.24);
    shape.lineTo(2.1, 0.24);
    shape.lineTo(2.15, 0.56);
    shape.lineTo(1.35, 0.68);
    shape.lineTo(0.6, 1.02);
    shape.lineTo(-0.55, 1.02);
    shape.lineTo(-1.35, 0.62);
    shape.lineTo(-2.18, 0.42);
    shape.closePath();
  } else if (archetype === 'muscle') {
    shape.moveTo(-2.18, 0.26);
    shape.lineTo(2.15, 0.26);
    shape.lineTo(2.16, 0.78);
    shape.lineTo(1.25, 0.86);
    shape.lineTo(0.55, 1.24);
    shape.lineTo(-0.55, 1.24);
    shape.lineTo(-1.05, 0.84);
    shape.lineTo(-2.16, 0.72);
    shape.closePath();
  } else if (archetype === 'roadster') {
    shape.moveTo(-2.05, 0.24);
    shape.lineTo(2.0, 0.24);
    shape.lineTo(2.04, 0.64);
    shape.lineTo(1.15, 0.78);
    shape.lineTo(0.4, 1.06);
    shape.lineTo(-0.65, 1.04);
    shape.lineTo(-1.25, 0.72);
    shape.lineTo(-2.08, 0.46);
    shape.closePath();
  } else {
    // coupe
    shape.moveTo(-2.1, 0.25);
    shape.lineTo(2.08, 0.25);
    shape.lineTo(2.12, 0.72);
    shape.lineTo(1.35, 0.82);
    shape.lineTo(0.45, 1.18);
    shape.lineTo(-0.6, 1.18);
    shape.lineTo(-1.25, 0.76);
    shape.lineTo(-2.12, 0.52);
    shape.closePath();
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.76,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.07,
    bevelThickness: 0.08,
  });
  geo.center();
  // Rotate so profile X axis aligns with Z (nose at -Z, tail at +Z) and extrusion depth aligns with X
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildWheelUnit(
  tireMat: THREE.Material,
  rimMat: THREE.Material,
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

  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  spinGroup.add(tireMesh);

  // Brake rotor & caliper (stays on steerGroup, doesn't spin caliper)
  const caliperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.14), caliperMat);
  caliperMesh.position.set(0, 0.05, isFront ? 0.14 : -0.14);
  steerGroup.add(caliperMesh);

  const rimMeshesByStyle: Record<RimStyle, THREE.Object3D[]> = {
    'multi-spoke': [],
    'deep-dish': [],
    'aero-disc': [],
  };

  // Style 1: Multi-spoke
  const multiGroup = new THREE.Group();
  const hub1 = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.29, 16), rimMat);
  hub1.rotation.z = Math.PI / 2;
  multiGroup.add(hub1);
  for (let s = 0; s < 5; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.44, 0.045), rimMat);
    spoke.rotation.x = (s * Math.PI) / 5;
    multiGroup.add(spoke);
  }
  spinGroup.add(multiGroup);
  rimMeshesByStyle['multi-spoke'].push(multiGroup);

  // Style 2: Deep dish
  const dishGroup = new THREE.Group();
  const dishRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.04, 10, 20), rimMat);
  dishRing.rotation.y = Math.PI / 2;
  dishGroup.add(dishRing);
  const dishCore = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.26, 14), rimMat);
  dishCore.rotation.z = Math.PI / 2;
  dishGroup.add(dishCore);
  spinGroup.add(dishGroup);
  rimMeshesByStyle['deep-dish'].push(dishGroup);

  // Style 3: Aero turbofan disc
  const aeroGroup = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.3, 20), rimMat);
  disc.rotation.z = Math.PI / 2;
  aeroGroup.add(disc);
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
    metalness: customization.finish === 'matte' ? 0.25 : 0.78,
    roughness: customization.finish === 'matte' ? 0.62 : 0.22,
    clearcoat: customization.finish === 'matte' ? 0.1 : 1.0,
    clearcoatRoughness: 0.08,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    roughness: 0.52,
    metalness: 0.45,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x101824,
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 1.0,
    transmission: options.isSoftwareGl ? 0 : 0.45,
    transparent: true,
    opacity: options.isSoftwareGl ? 0.72 : 0.9,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.85,
    metalness: 0.08,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(customization.rimColor),
    metalness: 0.88,
    roughness: 0.24,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.35,
    metalness: 0.4,
  });

  const lightTintHex =
    LIGHT_TINTS.find((l) => l.id === customization.lightTint)?.hex ?? '#f8fafc';

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(lightTintHex),
    emissive: new THREE.Color(lightTintHex),
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });

  const taillightMaterial = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  const underglowMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(lightTintHex),
    transparent: true,
    opacity: 0.65,
  });

  // 1. Primary sculpted body silhouette (ExtrudeGeometry)
  const bodyGeo = createBodyProfileGeometry(spec.archetype);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMaterial);
  bodyMesh.position.y = 0.62;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  chassisGroup.add(bodyMesh);

  // 2. Cabin glass canopy
  const canopyGeo = new THREE.BoxGeometry(1.44, 0.38, 1.55);
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMaterial);
  canopyMesh.position.set(0, spec.archetype === 'hyper' ? 0.88 : 0.96, 0.12);
  chassisGroup.add(canopyMesh);

  // 3. Carbon front splitter & side skirts
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.08, 0.42), carbonMat);
  splitter.position.set(0, 0.22, -2.06);
  splitter.castShadow = true;
  chassisGroup.add(splitter);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.14, 0.36), carbonMat);
  diffuser.position.set(0, 0.26, 2.04);
  chassisGroup.add(diffuser);

  const leftSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 2.5), carbonMat);
  leftSkirt.position.set(-0.96, 0.22, 0);
  const rightSkirt = leftSkirt.clone();
  rightSkirt.position.x = 0.96;
  chassisGroup.add(leftSkirt, rightSkirt);

  // 4. Headlights & Taillights
  const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.12), headlightMaterial);
  hlLeft.position.set(-0.62, 0.56, -2.14);
  const hlRight = hlLeft.clone();
  hlRight.position.x = 0.62;
  chassisGroup.add(hlLeft, hlRight);

  const tlBar = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.09, 0.1), taillightMaterial);
  tlBar.position.set(0, 0.66, 2.13);
  chassisGroup.add(tlBar);

  // 5. Twin Exhausts & Nitrous Flame Cones
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
  });
  const flameCones: THREE.Mesh[] = [];
  for (const exX of [-0.42, 0.42]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.22, 12), rimMaterial);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(exX, 0.27, 2.18);
    chassisGroup.add(pipe);

    const coneGeo = new THREE.ConeGeometry(0.08, 0.72, 10);
    coneGeo.rotateX(Math.PI / 2);
    const cone = new THREE.Mesh(coneGeo, flameMat);
    cone.position.set(exX, 0.27, 2.6);
    cone.visible = false;
    chassisGroup.add(cone);
    flameCones.push(cone);
  }

  // 6. Underglow strip
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.2), underglowMaterial);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(0, 0.06, 0);
  chassisGroup.add(underglow);

  // 7. Three Spoiler Variants (toggled by customization.spoiler)
  const stockSpoiler = new THREE.Group();
  const lip = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.07, 0.22), carbonMat);
  lip.position.set(0, 0.84, 1.98);
  stockSpoiler.add(lip);

  const gtWing = new THREE.Group();
  const gtBlade = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.06, 0.34), carbonMat);
  gtBlade.position.set(0, 1.12, 1.92);
  gtBlade.castShadow = true;
  const gtStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.16), carbonMat);
  gtStrutL.position.set(-0.55, 0.95, 1.92);
  const gtStrutR = gtStrutL.clone();
  gtStrutR.position.x = 0.55;
  const gtEndL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.38), bodyMaterial);
  gtEndL.position.set(-0.94, 1.12, 1.92);
  const gtEndR = gtEndL.clone();
  gtEndR.position.x = 0.94;
  gtWing.add(gtBlade, gtStrutL, gtStrutR, gtEndL, gtEndR);

  const twinAero = new THREE.Group();
  const mainPlane = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.06, 0.38), carbonMat);
  mainPlane.position.set(0, 1.2, 1.95);
  mainPlane.castShadow = true;
  const subPlane = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 0.24), carbonMat);
  subPlane.position.set(0, 1.03, 1.88);
  const taStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.2), carbonMat);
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

  // 8. Four Articulated Wheels (Front Steerable + Spin)
  const frontWheels: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];
  const rimMeshesByStyle: Record<RimStyle, THREE.Object3D[]> = {
    'multi-spoke': [],
    'deep-dish': [],
    'aero-disc': [],
  };

  const wheelPositions: Array<{ x: number; z: number; front: boolean }> = [
    { x: -0.92, z: -1.35, front: true },
    { x: 0.92, z: -1.35, front: true },
    { x: -0.94, z: 1.32, front: false },
    { x: 0.94, z: 1.32, front: false },
  ];

  for (const wp of wheelPositions) {
    const unit = buildWheelUnit(tireMat, rimMaterial, caliperMat, wp.front);
    unit.steerGroup.position.set(wp.x, 0.36, wp.z);
    if (wp.x < 0) unit.spinGroup.scale.x = -1;
    root.add(unit.steerGroup);
    if (wp.front) frontWheels.push(unit.steerGroup);
    wheelSpinGroups.push(unit.spinGroup);
    for (const style of ['multi-spoke', 'deep-dish', 'aero-disc'] as RimStyle[]) {
      rimMeshesByStyle[style].push(...unit.rimMeshesByStyle[style]);
    }
  }

  // 9. Contact shadow disc grounded at bottom-center
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.7, 5.1),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // 10. Optional forward SpotLight for player headlights at dusk/night
  let headlightSpot: THREE.SpotLight | null = null;
  if (options.enableSpotLight && !options.isSoftwareGl) {
    headlightSpot = new THREE.SpotLight(new THREE.Color(lightTintHex), 0, 95, Math.PI / 5.5, 0.55, 1.3);
    headlightSpot.position.set(0, 0.85, -2.0);
    headlightSpot.target.position.set(0, 0.1, -28);
    chassisGroup.add(headlightSpot);
    chassisGroup.add(headlightSpot.target);
  }

  const rig: CarVisualRig = {
    root,
    chassisGroup,
    bodyMeshes: [bodyMesh, gtEndL, gtEndR],
    bodyMaterial,
    glassMaterial,
    rimMaterial,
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
    customization.finish === 'matte' ? 0.65 : customization.finish === 'pearl' ? 0.16 : 0.22;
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

  // Toggle spoiler group visibility
  (Object.keys(rig.spoilerGroups) as SpoilerStyle[]).forEach((style) => {
    rig.spoilerGroups[style].visible = style === customization.spoiler;
  });

  // Toggle rim style visibility
  (Object.keys(rig.rimMeshesByStyle) as RimStyle[]).forEach((style) => {
    rig.rimMeshesByStyle[style].forEach((obj) => {
      obj.visible = style === customization.rimStyle;
    });
  });
}

export function buildTrafficVehicle(
  kind: 'sedan' | 'suv' | 'van',
  colorHex: string,
  nightFactor = 0.5
): THREE.Group {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.35,
    metalness: 0.45,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.15,
    metalness: 0.8,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#fefce8',
    emissive: '#fef3c7',
    emissiveIntensity: nightFactor > 0.25 ? 3.2 : 1.5,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 2.2,
  });

  const bodyW = kind === 'van' ? 2.05 : kind === 'suv' ? 1.95 : 1.84;
  const bodyL = kind === 'van' ? 4.9 : kind === 'suv' ? 4.5 : 4.35;
  const lowerH = kind === 'van' ? 1.45 : kind === 'suv' ? 0.78 : 0.62;
  const lowerGeo = new THREE.BoxGeometry(bodyW, lowerH, bodyL);
  const lower = new THREE.Mesh(lowerGeo, bodyMat);
  lower.position.y = 0.36 + lowerH * 0.5;
  root.add(lower);

  if (kind !== 'van') {
    const cabinW = bodyW * 0.84;
    const cabinH = kind === 'suv' ? 0.64 : 0.52;
    const cabinL = kind === 'suv' ? 2.65 : 2.1;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, cabinL), glassMat);
    cabin.position.set(0, 0.36 + lowerH + cabinH * 0.48, kind === 'suv' ? 0.2 : 0.18);
    root.add(cabin);
  } else {
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.86, 0.56, 0.14), glassMat);
    windshield.position.set(0, 1.38, -bodyL * 0.5 + 0.05);
    root.add(windshield);
  }

  // Headlights (-Z) & Taillights (+Z)
  const lightGeo = new THREE.BoxGeometry(0.36, 0.16, 0.08);
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(lightGeo, headMat);
    hl.position.set(sx * (bodyW * 0.34), 0.68, -bodyL * 0.5 - 0.01);
    root.add(hl);

    const tl = new THREE.Mesh(lightGeo, tailMat);
    tl.position.set(sx * (bodyW * 0.34), 0.72, bodyL * 0.5 + 0.01);
    root.add(tl);
  }

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wx = bodyW * 0.48;
  const wz = bodyL * 0.31;
  for (const [x, z] of [
    [-wx, -wz],
    [wx, -wz],
    [-wx, wz],
    [wx, wz],
  ]) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(x, 0.35, z);
    root.add(w);
  }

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


