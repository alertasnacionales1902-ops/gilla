import * as THREE from 'three';

export interface ProceduralTextureSet {
  gillaGreenFur: THREE.CanvasTexture;
  gillaGreenBump: THREE.CanvasTexture;
  gillaGreyFur: THREE.CanvasTexture;
  gillaGreyBump: THREE.CanvasTexture;
  grassAlbedo: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  treeBark: THREE.CanvasTexture;
  treeBarkBump: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  climbRock: THREE.CanvasTexture;
  rampStripe: THREE.CanvasTexture;
  bounceTop: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  coconutTex: THREE.CanvasTexture;
  leafCanopy: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function makeFurPair(
  baseRgb: [number, number, number],
  darkRgb: [number, number, number],
  lightRgb: [number, number, number],
  seed: number,
  anisotropy: number,
): { albedo: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const rand = seededRand(seed);

  cCtx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  // Soft mottled under-patches matching Gilla's iconic plush fur
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 20;
    const useLight = rand() > 0.48;
    const col = useLight ? lightRgb : darkRgb;
    const grad = cCtx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${0.18 + rand() * 0.2})`);
    grad.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    cCtx.fillStyle = grad;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Fine fur strands layered diagonally & downward
  for (let i = 0; i < 5200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 8;
    const ang = Math.PI * 0.5 + (rand() - 0.5) * 1.1;
    const useLight = rand() > 0.5;
    const col = useLight ? lightRgb : darkRgb;
    const alpha = 0.22 + rand() * 0.35;

    cCtx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`;
    cCtx.lineWidth = 0.9 + rand() * 1.2;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    cCtx.stroke();

    const bv = useLight ? 180 + Math.floor(rand() * 55) : 55 + Math.floor(rand() * 65);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.42)`;
    bCtx.lineWidth = 1.1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  return {
    albedo: configureTexture(colorCanvas, true, anisotropy, 1, 1),
    bump: configureTexture(bumpCanvas, false, anisotropy, 1, 1),
  };
}

function makeGrassPair(anisotropy: number) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;

  const rand = seededRand(77);
  ctx.fillStyle = '#5fa141';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Broad stylized meadow patches
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 52;
    const pick = rand();
    const color =
      pick < 0.35
        ? 'rgba(116,178,66,0.28)'
        : pick < 0.7
          ? 'rgba(72,136,52,0.26)'
          : 'rgba(143,190,74,0.2)';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(95,161,65,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized grass blades & clover specks
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const h = 4 + rand() * 9;
    const dx = (rand() - 0.5) * 4;
    const shade = rand();
    ctx.strokeStyle =
      shade < 0.33
        ? 'rgba(62,118,42,0.55)'
        : shade < 0.75
          ? 'rgba(118,184,72,0.55)'
          : 'rgba(162,208,92,0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y - h);
    ctx.stroke();

    const bv = Math.floor(110 + shade * 110);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bCtx.lineWidth = 1.3;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + dx, y - h);
    bCtx.stroke();
  }

  // Subtle wildflower dots
  for (let i = 0; i < 38; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.4 ? 'rgba(255,244,196,0.75)' : 'rgba(255,212,96,0.75)';
    ctx.beginPath();
    ctx.arc(x, y, 2 + rand() * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    albedo: configureTexture(c, true, anisotropy, 18, 18),
    bump: configureTexture(b, false, anisotropy, 18, 18),
  };
}

function makeWoodPlankPair(anisotropy: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;

  const rand = seededRand(121);
  const planks = 4;
  const ph = size / planks;

  for (let p = 0; p < planks; p++) {
    const y = p * ph;
    const tint = Math.floor((rand() - 0.5) * 20);
    ctx.fillStyle = `rgb(${156 + tint},${110 + tint},${68 + Math.floor(tint * 0.6)})`;
    ctx.fillRect(0, y, size, ph);

    bCtx.fillStyle = 'rgb(145,145,145)';
    bCtx.fillRect(0, y, size, ph);

    // Grain streaks
    for (let i = 0; i < 95; i++) {
      const gy = y + 2 + rand() * (ph - 4);
      const dark = rand() > 0.42;
      ctx.strokeStyle = dark ? 'rgba(92,58,32,0.28)' : 'rgba(204,158,108,0.22)';
      ctx.lineWidth = 1 + rand() * 1.6;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(
        size * 0.33,
        gy + (rand() - 0.5) * 4,
        size * 0.66,
        gy + (rand() - 0.5) * 4,
        size,
        gy,
      );
      ctx.stroke();

      bCtx.strokeStyle = dark ? 'rgba(95,95,95,0.35)' : 'rgba(175,175,175,0.3)';
      bCtx.lineWidth = 1;
      bCtx.beginPath();
      bCtx.moveTo(0, gy);
      bCtx.lineTo(size, gy);
      bCtx.stroke();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(54,32,16,0.85)';
    ctx.fillRect(0, y, size, 3);
    bCtx.fillStyle = 'rgb(20,20,20)';
    bCtx.fillRect(0, y, size, 3);

    // Subtle nail heads
    for (const nx of [14, size - 14]) {
      ctx.fillStyle = '#4e3f35';
      ctx.beginPath();
      ctx.arc(nx, y + ph * 0.3, 2.2, 0, Math.PI * 2);
      ctx.arc(nx, y + ph * 0.72, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    albedo: configureTexture(c, true, anisotropy, 2, 2),
    bump: configureTexture(b, false, anisotropy, 2, 2),
  };
}

function makeBarkPair(anisotropy: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;

  const rand = seededRand(309);
  ctx.fillStyle = '#6c4932';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 480; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 4 + rand() * 14;
    const h = 24 + rand() * 68;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? 'rgba(66,40,24,0.48)' : 'rgba(138,96,64,0.38)';
    ctx.fillRect(x, y, w, h);
    bCtx.fillStyle = dark ? 'rgba(40,40,40,0.55)' : 'rgba(205,205,205,0.45)';
    bCtx.fillRect(x, y, w, h);
  }

  // Soft mossy flecks near crevices
  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = 'rgba(84,126,56,0.22)';
    ctx.beginPath();
    ctx.arc(x, y, 4 + rand() * 10, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    albedo: configureTexture(c, true, anisotropy, 2, 4),
    bump: configureTexture(b, false, anisotropy, 2, 4),
  };
}

function makeStonePair(anisotropy: number, climbTint = false) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;

  const rand = seededRand(climbTint ? 808 : 505);
  ctx.fillStyle = climbTint ? '#6f7e86' : '#85867d';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Faceted stylized stone blocks
  for (let i = 0; i < 260; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 34;
    const light = rand() > 0.5;
    if (climbTint) {
      ctx.fillStyle = light ? 'rgba(154,174,186,0.28)' : 'rgba(66,78,86,0.34)';
    } else {
      ctx.fillStyle = light ? 'rgba(166,166,154,0.28)' : 'rgba(84,86,78,0.34)';
    }
    ctx.beginPath();
    ctx.moveTo(x - r, y - r * 0.4);
    ctx.lineTo(x + r * 0.4, y - r * 0.8);
    ctx.lineTo(x + r, y + r * 0.3);
    ctx.lineTo(x - r * 0.3, y + r * 0.8);
    ctx.closePath();
    ctx.fill();

    const bv = light ? 185 : 65;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fill();
  }

  // Painted grip marks / chalk scuffs on climbable walls
  if (climbTint) {
    for (let y = 26; y < size; y += 52) {
      ctx.fillStyle = 'rgba(232,240,242,0.16)';
      ctx.fillRect(0, y, size, 6);
    }
    for (let i = 0; i < 36; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      ctx.fillStyle = 'rgba(238,246,248,0.35)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, 5 + rand() * 8, 3 + rand() * 4, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    albedo: configureTexture(c, true, anisotropy, 2, 2),
    bump: configureTexture(b, false, anisotropy, 2, 2),
  };
}

function makeRampStripe(anisotropy: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c88c4a';
  ctx.fillRect(0, 0, size, size);

  // Clean directional chevron stripes for clear parkour readability
  ctx.fillStyle = '#dfab65';
  for (let i = 0; i < 4; i++) {
    const y = i * 64;
    ctx.fillRect(0, y + 6, size, 24);
  }
  ctx.strokeStyle = 'rgba(80,48,20,0.45)';
  ctx.lineWidth = 4;
  for (let y = 0; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  // Subtle orange edge rails
  ctx.fillStyle = '#e07a34';
  ctx.fillRect(0, 0, 18, size);
  ctx.fillRect(size - 18, 0, 18, size);

  return configureTexture(c, true, anisotropy, 1, 2);
}

function makeBounceTop(anisotropy: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#df4f33';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#f8e6bd';
  ctx.beginPath();
  ctx.arc(cx, cy, 88, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#df4f33';
  ctx.beginPath();
  ctx.arc(cx, cy, 58, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f9c74f';
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, Math.PI * 2);
  ctx.fill();

  return configureTexture(c, true, anisotropy, 1, 1, THREE.ClampToEdgeWrapping);
}

function makeContactShadow() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(10, 18, 12, 0.58)');
  g.addColorStop(0.55, 'rgba(10, 18, 12, 0.25)');
  g.addColorStop(1, 'rgba(10, 18, 12, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCoconutTex(anisotropy: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(91);
  ctx.fillStyle = '#d98a36';
  ctx.fillRect(0, 0, size, size);

  // Sporty tropical stripe pattern so spin is super visible when slapped!
  ctx.fillStyle = '#f7ebd1';
  ctx.fillRect(0, 88, size, 80);
  ctx.fillStyle = '#38a63c';
  ctx.fillRect(0, 114, size, 28);

  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(92,48,16,${0.06 + rand() * 0.1})`;
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 2);
  }

  return configureTexture(c, true, anisotropy, 1, 1);
}

function makeLeafCanopyTex(anisotropy: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(44);
  ctx.fillStyle = '#3d8a35';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 380; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 18;
    const v = rand();
    ctx.fillStyle =
      v < 0.35
        ? 'rgba(38,94,34,0.65)'
        : v < 0.72
          ? 'rgba(72,152,52,0.6)'
          : 'rgba(116,192,68,0.5)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTexture(c, true, anisotropy, 2, 2);
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const aniso = renderer.capabilities.getMaxAnisotropy();

  // Exact Gilla palette sampled from reference image: vibrant fuzzy leaf green & soft neutral grey
  const greenFur = makeFurPair([58, 166, 38], [32, 112, 22], [96, 206, 62], 13, aniso);
  const greyFur = makeFurPair([156, 160, 162], [112, 118, 120], [198, 202, 204], 29, aniso);
  const grass = makeGrassPair(aniso);
  const wood = makeWoodPlankPair(aniso);
  const bark = makeBarkPair(aniso);
  const stone = makeStonePair(aniso, false);
  const climb = makeStonePair(aniso, true);
  const rampStripe = makeRampStripe(aniso);
  const bounceTop = makeBounceTop(aniso);
  const contactShadow = makeContactShadow();
  const coconutTex = makeCoconutTex(aniso);
  const leafCanopy = makeLeafCanopyTex(aniso);

  const all = [
    greenFur.albedo,
    greenFur.bump,
    greyFur.albedo,
    greyFur.bump,
    grass.albedo,
    grass.bump,
    wood.albedo,
    wood.bump,
    bark.albedo,
    bark.bump,
    stone.albedo,
    stone.bump,
    climb.albedo,
    climb.bump,
    rampStripe,
    bounceTop,
    contactShadow,
    coconutTex,
    leafCanopy,
  ];

  return {
    gillaGreenFur: greenFur.albedo,
    gillaGreenBump: greenFur.bump,
    gillaGreyFur: greyFur.albedo,
    gillaGreyBump: greyFur.bump,
    grassAlbedo: grass.albedo,
    grassBump: grass.bump,
    woodPlank: wood.albedo,
    woodBump: wood.bump,
    treeBark: bark.albedo,
    treeBarkBump: bark.bump,
    stoneWall: stone.albedo,
    stoneBump: stone.bump,
    climbRock: climb.albedo,
    rampStripe,
    bounceTop,
    contactShadow,
    coconutTex,
    leafCanopy,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
