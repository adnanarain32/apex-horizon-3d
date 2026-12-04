import * as THREE from 'three';

export type TrackTheme = 'harbor' | 'canyon' | 'alpine' | 'neon';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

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

  // Clean deep tarmac base (no noisy TV-static speckles)
  cCtx.fillStyle =
    theme === 'canyon'
      ? '#2d2927'
      : theme === 'alpine'
        ? '#252a33'
        : theme === 'neon'
          ? '#161a24'
          : '#212630';
  cCtx.fillRect(0, 0, size, size);

  // Fine subtle aggregate grain using gentle tonal variation (1px micro-texture)
  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const bright = rand() > 0.5;
    cCtx.fillStyle = bright ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    cCtx.fillRect(x, y, 1.4, 1.4);
  }

  // Realistic 4-lane highway rubber racing-line wear grooves
  const drawWearLane = (cx: number, width: number, alpha: number) => {
    const grad = cCtx.createLinearGradient(cx - width, 0, cx + width, 0);
    grad.addColorStop(0, 'rgba(6, 8, 12, 0)');
    grad.addColorStop(0.5, `rgba(6, 8, 12, ${alpha})`);
    grad.addColorStop(1, 'rgba(6, 8, 12, 0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(cx - width, 0, width * 2, size);
  };
  drawWearLane(82, 34, 0.24);
  drawWearLane(194, 34, 0.22);
  drawWearLane(318, 34, 0.22);
  drawWearLane(430, 34, 0.24);

  // Uniform subtle roughness map with smooth tire-track sheen variation
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);
  for (const cx of [82, 194, 318, 430]) {
    const rGrad = rCtx.createLinearGradient(cx - 28, 0, cx + 28, 0);
    rGrad.addColorStop(0, 'rgba(170, 170, 170, 0)');
    rGrad.addColorStop(0.5, 'rgba(142, 142, 142, 0.48)');
    rGrad.addColorStop(1, 'rgba(170, 170, 170, 0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(cx - 28, 0, 56, size);
  }

  // Fine asphalt micro-bump
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const g = 112 + Math.floor(rand() * 34);
    bCtx.fillStyle = `rgb(${g},${g},${g})`;
    bCtx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  // Crisp realistic highway solid shoulder lines (outer white + subtle inner amber edge on canyon/harbor)
  cCtx.fillStyle = '#e2e8f0';
  cCtx.fillRect(14, 0, 7, size);
  cCtx.fillRect(size - 21, 0, 7, size);

  cCtx.fillStyle =
    theme === 'canyon' || theme === 'harbor'
      ? 'rgba(245, 158, 11, 0.72)'
      : 'rgba(226, 232, 240, 0.35)';
  cCtx.fillRect(25, 0, 3, size);
  cCtx.fillRect(size - 28, 0, 3, size);

  // Authentic highway double center median line (amber on canyon/harbor, crisp white/amber on neon/alpine)
  if (theme === 'canyon' || theme === 'harbor') {
    cCtx.fillStyle = '#eab308';
    cCtx.fillRect(248, 0, 5, size);
    cCtx.fillRect(259, 0, 5, size);
  } else {
    cCtx.fillStyle = theme === 'neon' ? '#f59e0b' : '#e2e8f0';
    for (let y = 0; y < size; y += 64) {
      cCtx.fillRect(249, y + 6, 5, 42);
      cCtx.fillRect(258, y + 6, 5, 42);
    }
  }

  // Crisp 4-lane dashed white highway lane dividers
  cCtx.fillStyle = 'rgba(241, 245, 249, 0.78)';
  for (let y = 0; y < size; y += 64) {
    cCtx.fillRect(136, y + 10, 5, 32);
    cCtx.fillRect(371, y + 10, 5, 32);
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
    cCtx.fillStyle = '#8b4d2b';
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3200; i++) {
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(164, 96, 56, 0.28)' : 'rgba(84, 42, 22, 0.28)';
      cCtx.fillRect(rand() * size, rand() * size, 4 + rand() * 8, 3 + rand() * 5);
    }
  } else if (theme === 'alpine') {
    cCtx.fillStyle = '#c4d0dc';
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 160; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 18 + rand() * 44;
      cCtx.fillStyle = rand() > 0.35 ? 'rgba(241, 245, 249, 0.34)' : 'rgba(100, 116, 139, 0.16)';
      cCtx.beginPath();
      cCtx.ellipse(x, y, r * 1.5, r * 0.7, rand() * Math.PI, 0, Math.PI * 2);
      cCtx.fill();
    }
  } else if (theme === 'neon') {
    cCtx.fillStyle = '#0c111d';
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 1800; i++) {
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(30, 41, 59, 0.35)' : 'rgba(10, 14, 24, 0.4)';
      cCtx.fillRect(rand() * size, rand() * size, 4 + rand() * 6, 4 + rand() * 6);
    }
  } else {
    cCtx.fillStyle = '#1d2d35';
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2000; i++) {
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(34, 62, 54, 0.30)' : 'rgba(20, 34, 42, 0.32)';
      cCtx.fillRect(rand() * size, rand() * size, 4 + rand() * 7, 4 + rand() * 7);
    }
  }

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    const g = 108 + Math.floor(rand() * 42);
    bCtx.fillStyle = `rgb(${g},${g},${g})`;
    bCtx.fillRect(rand() * size, rand() * size, 2, 2);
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

  if (theme === 'alpine') {
    for (let y = 0; y < 256; y += 64) {
      ctx.fillStyle = (y / 64) % 2 === 0 ? '#dc2626' : '#e2e8f0';
      ctx.fillRect(0, y, 128, 64);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(0, y, 128, 2);
    }
  } else {
    const base1 = theme === 'canyon' ? '#63564c' : theme === 'neon' ? '#1e293b' : '#475569';
    const base2 = theme === 'canyon' ? '#52473e' : theme === 'neon' ? '#172030' : '#3e4c5e';
    const rumble = theme === 'neon' ? '#b45309' : '#d97706';

    for (let y = 0; y < 256; y += 64) {
      const even = (y / 64) % 2 === 0;
      ctx.fillStyle = even ? base1 : base2;
      ctx.fillRect(0, y, 128, 64);

      // Subtle milled highway rumble indent & amber warning edge tick
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(0, y, 128, 3);
      ctx.fillRect(10, y + 18, 24, 28);
      ctx.fillStyle = even ? rumble : 'rgba(226, 232, 240, 0.45)';
      ctx.fillRect(0, y + 6, 8, 52);
    }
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
  grad.addColorStop(0.50, '#475569');
  grad.addColorStop(0.72, '#cbd5e1');
  grad.addColorStop(1, '#334155');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
  ctx.fillRect(0, 0, 3, 128);
  ctx.fillRect(128, 0, 3, 128);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(18, 54, 18, 12);
  ctx.fillRect(146, 54, 18, 12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createRockStrataTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rand = createRng(992);
  ctx.fillStyle = '#7c3f24';
  ctx.fillRect(0, 0, 256, 256);

  const bands = ['#8b4829', '#73371d', '#985231', '#652f19', '#834124'];
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = bands[Math.floor(rand() * bands.length)];
    ctx.fillRect(0, y, 256, 12 + rand() * 8);
  }
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,210,175,0.08)' : 'rgba(25,10,5,0.14)';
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
  // Sleek dark architectural glass curtain wall
  ctx.fillStyle = theme === 'neon' ? '#090e1a' : '#0f1724';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle vertical steel mullions & horizontal floor slabs
  ctx.fillStyle = '#182234';
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 4, 512);
  }
  for (let y = 0; y < 512; y += 24) {
    ctx.fillRect(0, y, 256, 7);
  }

  // Realistic sparse office windows (mostly subtle dark glass reflections, some warmly lit)
  for (let y = 9; y < 504; y += 24) {
    const floorLitChance = rand() > 0.45 ? 0.34 : 0.14;
    for (let x = 6; x < 246; x += 32) {
      const lit = rand() < floorLitChance;
      if (lit) {
        ctx.fillStyle =
          theme === 'neon'
            ? (rand() > 0.55 ? 'rgba(56, 189, 248, 0.78)' : rand() > 0.5 ? 'rgba(232, 121, 249, 0.72)' : 'rgba(254, 240, 138, 0.75)')
            : (rand() > 0.35 ? 'rgba(253, 230, 138, 0.72)' : 'rgba(125, 211, 252, 0.52)');
      } else {
        ctx.fillStyle = rand() > 0.5 ? '#152133' : '#111b2a';
      }
      ctx.fillRect(x, y, 22, 13);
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
