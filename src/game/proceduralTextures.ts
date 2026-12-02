import * as THREE from 'three';

export type TrackTheme = 'harbor' | 'canyon' | 'alpine' | 'neon';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Deterministic fast PRNG so textures always look crisp and reproducible
function createRng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createAsphaltTextures(theme: TrackTheme): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCanvas, cCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);
  const rand = createRng(theme === 'neon' ? 911 : theme === 'canyon' ? 733 : 421);

  // Base asphalt color
  cCtx.fillStyle =
    theme === 'canyon'
      ? '#2b2623'
      : theme === 'alpine'
        ? '#232933'
        : theme === 'neon'
          ? '#121622'
          : '#1c212b';
  cCtx.fillRect(0, 0, size, size);

  // Subtle rubber racing-line wear tracks in both lanes
  const drawWearLane = (cx: number, width: number, alpha: number) => {
    const grad = cCtx.createLinearGradient(cx - width, 0, cx + width, 0);
    grad.addColorStop(0, 'rgba(8, 10, 14, 0)');
    grad.addColorStop(0.5, `rgba(8, 10, 14, ${alpha})`);
    grad.addColorStop(1, 'rgba(8, 10, 14, 0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(cx - width, 0, width * 2, size);
  };
  drawWearLane(118, 36, 0.28);
  drawWearLane(178, 36, 0.25);
  drawWearLane(334, 36, 0.25);
  drawWearLane(394, 36, 0.28);

  // Base roughness & bump
  rCtx.fillStyle = '#d4d4d4'; // ~0.83 rough dry aggregate
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Smooth rubber tire grooves on roughness map so grazing sunlight catches tire tracks
  for (const cx of [118, 178, 334, 394]) {
    const rGrad = rCtx.createLinearGradient(cx - 28, 0, cx + 28, 0);
    rGrad.addColorStop(0, 'rgba(130, 130, 130, 0)');
    rGrad.addColorStop(0.5, 'rgba(130, 130, 130, 0.55)');
    rGrad.addColorStop(1, 'rgba(130, 130, 130, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(cx - 28, 0, 56, size);
  }

  // Subtle longitudinal dampness streaks (no harsh circular blotches on dry pavement)
  for (let p = 0; p < 6; p++) {
    const px = 64 + rand() * (size - 128);
    const py = rand() * size;
    const rx = 14 + rand() * 18;
    const ry = 70 + rand() * 90;
    for (const dy of [0, -size, size]) {
      const g = rCtx.createRadialGradient(px, py + dy, 4, px, py + dy, Math.max(rx, ry));
      g.addColorStop(0, 'rgba(110, 110, 110, 0.34)');
      g.addColorStop(0.65, 'rgba(135, 135, 135, 0.16)');
      g.addColorStop(1, 'rgba(180, 180, 180, 0)');
      rCtx.fillStyle = g;
      rCtx.beginPath();
      rCtx.ellipse(px, py + dy, rx, ry, 0, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  // Fine mineral aggregate speckles across albedo, roughness, bump
  for (let i = 0; i < 11000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 22 + Math.floor(rand() * 38);
    const s = rand() > 0.85 ? 2 : 1.3;
    cCtx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    cCtx.fillRect(x, y, s, s);

    const b = 96 + Math.floor(rand() * 68);
    bCtx.fillStyle = `rgb(${b},${b},${b})`;
    bCtx.fillRect(x, y, s, s);
  }

  // Hairline tar-sealed road seam cracks for highway realism
  cCtx.strokeStyle = 'rgba(10, 12, 16, 0.55)';
  cCtx.lineWidth = 1.4;
  for (let c = 0; c < 4; c++) {
    let cx = 60 + rand() * (size - 120);
    let cy = rand() * size;
    cCtx.beginPath();
    cCtx.moveTo(cx, cy);
    for (let step = 0; step < 6; step++) {
      cx += (rand() - 0.5) * 26;
      cy += 18 + rand() * 22;
      cCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
  }

  // Crisp shoulder lines + subtle wear breaks
  const edgeColor =
    theme === 'neon' ? '#e879f9' : theme === 'harbor' ? '#38bdf8' : '#f59e0b';
  cCtx.fillStyle = edgeColor;
  cCtx.fillRect(14, 0, 10, size);
  cCtx.fillRect(size - 24, 0, 10, size);

  // Inner edge micro-border
  cCtx.fillStyle = 'rgba(248, 250, 252, 0.25)';
  cCtx.fillRect(28, 0, 3, size);
  cCtx.fillRect(size - 31, 0, 3, size);

  // Dashed highway lane markings (two-lane double dashed or center yellow/white)
  cCtx.fillStyle = theme === 'canyon' ? '#fbbf24' : '#e2e8f0';
  for (let y = 0; y < size; y += 64) {
    cCtx.fillRect(252, y + 10, 8, 34);
  }
  // Faint secondary quarter-lane dashed guides
  cCtx.fillStyle = 'rgba(226, 232, 240, 0.28)';
  for (let y = 0; y < size; y += 64) {
    cCtx.fillRect(146, y + 14, 4, 24);
    cCtx.fillRect(362, y + 14, 4, 24);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap, bumpMap };
}

export function createTerrainTextures(theme: TrackTheme): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCanvas, cCtx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);
  const rand = createRng(theme === 'canyon' ? 123 : theme === 'alpine' ? 456 : 789);

  if (theme === 'canyon') {
    cCtx.fillStyle = '#7e4729';
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(154, 88, 52, 0.45)' : 'rgba(92, 46, 24, 0.42)';
      cCtx.fillRect(x, y, 3 + rand() * 8, 2 + rand() * 4);
    }
  } else if (theme === 'alpine') {
    cCtx.fillStyle = '#b9c6d4';
    cCtx.fillRect(0, 0, size, size);
    // Natural wind-swept snowdrifts & exposed dark alpine slate patches
    for (let i = 0; i < 120; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 16 + rand() * 42;
      cCtx.fillStyle = rand() > 0.3 ? 'rgba(232, 240, 248, 0.35)' : 'rgba(71, 85, 105, 0.25)';
      cCtx.beginPath();
      cCtx.ellipse(x, y, r * 1.4, r * 0.7, rand() * Math.PI, 0, Math.PI * 2);
      cCtx.fill();
    }
  } else if (theme === 'neon') {
    cCtx.fillStyle = '#0d1220';
    cCtx.fillRect(0, 0, size, size);
    cCtx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    cCtx.lineWidth = 2;
    for (let i = 0; i < size; i += 64) {
      cCtx.beginPath();
      cCtx.moveTo(i, 0);
      cCtx.lineTo(i, size);
      cCtx.stroke();
      cCtx.beginPath();
      cCtx.moveTo(0, i);
      cCtx.lineTo(size, i);
      cCtx.stroke();
    }
  } else {
    // Harbor coastal turf & concrete
    cCtx.fillStyle = '#1b2b34';
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(34, 62, 56, 0.38)' : 'rgba(20, 34, 44, 0.42)';
      cCtx.fillRect(rand() * size, rand() * size, 4 + rand() * 6, 4 + rand() * 6);
    }
  }

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5500; i++) {
    const g = 90 + Math.floor(rand() * 76);
    bCtx.fillStyle = `rgb(${g},${g},${g})`;
    bCtx.fillRect(rand() * size, rand() * size, 2.5, 2.5);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(36, 36);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(36, 36);

  return { map, bumpMap };
}

export function createCurbTexture(theme: TrackTheme): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  const c1 = theme === 'neon' ? '#d946ef' : theme === 'harbor' ? '#0ea5e9' : '#dc2626';
  const c2 = theme === 'neon' ? '#1e1b4b' : '#f1f5f9';

  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? c1 : c2;
    ctx.fillRect(0, y, 128, 64);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(0, y, 128, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createGuardrailTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#94a3b8');
  grad.addColorStop(0.28, '#cbd5e1');
  grad.addColorStop(0.48, '#475569');
  grad.addColorStop(0.68, '#cbd5e1');
  grad.addColorStop(1, '#334155');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Subtle vertical post seams & yellow/amber safety reflector stripe
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(0, 0, 4, 128);
  ctx.fillRect(128, 0, 4, 128);

  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(18, 52, 22, 16);
  ctx.fillRect(146, 52, 22, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createRockStrataTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rand = createRng(992);
  ctx.fillStyle = '#8b4528';
  ctx.fillRect(0, 0, 256, 256);

  const bands = ['#9a4f2d', '#7c3a1e', '#b46238', '#683018', '#a65731'];
  for (let y = 0; y < 256; y += 12) {
    ctx.fillStyle = bands[Math.floor(rand() * bands.length)];
    ctx.fillRect(0, y, 256, 10 + rand() * 6);
  }
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,210,175,0.12)' : 'rgba(25,10,5,0.18)';
    ctx.fillRect(rand() * 256, rand() * 256, 3, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createTowerFacadeTexture(theme: TrackTheme): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  const rand = createRng(theme === 'neon' ? 505 : 205);
  ctx.fillStyle = theme === 'neon' ? '#0b1020' : '#111927';
  ctx.fillRect(0, 0, 256, 512);

  // Horizontal concrete/steel floor spandrels
  for (let y = 0; y < 512; y += 22) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, y, 256, 5);
  }

  // Curtain wall windows with realistic warm & cool office lighting
  for (let y = 8; y < 504; y += 22) {
    const floorLitBias = rand();
    for (let x = 10; x < 246; x += 24) {
      const lit = rand() < (floorLitBias > 0.35 ? 0.65 : 0.25);
      if (lit) {
        ctx.fillStyle =
          theme === 'neon'
            ? (rand() > 0.45 ? '#38bdf8' : rand() > 0.5 ? '#f472b6' : '#fef08a')
            : (rand() > 0.35 ? '#fde68a' : '#7dd3fc');
      } else {
        ctx.fillStyle = '#1b2638';
      }
      ctx.fillRect(x, y, 16, 13);
      // Subtle glass reflection highlight at top of pane
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(x, y, 16, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createGantrySignTexture(title: string, subtitle: string, accentHex: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = accentHex;
  ctx.fillRect(20, 22, 12, 84);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 52, 48);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 22px sans-serif';
  ctx.fillText(subtitle, 52, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
