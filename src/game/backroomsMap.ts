import * as THREE from 'three';
import { BACKROOMS_OBJECT_SPECS, type MapVoteState } from './netTypes';
import type { ProceduralTextureSet } from './textures';
import type {
  BellProp,
  BouncePad,
  DynamicPropDef,
  MapColliderDef,
  SurfaceType,
} from './types';
import type { PlaygroundMap } from './map';
import { createVoteScreen, type VoteScreenHandle } from './voteScreen';

// ============================================================================
// THE BACKROOMS (LEVEL 0) — COMPLETE 14-ZONE GILLA RECONSTRUCTION (SCALED)
// Scaled Footprint: x ∈ [-88.3, 107.6] (~196m) × z ∈ [-115.9, 107.6] (~224m)
// Heights (SY=1.50, player ≈ 1.66m):
//   Low maze wings:  5.1m – 5.7m (~3.1 – 3.4 players tall)
//   Main halls:      6.3m – 7.2m (~3.8 – 4.3 players tall)
//   Atrium / Eco:    9.3m – 11.1m (~5.6 – 6.7 players tall)
//   Void Room:       y: -14..17.25m (massive abyss)
// ============================================================================

interface DoorOpening {
  /** Start coord along wall axis */
  min: number;
  /** End coord along wall axis */
  max: number;
  /** Opening height from baseY (defaults to wall height = full cut) */
  height?: number;
}

interface FlickerLightEntry {
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
  speed: number;
  mode: 'steady' | 'subtle' | 'dead' | 'unstable';
}

interface FlickerPanelEntry {
  index: number;
  baseColor: THREE.Color;
  phase: number;
  speed: number;
  mode: 'steady' | 'subtle' | 'dim' | 'dead' | 'unstable';
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES (Aged Yellow Wallpaper, Damp Carpet, Drop Ceiling)
// ============================================================================

function makeWallpaperTexture(
  variant: 'yellow' | 'brown' | 'dark' | 'void',
  seed = 1,
): THREE.CanvasTexture {
  const rng = mulberry32(seed);
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (variant === 'void') {
    // Tall olive-to-pitch-black gradient for Habitación del Vacío
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#070804');
    grad.addColorStop(0.28, '#282612');
    grad.addColorStop(0.55, '#686234');
    grad.addColorStop(0.75, '#474322');
    grad.addColorStop(0.88, '#16150a');
    grad.addColorStop(1.0, '#050504');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical peeling plaster & damp streaks
    for (let i = 0; i < 42; i++) {
      const px = rng() * w;
      const py = rng() * h;
      const pw = 6 + rng() * 26;
      const ph = 18 + rng() * 90;
      ctx.fillStyle = rng() > 0.45 ? 'rgba(18,16,8,0.38)' : 'rgba(148,140,86,0.12)';
      ctx.fillRect(px, py, pw, ph);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  const baseHex =
    variant === 'brown' ? '#7b6c46' : variant === 'dark' ? '#6d6938' : '#a99f57';
  const stripeHex =
    variant === 'brown' ? 'rgba(62,50,26,0.28)' : variant === 'dark' ? 'rgba(42,40,18,0.32)' : 'rgba(112,102,42,0.28)';
  const chevHex =
    variant === 'brown' ? 'rgba(92,76,42,0.2)' : variant === 'dark' ? 'rgba(78,74,34,0.2)' : 'rgba(134,126,56,0.22)';

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical aged mono-wallpaper stripes
  const stripeStep = 32;
  for (let x = 0; x < w; x += stripeStep) {
    ctx.fillStyle = stripeHex;
    ctx.fillRect(x, 0, 12, h);
    ctx.fillStyle = 'rgba(232,224,158,0.06)';
    ctx.fillRect(x + 12, 0, 4, h);
    // Faint Level 0 geometric diamond/chevron pattern
    ctx.fillStyle = chevHex;
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(x + 22, y + 6);
      ctx.lineTo(x + 27, y + 16);
      ctx.lineTo(x + 22, y + 26);
      ctx.lineTo(x + 17, y + 16);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Imperfections: moisture stains, peeling flecks, yellowing blotches
  for (let i = 0; i < 64; i++) {
    const bx = rng() * w;
    const by = rng() * h;
    const br = 12 + rng() * 58;
    const rg = ctx.createRadialGradient(bx, by, 2, bx, by, br);
    const dark = rng() > 0.35;
    rg.addColorStop(0, dark ? 'rgba(54,48,18,0.16)' : 'rgba(218,210,138,0.11)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(bx - br, by - br, br * 2, br * 2);
  }

  // Fine paper fiber grain
  for (let i = 0; i < 1600; i++) {
    const gx = rng() * w;
    const gy = rng() * h;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(40,36,14,0.09)' : 'rgba(240,234,170,0.06)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Vertical AO darkening top & bottom for realistic wall grounding
  const aoTop = ctx.createLinearGradient(0, 0, 0, h * 0.2);
  aoTop.addColorStop(0, 'rgba(20,18,8,0.34)');
  aoTop.addColorStop(1, 'rgba(20,18,8,0)');
  ctx.fillStyle = aoTop;
  ctx.fillRect(0, 0, w, h * 0.2);

  const aoBot = ctx.createLinearGradient(0, h * 0.78, 0, h);
  aoBot.addColorStop(0, 'rgba(18,16,6,0)');
  aoBot.addColorStop(1, 'rgba(18,16,6,0.42)');
  ctx.fillStyle = aoBot;
  ctx.fillRect(0, h * 0.78, w, h * 0.22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeCarpetTexture(variant: 'yellow' | 'frosted' | 'damp', seed = 2): THREE.CanvasTexture {
  const rng = mulberry32(seed);
  const s = 512;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = variant === 'damp' ? '#6d6734' : variant === 'frosted' ? '#7b7540' : '#857d44';
  ctx.fillRect(0, 0, s, s);

  // Dense wool/nylon loop pile texture
  for (let i = 0; i < 6500; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const bright = rng() > 0.48;
    ctx.fillStyle = bright ? 'rgba(190,180,104,0.16)' : 'rgba(54,50,18,0.22)';
    ctx.fillRect(x, y, 2 + rng() * 2, 2 + rng() * 2);
  }

  // Subtle damp/worn blotches
  for (let i = 0; i < 38; i++) {
    const bx = rng() * s;
    const by = rng() * s;
    const br = 24 + rng() * 72;
    const g = ctx.createRadialGradient(bx, by, 4, bx, by, br);
    if (variant === 'damp' && rng() > 0.35) {
      g.addColorStop(0, 'rgba(38,35,14,0.38)');
    } else {
      g.addColorStop(0, rng() > 0.4 ? 'rgba(52,48,18,0.24)' : 'rgba(155,146,82,0.14)');
    }
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(bx - br, by - br, br * 2, br * 2);
  }

  // Faint winter frost dusting matching GILLA screenshots
  if (variant === 'frosted') {
    for (let i = 0; i < 20; i++) {
      const fx = rng() * s;
      const fy = rng() * s;
      const fr = 14 + rng() * 44;
      const g = ctx.createRadialGradient(fx, fy, 1, fx, fy, fr);
      g.addColorStop(0, 'rgba(225,232,238,0.26)');
      g.addColorStop(1, 'rgba(225,232,238,0)');
      ctx.fillStyle = g;
      ctx.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeDropCeilingTexture(seed = 3): THREE.CanvasTexture {
  const rng = mulberry32(seed);
  const s = 512;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c5bc8a';
  ctx.fillRect(0, 0, s, s);

  const tiles = 4;
  const ts = s / tiles;

  // Water stains & subtle per-tile age variation
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const shade = Math.floor((rng() - 0.5) * 18);
      ctx.fillStyle = `rgb(${196 + shade}, ${188 + shade}, ${136 + Math.floor(shade * 0.7)})`;
      ctx.fillRect(tx * ts + 4, ty * ts + 4, ts - 8, ts - 8);
      if (rng() > 0.65) {
        const g = ctx.createRadialGradient(
          tx * ts + ts * (0.25 + rng() * 0.5),
          ty * ts + ts * (0.25 + rng() * 0.5),
          4,
          tx * ts + ts * 0.5,
          ty * ts + ts * 0.5,
          ts * 0.55,
        );
        g.addColorStop(0, 'rgba(116,96,48,0.22)');
        g.addColorStop(1, 'rgba(116,96,48,0)');
        ctx.fillStyle = g;
        ctx.fillRect(tx * ts + 4, ty * ts + 4, ts - 8, ts - 8);
      }
    }
  }

  // Acoustic speckles
  for (let i = 0; i < 3200; i++) {
    const x = rng() * s;
    const y = rng() * s;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(65,60,34,0.16)' : 'rgba(244,240,210,0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  // T-bar grid lines
  ctx.strokeStyle = '#6f6a48';
  ctx.lineWidth = 5;
  for (let i = 0; i <= tiles; i++) {
    ctx.beginPath();
    ctx.moveTo(i * ts, 0);
    ctx.lineTo(i * ts, s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * ts);
    ctx.lineTo(s, i * ts);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeStarCrackTexture(): THREE.CanvasTexture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, s, s);

  ctx.strokeStyle = '#12100a';
  ctx.lineCap = 'round';
  const cx = s / 2;
  const cy = s / 2;
  const branches = 9;
  for (let i = 0; i < branches; i++) {
    const ang = (i / branches) * Math.PI * 2 + (i % 2) * 0.25;
    let x = cx;
    let y = cy;
    ctx.lineWidth = 5 - (i % 3) * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 5; step++) {
      const len = 18 + (step % 2) * 10;
      x += Math.cos(ang + Math.sin(step * 2.1 + i) * 0.28) * len;
      y += Math.sin(ang + Math.sin(step * 2.1 + i) * 0.28) * len;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#0a0906';
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFrostPatchTexture(seed = 9): THREE.CanvasTexture {
  const rng = mulberry32(seed);
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, s, s);

  for (let i = 0; i < 16; i++) {
    const px = s * (0.28 + rng() * 0.44);
    const py = s * (0.28 + rng() * 0.44);
    const pr = 22 + rng() * 44;
    const g = ctx.createRadialGradient(px, py, 2, px, py, pr);
    g.addColorStop(0, 'rgba(232,240,248,0.58)');
    g.addColorStop(0.6, 'rgba(218,228,236,0.22)');
    g.addColorStop(1, 'rgba(218,228,236,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// MAIN BUILDER
// ============================================================================

export function buildBackroomsMap(_textures: ProceduralTextureSet): PlaygroundMap {
  const group = new THREE.Group();
  const colliders: MapColliderDef[] = [];
  const bouncePads: BouncePad[] = [];
  const bells: BellProp[] = [];
  const dynamicProps: DynamicPropDef[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];
  const voteScreens: VoteScreenHandle[] = [];
  const flickerLights: FlickerLightEntry[] = [];
  const flickerPanels: FlickerPanelEntry[] = [];
  const rng = mulberry32(20260700);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    extraTextures.push(t);
    return t;
  };

  // --- Shared Textures & Materials ---
  const wallTexYellow = trackTex(makeWallpaperTexture('yellow', 11));
  const wallTexBrown = trackTex(makeWallpaperTexture('brown', 22));
  const wallTexDark = trackTex(makeWallpaperTexture('dark', 33));
  const wallTexVoid = trackTex(makeWallpaperTexture('void', 44));
  const carpetTexMain = trackTex(makeCarpetTexture('yellow', 55));
  const carpetTexFrost = trackTex(makeCarpetTexture('frosted', 66));
  const carpetTexDamp = trackTex(makeCarpetTexture('damp', 77));
  const ceilingTex = trackTex(makeDropCeilingTexture(88));
  const crackTex = trackTex(makeStarCrackTexture());
  const frostTex = trackTex(makeFrostPatchTexture(99));

  const wallMatYellow = trackMat(
    new THREE.MeshStandardMaterial({ map: wallTexYellow, roughness: 0.92, metalness: 0.02 }),
  );
  const wallMatBrown = trackMat(
    new THREE.MeshStandardMaterial({ map: wallTexBrown, roughness: 0.9, metalness: 0.02 }),
  );
  const wallMatDark = trackMat(
    new THREE.MeshStandardMaterial({ map: wallTexDark, roughness: 0.94, metalness: 0.02 }),
  );
  const wallMatVoid = trackMat(
    new THREE.MeshStandardMaterial({ map: wallTexVoid, roughness: 0.96, metalness: 0.0 }),
  );

  // Clone material instances cleanly for different UV repeats via per-box UVs
  const makeBoxUV = (w: number, h: number, d: number, tileW = 4.2, tileH = 4.2) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      if (ny > 0.7) {
        uv.setXY(i, (px + w / 2) / tileW, (pz + d / 2) / tileW);
      } else if (nx > 0.7) {
        uv.setXY(i, (pz + d / 2) / tileW, (py + h / 2) / tileH);
      } else {
        uv.setXY(i, (px + w / 2) / tileW, (py + h / 2) / tileH);
      }
    }
    uv.needsUpdate = true;
    return trackGeo(g);
  };

  const baseboardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b4222, roughness: 0.78 }));
  const baseboardWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8d5c8, roughness: 0.65 }));
  const chairRailMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c532c, roughness: 0.76 }));
  const abyssMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x050504 }));
  const darkHoleMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0c0b07 }));

  // Furniture materials
  const sofaBrownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5a3e28, roughness: 0.88 }));
  const sofaWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8d4ca, roughness: 0.85 }));
  const tealChairMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x266d6a, roughness: 0.8 }));
  const purpleVelvetMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x582c6e, roughness: 0.86 }));
  const woodDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.76 }));
  const woodWarmMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7b5835, roughness: 0.74 }));
  const plywoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb19162, roughness: 0.86 }));
  const metalGreyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5a6063, roughness: 0.52, metalness: 0.55 }));
  const metalBlackMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.45, metalness: 0.65 }));
  const crtShellMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2d2c28, roughness: 0.62 }));
  const crtCyanGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xbdf8ff }));
  const monitorGreenGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x3cff55 }));
  const ropeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x15140e }));
  const frostPatchMat = trackMat(
    new THREE.MeshBasicMaterial({ map: frostTex, transparent: true, depthWrite: false, opacity: 0.72 }),
  );
  const crackMat = trackMat(
    new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, depthWrite: false }),
  );
  const carpetFloorMainMat = trackMat(
    new THREE.MeshStandardMaterial({ map: carpetTexMain, roughness: 0.96, metalness: 0.0 }),
  );
  const carpetFloorFrostMat = trackMat(
    new THREE.MeshStandardMaterial({ map: carpetTexFrost, roughness: 0.94, metalness: 0.0 }),
  );
  const carpetFloorDampMat = trackMat(
    new THREE.MeshStandardMaterial({ map: carpetTexDamp, roughness: 0.92, metalness: 0.03 }),
  );
  const ceilMat = trackMat(
    new THREE.MeshStandardMaterial({ map: ceilingTex, roughness: 0.92, metalness: 0.02 }),
  );
  const ceilDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ map: ceilingTex, color: 0x8b8562, roughness: 0.95 }),
  );

  // --- Global Architectural Scale Factors ---
  // Player height ≈ 1.66m (eyeHeight 1.44 + 0.22). SY=1.50 guarantees ≥5.1m (>3 players tall) everywhere!
  const SX = 1.38;
  const SZ = 1.38;
  const SY = 1.5;
  const scaleY = (y: number) => (y >= 0 ? y * SY : y);

  // --- Helper: Solid Box (Visual + BoxColliderDef) ---
  let colSeq = 0;
  const addBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    surface: SurfaceType = 'stone',
    tileScale = 4.6,
    collide = true,
    isVoidWall = false,
  ): THREE.Mesh => {
    const geo = isVoidWall
      ? trackGeo(new THREE.BoxGeometry(w, h, d))
      : makeBoxUV(w, h, d, tileScale, isVoidWall ? h : Math.max(4.4, tileScale));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    group.add(mesh);
    if (collide) {
      colliders.push({
        kind: 'box',
        id: `br_box_${colSeq++}`,
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minY: cy - h / 2,
        maxY: cy + h / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        surface,
      });
    }
    return mesh;
  };

  // Architectural box helper scaled by (SX, SY, SZ)
  const addArchBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    surface: SurfaceType = 'stone',
    tileScale = 4.6,
    collide = true,
    isVoidWall = false,
  ) =>
    addBox(
      cx * SX,
      cy * SY,
      cz * SZ,
      w * SX,
      h * SY,
      d * SZ,
      mat,
      surface,
      tileScale,
      collide,
      isVoidWall,
    );

  // --- Helper: Room Slab (Floor + Ceiling) ---
  const addSlab = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    y: number,
    thickness: number,
    mat: THREE.Material,
    surface: SurfaceType = 'grass',
    tileScale = 4.4,
    collide = true,
  ) => {
    const sx0 = x0 * SX;
    const sx1 = x1 * SX;
    const sz0 = z0 * SZ;
    const sz1 = z1 * SZ;
    const w = sx1 - sx0;
    const d = sz1 - sz0;
    const cx = (sx0 + sx1) / 2;
    const cz = (sz0 + sz1) / 2;
    return addBox(cx, y, cz, w, thickness, d, mat, surface, tileScale, collide);
  };

  const addFloor = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    topY = 0,
    variant: 'main' | 'frost' | 'damp' | 'abyss' = 'main',
  ) => {
    const mat =
      variant === 'abyss'
        ? abyssMat
        : variant === 'frost'
          ? carpetFloorFrostMat
          : variant === 'damp'
            ? carpetFloorDampMat
            : carpetFloorMainMat;
    addSlab(x0, x1, z0, z1, topY - 0.25, 0.5, mat, 'grass', 4.6, variant !== 'abyss');
  };

  const addCeiling = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    bottomY: number,
    dark = false,
    collide = true,
  ) => {
    addSlab(x0, x1, z0, z1, scaleY(bottomY) + 0.25, 0.5, dark ? ceilDarkMat : ceilMat, 'stone', 4.4, collide);
  };

  // --- Helpers: Walls with Guaranteed Doorway Openings + Lintels ---
  const WT = 0.58;

  const addWallZ = (
    x: number,
    z0: number,
    z1: number,
    baseY: number,
    height: number,
    mat: THREE.Material,
    openings: DoorOpening[] = [],
    baseboard: 'brown' | 'white' | 'none' = 'brown',
    isVoidWall = false,
  ) => {
    const sx = x * SX;
    const sz0 = z0 * SZ;
    const sz1 = z1 * SZ;
    const sBaseY = baseY < 0 ? baseY : baseY * SY;
    const topY = (baseY + height) * SY;
    const sH = topY - sBaseY;
    const sorted = [...openings]
      .map((op) => ({
        min: op.min * SZ,
        max: op.max * SZ,
        height: op.height !== undefined ? (baseY < 0 ? Math.abs(baseY) + (op.height + baseY) * SY : op.height * SY) : sH,
      }))
      .sort((a, b) => a.min - b.min);
    let cursor = sz0;
    for (const op of sorted) {
      if (op.min > cursor + 0.02) {
        const len = op.min - cursor;
        const cz = (cursor + op.min) / 2;
        addBox(sx, sBaseY + sH / 2, cz, WT, sH, len, mat, 'stone', 4.6, true, isVoidWall);
        if (baseboard !== 'none' && !isVoidWall) {
          const bbMat = baseboard === 'white' ? baseboardWhiteMat : baseboardMat;
          addBox(sx, sBaseY + 0.11, cz, WT + 0.06, 0.22, len, bbMat, 'wood', 4, false);
        }
      }
      const oh = op.height;
      if (oh < sH - 0.05) {
        const lintelH = sH - oh;
        const len = op.max - op.min;
        const cz = (op.min + op.max) / 2;
        addBox(sx, sBaseY + oh + lintelH / 2, cz, WT, lintelH, len, mat, 'stone', 4.6, true, isVoidWall);
      }
      cursor = op.max;
    }
    if (sz1 > cursor + 0.02) {
      const len = sz1 - cursor;
      const cz = (cursor + sz1) / 2;
      addBox(sx, sBaseY + sH / 2, cz, WT, sH, len, mat, 'stone', 4.6, true, isVoidWall);
      if (baseboard !== 'none' && !isVoidWall) {
        const bbMat = baseboard === 'white' ? baseboardWhiteMat : baseboardMat;
        addBox(sx, sBaseY + 0.11, cz, WT + 0.06, 0.22, len, bbMat, 'wood', 4, false);
      }
    }
  };

  const addWallX = (
    z: number,
    x0: number,
    x1: number,
    baseY: number,
    height: number,
    mat: THREE.Material,
    openings: DoorOpening[] = [],
    baseboard: 'brown' | 'white' | 'none' = 'brown',
    isVoidWall = false,
  ) => {
    const sz = z * SZ;
    const sx0 = x0 * SX;
    const sx1 = x1 * SX;
    const sBaseY = baseY < 0 ? baseY : baseY * SY;
    const topY = (baseY + height) * SY;
    const sH = topY - sBaseY;
    const sorted = [...openings]
      .map((op) => ({
        min: op.min * SX,
        max: op.max * SX,
        height: op.height !== undefined ? (baseY < 0 ? Math.abs(baseY) + (op.height + baseY) * SY : op.height * SY) : sH,
      }))
      .sort((a, b) => a.min - b.min);
    let cursor = sx0;
    for (const op of sorted) {
      if (op.min > cursor + 0.02) {
        const len = op.min - cursor;
        const cx = (cursor + op.min) / 2;
        addBox(cx, sBaseY + sH / 2, sz, len, sH, WT, mat, 'stone', 4.6, true, isVoidWall);
        if (baseboard !== 'none' && !isVoidWall) {
          const bbMat = baseboard === 'white' ? baseboardWhiteMat : baseboardMat;
          addBox(cx, sBaseY + 0.11, sz, len, 0.22, WT + 0.06, bbMat, 'wood', 4, false);
        }
      }
      const oh = op.height;
      if (oh < sH - 0.05) {
        const lintelH = sH - oh;
        const len = op.max - op.min;
        const cx = (op.min + op.max) / 2;
        addBox(cx, sBaseY + oh + lintelH / 2, sz, len, lintelH, WT, mat, 'stone', 4.6, true, isVoidWall);
      }
      cursor = op.max;
    }
    if (sx1 > cursor + 0.02) {
      const len = sx1 - cursor;
      const cx = (cursor + sx1) / 2;
      addBox(cx, sBaseY + sH / 2, sz, len, sH, WT, mat, 'stone', 4.6, true, isVoidWall);
      if (baseboard !== 'none' && !isVoidWall) {
        const bbMat = baseboard === 'white' ? baseboardWhiteMat : baseboardMat;
        addBox(cx, sBaseY + 0.11, sz, len, 0.22, WT + 0.06, bbMat, 'wood', 4, false);
      }
    }
  };

  // --- Helper: Pillar with Baseboard ---
  const addPillar = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    height: number,
    baseY = 0,
    mat: THREE.Material = wallMatYellow,
  ) => {
    const sH = height * SY;
    const sW = w * 1.18;
    const sD = d * 1.18;
    addBox(cx * SX, baseY + sH / 2, cz * SZ, sW, sH, sD, mat, 'stone', 4.2, true);
    addBox(cx * SX, baseY + 0.11, cz * SZ, sW + 0.08, 0.22, sD + 0.08, baseboardMat, 'wood', 3.0, false);
  };

  // --- Helper: Frost Decal Patch on Carpet ---
  const addFrost = (x: number, z: number, sx: number, sz: number, y = 0.015) => {
    const p = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(sx * SX, sz * SZ)), frostPatchMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(x * SX, y, z * SZ);
    p.rotation.z = rng() * Math.PI * 2;
    group.add(p);
  };

  // --- Helper: Sloped Ramp (visual + RampColliderDef) ---
  const addRamp = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    baseY: number,
    topY: number,
    dir: '+x' | '-x' | '+z' | '-z',
    mat: THREE.Material = carpetFloorFrostMat,
    surface: SurfaceType = 'grass',
    visualThickness = 0.22,
    scaleHeights = false,
  ) => {
    const sMinX = minX * SX;
    const sMaxX = maxX * SX;
    const sMinZ = minZ * SZ;
    const sMaxZ = maxZ * SZ;
    const sBaseY = scaleHeights ? scaleY(baseY) : baseY;
    const sTopY = scaleHeights ? scaleY(topY) : topY;
    const w = sMaxX - sMinX;
    const d = sMaxZ - sMinZ;
    const cx = (sMinX + sMaxX) / 2;
    const cz = (sMinZ + sMaxZ) / 2;
    const rise = sTopY - sBaseY;
    const run = dir === '+x' || dir === '-x' ? w : d;
    const len = Math.sqrt(run * run + rise * rise);
    const angle = Math.atan2(rise, run);
    const g = new THREE.Group();
    g.position.set(cx, (sBaseY + sTopY) / 2 - visualThickness * 0.45, cz);
    if (dir === '+x') g.rotation.z = angle;
    else if (dir === '-x') g.rotation.z = -angle;
    else if (dir === '+z') g.rotation.x = -angle;
    else g.rotation.x = angle;
    const mesh = new THREE.Mesh(
      dir === '+x' || dir === '-x'
        ? makeBoxUV(len, visualThickness, d, 3.2, 3.2)
        : makeBoxUV(w, visualThickness, len, 3.2, 3.2),
      mat,
    );
    g.add(mesh);
    group.add(g);
    colliders.push({
      kind: 'ramp',
      id: `br_ramp_${colSeq++}`,
      minX: sMinX,
      maxX: sMaxX,
      minZ: sMinZ,
      maxZ: sMaxZ,
      baseY: sBaseY,
      topY: sTopY,
      dir,
      surface,
    });
  };

  // --- Helper: Point Light Tracker ---
  const addLight = (
    x: number,
    y: number,
    z: number,
    color: number,
    intensity: number,
    distance: number,
    mode: FlickerLightEntry['mode'] = 'steady',
  ) => {
    const light = new THREE.PointLight(color, intensity * 1.45, distance * 1.5, 1.4);
    light.position.set(x * SX, scaleY(y), z * SZ);
    group.add(light);
    flickerLights.push({
      light,
      baseIntensity: intensity * 1.45,
      phase: rng() * Math.PI * 2,
      speed: mode === 'unstable' ? 7 + rng() * 6 : 1.5 + rng() * 2.5,
      mode,
    });
    return light;
  };

  // --- Collected Instanced Data for Ceiling Fluorescent Panels & C9 Bulbs ---
  const panelSpecs: {
    x: number;
    y: number;
    z: number;
    w: number;
    d: number;
    mode: FlickerPanelEntry['mode'];
  }[] = [];

  const addPanel = (
    x: number,
    ceilY: number,
    z: number,
    w = 1.85,
    d = 0.62,
    mode: FlickerPanelEntry['mode'] = 'steady',
  ) => {
    panelSpecs.push({ x: x * SX, y: scaleY(ceilY) - 0.03, z: z * SZ, w: w * 1.22, d: d * 1.22, mode });
  };

  const c9Positions: { pos: THREE.Vector3; color: THREE.Color }[] = [];
  const C9_PALETTE = [
    new THREE.Color(0xff3b30),
    new THREE.Color(0x34c759),
    new THREE.Color(0x0080ff),
    new THREE.Color(0xff9500),
    new THREE.Color(0xaf52de),
    new THREE.Color(0xffd60a),
  ];

  const addStringLights = (a: THREE.Vector3, b: THREE.Vector3, sag = 0.45, count = 10) => {
    const sa = new THREE.Vector3(a.x * SX, scaleY(a.y), a.z * SZ);
    const sb = new THREE.Vector3(b.x * SX, scaleY(b.y), b.z * SZ);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const p = new THREE.Vector3().lerpVectors(sa, sb, t);
      p.y -= Math.sin(t * Math.PI) * sag * 1.2;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 14, 0.02, 4, false));
    const tubeMesh = new THREE.Mesh(tubeGeo, ropeMat);
    group.add(tubeMesh);

    const sCount = Math.round(count * 1.25);
    for (let i = 1; i < sCount; i++) {
      const t = i / sCount;
      const p = curve.getPoint(t);
      p.y -= 0.075;
      c9Positions.push({
        pos: p,
        color: C9_PALETTE[Math.floor(rng() * C9_PALETTE.length)],
      });
    }
  };

  // --- Furniture Builders (Natural Player Scale, Placed at Scaled XZ!) ---
  const addChair = (
    rawX: number,
    y: number,
    rawZ: number,
    rotY = 0,
    upsideDown = false,
    velvet = false,
    collide = false,
  ) => {
    const x = rawX * SX;
    const z = rawZ * SZ;
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    cg.rotation.y = rotY;
    if (upsideDown) cg.rotation.z = Math.PI;
    const seatMat = velvet ? purpleVelvetMat : woodWarmMat;
    const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.07, 0.54)), seatMat);
    seat.position.set(0, 0.46, 0);
    cg.add(seat);
    const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.56, 0.07)), seatMat);
    back.position.set(0, 0.78, -0.24);
    cg.add(back);
    const legGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.46, 0.06));
    [
      [-0.22, 0.23, -0.22],
      [0.22, 0.23, -0.22],
      [-0.22, 0.23, 0.22],
      [0.22, 0.23, 0.22],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(legGeo, woodDarkMat);
      leg.position.set(lx, ly, lz);
      cg.add(leg);
    });
    group.add(cg);
    if (collide) {
      colliders.push({
        kind: 'box',
        id: `br_chair_${colSeq++}`,
        minX: x - 0.3,
        maxX: x + 0.3,
        minY: y,
        maxY: y + 0.72,
        minZ: z - 0.3,
        maxZ: z + 0.3,
        surface: 'wood',
      });
    }
  };

  const addSofa = (
    rawX: number,
    y: number,
    rawZ: number,
    rotY = 0,
    mat: THREE.Material = sofaBrownMat,
    collide = true,
  ) => {
    const x = rawX * SX;
    const z = rawZ * SZ;
    const sg = new THREE.Group();
    sg.position.set(x, y, z);
    sg.rotation.y = rotY;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.42, 0.92)), mat);
    base.position.set(0, 0.25, 0);
    const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.58, 0.24)), mat);
    back.position.set(0, 0.72, -0.34);
    const armL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.46, 0.9)), mat);
    armL.position.set(-0.96, 0.5, 0);
    const armR = armL.clone();
    armR.position.x = 0.96;
    sg.add(base, back, armL, armR);
    group.add(sg);
    if (collide) {
      const isRot = Math.abs(Math.sin(rotY)) > 0.7;
      const hw = isRot ? 0.46 : 1.08;
      const hd = isRot ? 1.08 : 0.46;
      colliders.push({
        kind: 'box',
        id: `br_sofa_${colSeq++}`,
        minX: x - hw,
        maxX: x + hw,
        minY: y,
        maxY: y + 0.96,
        minZ: z - hd,
        maxZ: z + hd,
        surface: 'wood',
      });
    }
  };

  const addDesk = (rawX: number, y: number, rawZ: number, rotY = 0, w = 1.65, d = 0.85) => {
    const x = rawX * SX;
    const z = rawZ * SZ;
    const dg = new THREE.Group();
    dg.position.set(x, y, z);
    dg.rotation.y = rotY;
    const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.08, d)), woodWarmMat);
    top.position.set(0, 0.76, 0);
    const sideL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.74, d - 0.08)), woodDarkMat);
    sideL.position.set(-w / 2 + 0.08, 0.37, 0);
    const sideR = sideL.clone();
    sideR.position.x = w / 2 - 0.08;
    const mod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.2, 0.48, 0.06)), woodDarkMat);
    mod.position.set(0, 0.48, -d / 2 + 0.1);
    dg.add(top, sideL, sideR, mod);
    group.add(dg);
    const isRot = Math.abs(Math.sin(rotY)) > 0.7;
    const hw = isRot ? d / 2 : w / 2;
    const hd = isRot ? w / 2 : d / 2;
    colliders.push({
      kind: 'box',
      id: `br_desk_${colSeq++}`,
      minX: x - hw,
      maxX: x + hw,
      minY: y,
      maxY: y + 0.8,
      minZ: z - hd,
      maxZ: z + hd,
      surface: 'wood',
    });
  };

  const addCRT = (rawX: number, y: number, rawZ: number, rotY: number, glowMat: THREE.Material) => {
    const x = rawX * SX;
    const z = rawZ * SZ;
    const tg = new THREE.Group();
    tg.position.set(x, y, z);
    tg.rotation.y = rotY;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.56, 0.52)), crtShellMat);
    body.position.set(0, 0.28, 0);
    const screen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.54, 0.42)), glowMat);
    screen.position.set(0, 0.3, 0.265);
    tg.add(body, screen);
    group.add(tg);
    colliders.push({
      kind: 'box',
      id: `br_crt_${colSeq++}`,
      minX: x - 0.34,
      maxX: x + 0.34,
      minY: y,
      maxY: y + 0.56,
      minZ: z - 0.28,
      maxZ: z + 0.28,
      surface: 'metal',
    });
  };

  const addSixPanelDoor = (rawX: number, y: number, rawZ: number, rotY = 0, rotZ = 0, collide = false) => {
    const x = rawX * SX;
    const z = rawZ * SZ;
    const dg = new THREE.Group();
    dg.position.set(x, y, z);
    dg.rotation.set(0, rotY, rotZ);
    const panel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 2.24, 0.1)), woodWarmMat);
    dg.add(panel);
    const pMat = woodDarkMat;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        const inset = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.52, 0.12)), pMat);
        inset.position.set(col === 0 ? -0.25 : 0.25, -0.64 + row * 0.64, 0);
        dg.add(inset);
      }
    }
    const knob = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.055, 8, 8)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xc9a84a, metalness: 0.7, roughness: 0.3 })),
    );
    knob.position.set(0.42, -0.05, 0.08);
    dg.add(knob);
    group.add(dg);
    if (collide) {
      colliders.push({
        kind: 'box',
        id: `br_door_${colSeq++}`,
        minX: x - 0.58,
        maxX: x + 0.58,
        minY: y - 1.12,
        maxY: y + 1.12,
        minZ: z - 0.1,
        maxZ: z + 0.1,
        surface: 'wood',
      });
    }
  };

  const addBookshelf = (rawX: number, y: number, rawZ: number, rotY = 0) => {
    const x = rawX * SX;
    const z = rawZ * SZ;
    const bg = new THREE.Group();
    bg.position.set(x, y, z);
    bg.rotation.y = rotY;
    const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 2.45, 0.42)), woodDarkMat);
    back.position.set(0, 1.225, 0);
    bg.add(back);
    const bookColors = [0x8c2f2f, 0x2f5a8c, 0x3b7a44, 0xc79d38, 0x6e3a78, 0xa8642d];
    for (let row = 0; row < 4; row++) {
      const sy = 0.42 + row * 0.52;
      const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.98, 0.05, 0.44)), woodWarmMat);
      shelf.position.set(0, sy - 0.18, 0.04);
      bg.add(shelf);
      for (let b = 0; b < 8; b++) {
        if (rng() > 0.8) continue;
        const bm = trackMat(
          new THREE.MeshStandardMaterial({
            color: bookColors[(row * 5 + b) % bookColors.length],
            roughness: 0.85,
          }),
        );
        const book = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.14, 0.24 + rng() * 0.1, 0.24)),
          bm,
        );
        book.position.set(-0.78 + b * 0.22, sy - 0.02, 0.14);
        bg.add(book);
      }
    }
    group.add(bg);
    const isRot = Math.abs(Math.sin(rotY)) > 0.7;
    const hw = isRot ? 0.22 : 1.05;
    const hd = isRot ? 1.05 : 0.22;
    colliders.push({
      kind: 'box',
      id: `br_shelf_${colSeq++}`,
      minX: x - hw,
      maxX: x + hw,
      minY: y,
      maxY: y + 2.45,
      minZ: z - hd,
      maxZ: z + hd,
      surface: 'wood',
    });
  };

  const addFilingCabinet = (rawX: number, y: number, rawZ: number, rotY = 0) => {
    const x = rawX * SX;
    const z = rawZ * SZ;
    const fg = new THREE.Group();
    fg.position.set(x, y, z);
    fg.rotation.y = rotY;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 1.48, 0.62)), metalGreyMat);
    body.position.set(0, 0.74, 0);
    fg.add(body);
    for (let i = 0; i < 4; i++) {
      const hdl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.04, 0.04)), metalBlackMat);
      hdl.position.set(0, 0.24 + i * 0.34, 0.32);
      fg.add(hdl);
    }
    group.add(fg);
    colliders.push({
      kind: 'box',
      id: `br_cab_${colSeq++}`,
      minX: x - 0.34,
      maxX: x + 0.34,
      minY: y,
      maxY: y + 1.48,
      minZ: z - 0.32,
      maxZ: z + 0.32,
      surface: 'metal',
    });
  };

  const addHangingLampRod = (rawX: number, ceilY: number, rawZ: number, len = 2.0) => {
    const x = rawX * SX;
    const z = rawZ * SZ;
    const sCeil = scaleY(ceilY);
    const sLen = len * SY * 0.85;
    const rod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.025, sLen, 6)), metalBlackMat);
    rod.position.set(x, sCeil - sLen / 2, z);
    const shade = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 0.22, 10, 1, true)), metalBlackMat);
    shade.position.set(x, sCeil - sLen, z);
    const bulb = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.075, 8, 8)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xfff3c4 })),
    );
    bulb.position.set(x, sCeil - sLen - 0.04, z);
    group.add(rod, shade, bulb);
  };

  // ==========================================================================
  // ZONE 1: SALA PRINCIPAL (SPAWN)  x:-16..18, z:-26..4, h:4.8
  // Faithful to screenshot image_3177ec94.png
  // ==========================================================================
  addFloor(-16, 18, -26, 4, 0, 'frost');
  // Ceiling split to leave a dark jagged hole at x:-5..0, z:-17..-12
  addCeiling(-16, -5, -26, 4, 4.8);
  addCeiling(0, 18, -26, 4, 4.8);
  addCeiling(-5, 0, -26, -17, 4.8);
  addCeiling(-5, 0, -12, 4, 4.8);
  // Dark abyss cavity box above ceiling hole
  addArchBox(-2.5, 6.4, -14.5, 5.4, 3.0, 5.4, darkHoleMat, 'stone', 2, false);
  // Hanging broken ceiling tiles & upside-down chair beside the hole
  const brokenTile1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 0.06, 1.15)), ceilDarkMat);
  brokenTile1.position.set(-4.3 * SX, 4.5 * SY, -15.4 * SZ);
  brokenTile1.rotation.set(0.55, 0.2, 0.3);
  const brokenTile2 = brokenTile1.clone();
  brokenTile2.position.set(-0.5 * SX, 4.42 * SY, -13.2 * SZ);
  brokenTile2.rotation.set(-0.45, -0.3, -0.5);
  group.add(brokenTile1, brokenTile2);
  addChair(0.9, 4.68 * SY, -14.2, 0.4, true, false, false);

  // Walls of Zone 1
  addWallX(-26, -16, 18, 0, 4.8, wallMatYellow, [{ min: -3, max: 3, height: 4.1 }]);
  addWallX(4, -16, 18, 0, 4.8, wallMatYellow, [{ min: 0.9, max: 3.1, height: 4.1 }]);
  addWallZ(-16, -26, 4, 0, 4.8, wallMatYellow, [{ min: -8, max: -3.5, height: 3.8 }]);
  addWallZ(18, -26, 4, 0, 4.8, wallMatYellow, [
    { min: -10, max: -5.5, height: 3.8 }, // → Z3 Habitación Hundida
    { min: -23.5, max: -19.5, height: 3.9 }, // → Z7 Galería de Columnas
  ]);

  // Subtle chair-rail trim along main walls
  addArchBox(-15.72, 1.05, -17, 0.06, 0.1, 17, chairRailMat, 'wood', 4, false);
  addArchBox(17.72, 1.05, -14.7, 0.06, 0.1, 9.2, chairRailMat, 'wood', 4, false);

  // Olive structural pillar on the right (signature landmark)
  addPillar(9.2, -14.6, 1.45, 1.45, 4.8, 0, wallMatDark);

  // Stacked furniture pile (natural player scale, clustered at Z1 pile center)
  addSofa(-5.8, 0, -14.2, 0.22, sofaBrownMat, true);
  addBox(-5.8 * SX + 0.2, 1.32, -14.2 * SZ - 0.4, 1.8, 0.85, 0.95, woodDarkMat, 'wood', 3, true);
  addSofa(-4.5, 0, -16.1, -0.35, sofaWhiteMat, true);
  const plyTilt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.35, 0.08)), plywoodMat);
  plyTilt.position.set(-5.8 * SX - 1.1, 1.0, -14.2 * SZ - 1.4);
  plyTilt.rotation.set(0.28, 0.55, 0.25);
  group.add(plyTilt);
  // Teal armchair beside pile
  addBox(-5.8 * SX + 3.4, 0.42, -14.2 * SZ - 1.2, 0.92, 0.84, 0.88, tealChairMat, 'wood', 2, true);
  // Old CRT TV atop dresser
  addCRT((-5.8 * SX + 0.35) / SX, 1.75, (-14.2 * SZ - 0.3) / SZ, 0.35, crtCyanGlowMat);
  // Leaning climbable wooden ladder
  addRamp(-7.6, -6.8, -14.6, -12.0, 0, 2.55, '-z', woodWarmMat, 'wood', 0.14);

  // Dark bookshelf with colorful books on far right
  addBookshelf(16.9, 0, -14.8, -Math.PI / 2);

  // Scattered dining chairs, black cooking pots, fallen ceiling tile & debris mound
  addChair(7.2, 0, -10.8, 0.7, false, false, true);
  addChair(10.8, 0, -9.2, -1.1, false, false, true);
  addChair(-9.8, 0, -9.5, 0.3, false, false, true);
  const potGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.2, 0.24, 10));
  const pot1 = new THREE.Mesh(potGeo, metalBlackMat);
  pot1.position.set(1.8 * SX, 0.12, -11.8 * SZ);
  const pot2 = new THREE.Mesh(potGeo, metalBlackMat);
  pot2.position.set(2.5 * SX, 0.12, -12.3 * SZ);
  group.add(pot1, pot2);
  // Fallen ceiling tile
  const fallenTile = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.06, 1.1)), ceilMat);
  fallenTile.position.set(3.1 * SX, 0.03, -15.2 * SZ);
  fallenTile.rotation.y = 0.4;
  group.add(fallenTile);
  // Grey debris mound near north doorway
  const debris = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.95, 1)), metalGreyMat);
  debris.scale.set(1.4, 0.42, 1.1);
  debris.position.set(-4.2 * SX, 0.18, -23.6 * SZ);
  group.add(debris);

  // Hand-Touch Map Voting Screen mounted visibly at reachable player height on North Wall
  const brVoteScreen = createVoteScreen({
    position: new THREE.Vector3(-9.2 * SX, 2.05, -25.66 * SZ),
    rotationY: 0,
    width: 4.8,
    height: 2.4,
    withStandPosts: true,
    frameColor: 0x3b3520,
  });
  group.add(brVoteScreen.group);
  voteScreens.push(brVoteScreen);

  // Frost patches on Sala Principal carpet
  addFrost(-4.5, -5.5, 4.2, 3.6);
  addFrost(6.8, -4.2, 3.8, 3.2);
  addFrost(1.2, -19.5, 5.2, 4.4);
  addFrost(-11.0, -18.0, 4.6, 4.0);

  // Crisscrossing festive C9 string lights (iconic GILLA detail!)
  addStringLights(new THREE.Vector3(-15.5, 4.3, -24.5), new THREE.Vector3(17.5, 4.2, -4.0), 0.72, 16);
  addStringLights(new THREE.Vector3(17.5, 4.3, -24.5), new THREE.Vector3(-15.5, 4.2, -2.0), 0.68, 16);
  addStringLights(new THREE.Vector3(-15.5, 4.1, -12.0), new THREE.Vector3(17.5, 4.1, -12.0), 0.52, 14);

  // Ceiling panels & lighting for Zone 1
  for (const px of [-10, -2, 6, 13]) {
    for (const pz of [-21, -13, -5, 1]) {
      if (px === -2 && pz === -13) continue; // ceiling hole
      addPanel(px, 4.8, pz, 1.9, 0.65, px === 13 && pz === -21 ? 'subtle' : 'steady');
    }
  }
  addLight(0, 4.1, -10, 0xfff0c2, 12, 32, 'steady');
  addLight(-9, 3.8, -18, 0xffecc0, 8, 22, 'subtle');
  addLight(10, 3.9, -6, 0xfff0c2, 8, 24, 'steady');

  // ==========================================================================
  // ZONE 2: OFICINA  x:-42..-16, z:-14..10, h:4.8 (+ slanted west alcove)
  // Faithful to screenshot image_fd00d13e.png
  // ==========================================================================
  addFloor(-42, -16, -14, 10, 0, 'frost');
  addCeiling(-42, -16, -14, 10, 4.8);
  addWallX(-14, -42, -16, 0, 4.8, wallMatYellow, [{ min: -32, max: -27, height: 3.4 }]);
  addWallX(10, -42, -16, 0, 4.8, wallMatYellow, [{ min: -31, max: -26, height: 3.2 }]);
  addWallZ(-42, -14, 10, 0, 4.8, wallMatYellow, [{ min: 0.4, max: 8.0, height: 4.5 }]);
  // Seal Z2 east side south of Z1 (z: 4..10)
  addWallZ(-16, 4, 10, 0, 4.8, wallMatYellow);
  // Slanted descending ceiling alcove on far west: x:-49..-42, z:0..8.4
  addFloor(-49, -42, 0, 8.4, 0, 'damp');
  addWallZ(-49, 0, 8.4, 0, 2.2, wallMatDark);
  addWallX(0, -49, -42, 0, 4.8, wallMatDark);
  addWallX(8.4, -49, -42, 0, 4.8, wallMatDark);
  addRamp(-49, -42, 0, 8.4, 1.85, 4.65, '+x', ceilDarkMat, 'stone', 0.35, true);
  addStringLights(new THREE.Vector3(-42.2, 4.2, 4.2), new THREE.Vector3(-48.6, 1.85, 4.2), 0.25, 8);

  // Office desks, neon-green glowing monitor in foreground, swivel chairs, filing cabinets, wardrobe
  addDesk(-24.5, 0, -3.8, Math.PI / 2);
  addCRT(-24.5, 0.8, -3.8, Math.PI / 2 + 0.15, monitorGreenGlowMat);
  addLight(-23.2, 1.4, -3.8, 0x3cff55, 5.2, 10, 'steady');
  addChair(-25.8, 0, -3.8, Math.PI / 2, false, false, true);

  addDesk(-33.5, 0, -6.2, 0);
  addChair(-33.5, 0, -5.0, Math.PI, false, false, true);
  addDesk(-34.2, 0, 3.8, Math.PI);
  addChair(-34.2, 0, 2.5, 0, false, false, true);

  // Diagonally tilted brown 6-panel door on far west wall
  addSixPanelDoor(-41.5, 1.15, -5.6, Math.PI / 2, 0.24, true);
  // Grey filing cabinets & tall wooden wardrobe
  addFilingCabinet(-20.2, 0, -13.1, 0);
  addFilingCabinet(-21.1, 0, -13.1, 0);
  addBox(-39.5 * SX, 1.25, -12.6 * SZ, 1.8, 2.5, 0.8, woodDarkMat, 'wood', 3, true);

  addFrost(-28, -2, 5.2, 4.4);
  addFrost(-36, 5, 4.0, 3.6);
  addStringLights(new THREE.Vector3(-41.5, 4.3, -12.5), new THREE.Vector3(-16.5, 4.2, 8.5), 0.65, 14);
  for (const px of [-36, -28, -21]) {
    for (const pz of [-9, -1, 6]) {
      addPanel(px, 4.8, pz, 1.85, 0.62, px === -36 && pz === 6 ? 'dim' : 'steady');
    }
  }
  addLight(-30, 4.0, -2, 0xfff0c2, 10, 28, 'subtle');

  // ==========================================================================
  // ZONE 3: HABITACIÓN HUNDIDA  x:18..46, z:-18..8, h:4.8
  // Faithful to screenshot image_011fbc99.png (sunken pit + half-sunken sofa)
  // ==========================================================================
  // Surrounding rim floors at y=0
  addFloor(18, 46, -18, -12, 0, 'frost');
  addFloor(18, 46, 2, 8, 0, 'frost');
  addFloor(18, 24, -12, 2, 0, 'frost');
  addFloor(40, 46, -12, 2, 0, 'frost');
  // Sunken pit floor at y=-0.65
  addFloor(24, 40, -12, 2, -0.65, 'damp');
  // 4 gentle slopes into the pit so movement stays silky smooth
  addRamp(24, 40, -12.4, -10.2, -0.65, 0, '-z', carpetFloorFrostMat, 'grass', 0.16);
  addRamp(24, 40, 0.2, 2.4, -0.65, 0, '+z', carpetFloorFrostMat, 'grass', 0.16);
  addRamp(23.6, 25.8, -10.2, 0.2, -0.65, 0, '-x', carpetFloorFrostMat, 'grass', 0.16);
  addRamp(38.2, 40.4, -10.2, 0.2, -0.65, 0, '+x', carpetFloorFrostMat, 'grass', 0.16);

  addCeiling(18, 46, -18, 8, 4.8);
  addWallX(-18, 18, 46, 0, 4.8, wallMatYellow, [{ min: 28, max: 33, height: 3.6 }]);
  addWallX(8, 18, 46, 0, 4.8, wallMatYellow, [{ min: 30, max: 35, height: 3.8 }]);
  addWallZ(46, -18, 8, 0, 4.8, wallMatYellow, [{ min: -7, max: -2.5, height: 3.3 }]);
  // Seal Z3 west side south of Z1 (z: 4..8)
  addWallZ(18, 4, 8, 0, 4.8, wallMatYellow);

  // Half-sunken brown sofa in the pit
  addSofa(32.8, -0.82, -6.2, -0.24, sofaBrownMat, true);
  // Scattered black dress shoes
  for (let i = 0; i < 6; i++) {
    const shoe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.1, 0.32)), metalBlackMat);
    shoe.position.set((27 + i * 1.4 + rng() * 0.5) * SX, -0.6, (-3.5 + rng() * 3.8) * SZ);
    shoe.rotation.y = rng() * Math.PI * 2;
    group.add(shoe);
  }
  // Dark star-shaped crack on north wall
  const crack = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.2, 3.2)), crackMat);
  crack.position.set(22.4 * SX, 2.3 * SY, -17.74 * SZ);
  group.add(crack);
  // Desk with hanging upside-down lamp rod
  addDesk(43.2, 0, -13.8, -Math.PI / 2);
  addHangingLampRod(42.8, 4.8, -13.8, 2.1);
  // High recessed dark wall niche with purple velvet chair underneath
  addBox(45.72 * SX, 2.9 * SY, 3.6 * SZ, 0.18, 2.0, 2.6, darkHoleMat, 'stone', 2, false);
  addChair(43.9, 0, 3.6, -Math.PI / 2, false, true, true);

  addFrost(29, -5, 5.4, 4.2, -0.635);
  addFrost(36, -8, 4.0, 3.2, -0.635);
  addStringLights(new THREE.Vector3(18.5, 4.3, -16.5), new THREE.Vector3(45.5, 4.2, 6.5), 0.72, 14);
  for (const px of [24, 32, 40]) {
    for (const pz of [-13, -5, 3]) {
      addPanel(px, 4.8, pz, 1.85, 0.62, px === 40 && pz === 3 ? 'subtle' : 'steady');
    }
  }
  addLight(32, 3.8, -5, 0xffedb8, 10, 30, 'subtle');

  // ==========================================================================
  // ZONE 4: HABITACIÓN DEL VACÍO  x:-16..16, z:-58..-26, y:-14..11.5
  // Faithful to screenshot image_1a3b1072.png
  // ==========================================================================
  // Solid south safe entrance ledge (y=0)
  addFloor(-16, 16, -31, -26, 0, 'damp');
  // Pitch-black abyss floor below (non-colliding so fall triggers clean respawn!)
  addFloor(-16, 16, -58, -31, -13.5, 'abyss');
  addCeiling(-16, 16, -58, -26, 11.5, true);
  // Ceiling dark hatch above floating stairs
  addArchBox(4.0, 11.45, -49.0, 4.2, 0.14, 4.2, darkHoleMat, 'stone', 2, false);

  // Tall olive-to-pitch-black gradient walls
  addWallX(-58, -16, 16, -14, 25.5, wallMatVoid, [], 'none', true);
  addWallZ(-16, -58, -26, -14, 25.5, wallMatVoid, [{ min: -30.5, max: -26.8, height: 17.4 }], 'none', true);
  // Solid wall underneath west & east bridge doorways (-14..0)
  addBox(-16 * SX, -7, -28.65 * SZ, WT, 14, 3.9 * SZ, wallMatVoid, 'stone', 4, true, true);
  addWallZ(16, -58, -26, -14, 25.5, wallMatVoid, [{ min: -30.5, max: -26.8, height: 17.4 }], 'none', true);
  addBox(16 * SX, -7, -28.65 * SZ, WT, 14, 3.9 * SZ, wallMatVoid, 'stone', 4, true, true);
  // Bridge connector x:16..18 into Z7 Galería de Columnas
  addFloor(16, 18, -30.8, -26.5, 0, 'damp');
  addCeiling(16, 18, -30.8, -26.5, 3.6, true);
  addWallX(-30.6, 16, 18, 0, 3.6, wallMatDark);
  addWallX(-26.6, 16, 18, 0, 3.6, wallMatDark);

  // Subtle wall rail edge along the safe ledge drop-off
  addBox(-9.5 * SX, 0.65, -31.0 * SZ, 12.6 * SX, 0.14, 0.22, baseboardMat, 'wood', 2, false);
  addBox(9.5 * SX, 0.65, -31.0 * SZ, 12.6 * SX, 0.14, 0.22, baseboardMat, 'wood', 2, false);

  // L-shaped suspended wooden staircase ascending toward ceiling hatch
  for (let i = 0; i < 8; i++) {
    addBox((-4.2 + i * 0.9) * SX, (1.2 + i * 0.52) * SY, -37.2 * SZ, 1.35, 0.24, 1.65, woodWarmMat, 'wood', 2, true);
  }
  for (let i = 0; i < 8; i++) {
    addBox(3.4 * SX, (5.4 + i * 0.6) * SY, (-39.2 - i * 1.2) * SZ, 2.0, 0.24, 1.35, woodWarmMat, 'wood', 2, true);
  }
  // Floating iconic props in the chasm
  addSofa(-7.4, 3.6 * SY, -42.5, 0.52, sofaWhiteMat, true);
  addSixPanelDoor(8.2, 4.8 * SY, -44.2, -0.45, 0.32, false);
  addDesk(7.8, 2.2 * SY, -38.6, 0.2, 1.1, 0.85);
  addChair(-9.2, 6.2 * SY, -49.5, 0.9, true, false, false);
  // Drifting cardboard boxes
  for (let i = 0; i < 6; i++) {
    const bx = (-10 + rng() * 20) * SX;
    const by = (1.5 + rng() * 7.5) * SY;
    const bz = (-36 - rng() * 18) * SZ;
    const bMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 1.0, 1.15)), plywoodMat);
    bMesh.position.set(bx, by, bz);
    bMesh.rotation.set(rng() * 0.6, rng() * 1.2, rng() * 0.5);
    group.add(bMesh);
  }

  addStringLights(new THREE.Vector3(-15.5, 6.8, -32.0), new THREE.Vector3(15.5, 7.6, -54.0), 1.4, 16);
  addStringLights(new THREE.Vector3(15.5, 6.5, -34.0), new THREE.Vector3(-15.5, 5.8, -52.0), 1.3, 16);
  addLight(0, 6.2, -39, 0xddd48c, 9.5, 36, 'subtle');

  // ==========================================================================
  // ZONE 5: PASILLO ESTRECHO  x:0.9..3.1, z:4..30, h:4.6
  // Faithful to screenshot image_f2f1cbb5.png (clean first 11m!)
  // ==========================================================================
  addFloor(0.9, 3.1, 4, 30, 0, 'frost');
  addCeiling(0.9, 3.1, 4, 30, 4.6);
  addWallZ(0.9, 4, 30, 0, 4.6, wallMatYellow, [{ min: 21, max: 24.5, height: 3.3 }]);
  addWallZ(3.1, 4, 30, 0, 4.6, wallMatYellow, [{ min: 21, max: 24.5, height: 3.3 }]);

  // Signature upside-down wooden chair wedged near ceiling + hanging black lamp rod
  addChair(2.0, 4.48 * SY, 9.2, 0.28, true, false, false);
  addHangingLampRod(2.0, 4.6, 16.5, 1.85);
  addFrost(2.0, 8.2, 1.9, 2.8);
  addFrost(2.0, 17.8, 1.9, 3.2);
  for (let pz = 7; pz <= 27; pz += 5) {
    addPanel(2.0, 4.6, pz, 1.4, 0.52, pz === 22 ? 'subtle' : 'steady');
  }
  addLight(2.0, 3.9, 14.0, 0xfff0c2, 6.8, 22, 'steady');

  // Connector hallways from Z5 side doors → Z8 (west) & Z11 (east)
  addFloor(-4, 0.9, 21, 24.5, 0, 'main');
  addCeiling(-4, 0.9, 21, 24.5, 3.4);
  addWallX(21, -4, 0.9, 0, 3.4, wallMatYellow);
  addWallX(24.5, -4, 0.9, 0, 3.4, wallMatYellow);

  addFloor(3.1, 8, 21, 24.5, 0, 'main');
  addCeiling(3.1, 8, 21, 24.5, 3.4);
  addWallX(21, 3.1, 8, 0, 3.4, wallMatYellow);
  addWallX(24.5, 3.1, 8, 0, 3.4, wallMatYellow);

  // ==========================================================================
  // ZONE 6: HABITACIÓN DE LA TELEVISIÓN  x:-4..8, z:30..42, h:4.2
  // Faithful to screenshot image_bafe510f.png
  // ==========================================================================
  addFloor(-4, 8, 30, 42, 0, 'frost');
  addCeiling(-4, 8, 30, 42, 4.2, true);
  addWallX(30, -4, 8, 0, 4.2, wallMatBrown, [{ min: 0.9, max: 3.1, height: 3.8 }], 'white');
  addWallX(42, -4, 8, 0, 4.2, wallMatBrown, [], 'white');
  addWallZ(-4, 30, 42, 0, 4.2, wallMatBrown, [{ min: 34.5, max: 38, height: 3.2 }], 'white');
  addWallZ(8, 30, 42, 0, 4.2, wallMatBrown, [{ min: 34.5, max: 38, height: 3.2 }], 'white');

  // Glowing cyan-white CRT TV in corner + tiny plush beside it
  addCRT(6.4, 0, 40.3, -Math.PI * 0.78, crtCyanGlowMat);
  addLight(5.4, 1.1, 39.2, 0xbdf8ff, 5.5, 11, 'subtle');
  const plush = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 10, 8)), sofaWhiteMat);
  plush.scale.set(1.1, 0.8, 0.9);
  plush.position.set(5.4 * SX, 0.18, 40.6 * SZ);
  group.add(plush);
  // Purple velvet wooden chair
  addChair(-1.4, 0, 38.8, 0.65, false, true, true);
  addFrost(2.0, 36.2, 3.8, 3.2);
  addStringLights(new THREE.Vector3(-3.6, 3.8, 31.2), new THREE.Vector3(7.6, 3.6, 41.2), 0.55, 10);
  addPanel(2.0, 4.2, 35.8, 1.7, 0.58, 'dim');

  // ==========================================================================
  // ZONE 7: GALERÍA DE COLUMNAS (Hypostyle Hall)  x:18..62, z:-56..-18, h:4.8
  // ==========================================================================
  addFloor(18, 62, -56, -18, 0, 'main');
  addCeiling(18, 62, -56, -18, 4.8);
  addWallX(-56, 18, 62, 0, 4.8, wallMatYellow, [{ min: 38, max: 43, height: 3.6 }]);
  addWallZ(62, -56, -18, 0, 4.8, wallMatYellow);
  // West wall of Z7 north of Z1 (z: -56..-26) with opening to Z4 bridge
  addWallZ(18, -56, -26, 0, 4.8, wallMatYellow, [{ min: -30.5, max: -26.8, height: 3.6 }]);
  // South wall of Z7 east of Z3 (x: 46..62) with opening to Z12
  addWallX(-18, 46, 62, 0, 4.8, wallMatYellow, [{ min: 52, max: 57, height: 3.4 }]);

  // Classic repeating Level 0 wallpapered column grid
  for (let gx = 24; gx <= 56; gx += 8) {
    for (let gz = -50; gz <= -24; gz += 8) {
      addPillar(gx, gz, 1.45, 1.45, 4.8, 0, wallMatYellow);
    }
  }
  // Low soffit divider baffle walls for visual depth & cover
  addArchBox(36, 2.4, -36, 0.45, 4.8, 6.2, wallMatYellow, 'stone', 4.6, true);
  addArchBox(48, 2.4, -44, 6.2, 4.8, 0.45, wallMatYellow, 'stone', 4.6, true);
  addChair(41.5, 0, -33.2, 1.1, false, false, true);

  for (let px = 22; px <= 58; px += 9) {
    for (let pz = -52; pz <= -22; pz += 9) {
      addPanel(px, 4.8, pz, 1.85, 0.62, px === 49 && pz === -43 ? 'unstable' : 'steady');
    }
  }
  addLight(32, 4.1, -36, 0xfff0c2, 10, 34, 'steady');
  addLight(52, 4.0, -38, 0xffe8b5, 8.5, 30, 'subtle');

  // ==========================================================================
  // ZONE 8: LABERINTO CLÁSICO LEVEL 0  x:-54..-4, z:10..48, h:3.4
  // Oppressive low ceiling, loops, T/L junctions, storage closets
  // ==========================================================================
  addFloor(-54, -4, 10, 48, 0, 'damp');
  addCeiling(-54, -4, 10, 48, 3.4);
  addWallZ(-54, 10, 48, 0, 3.4, wallMatYellow);
  addWallX(10, -54, -42, 0, 3.4, wallMatYellow);
  addWallX(10, -16, -4, 0, 3.4, wallMatYellow);
  addWallZ(-4, 10, 30, 0, 3.4, wallMatYellow, [{ min: 21, max: 24.5, height: 3.2 }]);
  // Seal Z8 east side south of Z6 TV Room (z: 42..48)
  addWallZ(-4, 42, 48, 0, 3.4, wallMatYellow);
  addWallX(48, -54, -4, 0, 3.4, wallMatYellow, [{ min: -24, max: -19, height: 3.3 }]);

  // Non-linear looping maze interior partitions (every corridor ≥ 3.6m wide, zero dead ends sealed!)
  addWallX(18, -46, -24, 0, 3.4, wallMatYellow, [{ min: -37, max: -33, height: 3.1 }]);
  addWallX(18, -19, -9, 0, 3.4, wallMatYellow);
  addWallZ(-40, 18, 40, 0, 3.4, wallMatYellow, [{ min: 26, max: 30, height: 3.1 }]);
  addWallX(28, -54, -44, 0, 3.4, wallMatYellow);
  addWallZ(-30, 22, 42, 0, 3.4, wallMatYellow, [{ min: 31, max: 35, height: 3.1 }]);
  addWallX(36, -40, -12, 0, 3.4, wallMatYellow, [
    { min: -28, max: -23, height: 3.1 },
    { min: -18, max: -14, height: 3.1 },
  ]);
  addWallZ(-14, 18, 32, 0, 3.4, wallMatYellow, [{ min: 22, max: 26, height: 3.1 }]);
  addFilingCabinet(-48.5, 0, 14.5, Math.PI / 2);
  addChair(-22.5, 0, 28.0, -0.4, false, false, true);

  for (let px = -48; px <= -10; px += 10) {
    for (let pz = 14; pz <= 44; pz += 10) {
      addPanel(px, 3.4, pz, 1.75, 0.56, px === -38 && pz === 34 ? 'dim' : 'steady');
    }
  }
  addLight(-26, 3.0, 26, 0xfff0c0, 9.0, 30, 'steady');
  addLight(-46, 3.0, 34, 0xffe6aa, 6.5, 22, 'unstable');

  // ==========================================================================
  // ZONE 9: PASILLO LARGO CON CURVAS (NW Wing)  x:-64..-16, z:-56..-14, h:3.8
  // + tall 6.8m climbable light-well pocket at x:-58..-46, z:-48..-36
  // ==========================================================================
  addFloor(-64, -16, -56, -14, 0, 'main');
  // Ceiling around the 6.8m raised light-well pocket
  addCeiling(-64, -58, -56, -14, 3.8);
  addCeiling(-46, -16, -56, -14, 3.8);
  addCeiling(-58, -46, -56, -48, 3.8);
  addCeiling(-58, -46, -36, -14, 3.8);
  addCeiling(-58, -46, -48, -36, 6.8);
  // Shaft upper walls (3.8 -> 6.8)
  addWallX(-48, -58, -46, 3.8, 3.0, wallMatDark);
  addWallX(-36, -58, -46, 3.8, 3.0, wallMatDark);
  addWallZ(-58, -48, -36, 3.8, 3.0, wallMatDark);
  addWallZ(-46, -48, -36, 3.8, 3.0, wallMatDark);
  // Tall climbable pillar inside shaft
  addPillar(-52, -42, 1.3, 1.3, 6.8, 0, wallMatDark);

  addWallZ(-64, -56, -14, 0, 3.8, wallMatYellow);
  addWallX(-56, -64, -16, 0, 3.8, wallMatYellow, [{ min: -38, max: -33, height: 3.5 }]);
  addWallX(-14, -64, -42, 0, 3.8, wallMatYellow);
  addWallZ(-16, -26, -14, 0, 3.8, wallMatYellow);

  // Sweeping dogleg corridor partitions & split pillars
  addWallX(-24, -54, -22, 0, 3.8, wallMatYellow, [{ min: -46, max: -41, height: 3.4 }]);
  addWallZ(-38, -50, -30, 0, 3.8, wallMatYellow, [{ min: -42, max: -38, height: 3.4 }]);
  addWallX(-44, -34, -22, 0, 3.8, wallMatYellow);
  addPillar(-26, -34, 1.5, 1.5, 3.8, 0, wallMatYellow);
  addPillar(-26, -42, 1.5, 1.5, 3.8, 0, wallMatYellow);

  for (let px = -58; px <= -22; px += 9) {
    for (let pz = -50; pz <= -20; pz += 10) {
      if (px >= -58 && px <= -46 && pz >= -48 && pz <= -36) continue;
      addPanel(px, 3.8, pz, 1.8, 0.58, pz === -30 ? 'subtle' : 'steady');
    }
  }
  addLight(-34, 3.3, -32, 0xfff0c2, 8.5, 28, 'steady');
  addLight(-52, 5.8, -42, 0xfff2cc, 8.0, 24, 'subtle');

  // ==========================================================================
  // ZONE 10: SALÓN DEL ECO (Giant South Isolation Chamber) x:-44..22, z:48..78, h:7.4
  // ==========================================================================
  addFloor(-44, 22, 48, 78, 0, 'damp');
  addCeiling(-44, 22, 48, 78, 7.4, true);
  addWallZ(-44, 48, 78, 0, 7.4, wallMatDark);
  addWallX(78, -44, 22, 0, 7.4, wallMatDark);
  addWallZ(22, 56, 78, 0, 7.4, wallMatDark);
  addWallX(48, 8, 22, 0, 7.4, wallMatDark, [{ min: 11, max: 16, height: 3.4 }]);
  addWallX(48, -4, 8, 0, 7.4, wallMatDark);
  // Coffered monumental ceiling beams
  for (let bx = -32; bx <= 10; bx += 14) {
    addArchBox(bx, 6.75, 63, 1.2, 1.3, 30, wallMatDark, 'stone', 4.6, false);
  }
  // 6 Monumental columns for isolation scale
  for (const cx of [-28, -10, 8]) {
    for (const cz of [58, 68]) {
      addPillar(cx, cz, 1.9, 1.9, 7.4, 0, wallMatDark);
    }
  }
  // Lone sofa + eerie dim CRT in vast negative space
  addSofa(-18, 0, 65.5, 0.18, sofaBrownMat, true);
  addCRT(-15.5, 0, 62.2, -0.5, crtCyanGlowMat);
  for (const px of [-34, -18, -2, 12]) {
    for (const pz of [56, 70]) {
      addPanel(px, 7.4, pz, 2.2, 0.72, px === -2 && pz === 70 ? 'dead' : px === 12 ? 'unstable' : 'dim');
    }
  }
  addLight(-10, 6.2, 63, 0xe8dd9c, 12, 42, 'subtle');

  // ==========================================================================
  // ZONE 11: ATRIO DE LAS COLUMNAS ALTAS  x:8..46, z:8..34, h:6.2
  // ==========================================================================
  addFloor(8, 46, 8, 34, 0, 'main');
  addCeiling(8, 46, 8, 34, 6.2);
  addWallZ(8, 8, 21, 0, 6.2, wallMatYellow);
  addWallZ(8, 24.5, 34, 0, 6.2, wallMatYellow);
  addWallX(34, 8, 46, 0, 6.2, wallMatYellow, [{ min: 24, max: 29, height: 3.6 }]);
  addWallZ(46, 8, 34, 0, 6.2, wallMatYellow, [{ min: 18, max: 22.5, height: 3.4 }]);
  addWallX(8, 8, 18, 0, 6.2, wallMatYellow);

  // Staggered soffit cross-beams & tall pillars
  addArchBox(27, 5.3, 18, 38, 1.8, 0.9, wallMatYellow, 'stone', 4.6, false);
  addArchBox(27, 5.3, 27, 38, 1.8, 0.9, wallMatYellow, 'stone', 4.6, false);
  for (const cx of [16, 26, 36]) {
    for (const cz of [15, 25]) {
      addPillar(cx, cz, 1.35, 1.35, 6.2, 0, wallMatYellow);
    }
  }
  for (const px of [14, 24, 34, 42]) {
    for (const pz of [13, 22, 30]) {
      addPanel(px, 6.2, pz, 1.9, 0.65, 'steady');
    }
  }
  addLight(26, 5.4, 21, 0xfff0c2, 11, 34, 'steady');

  // ==========================================================================
  // ZONE 12: ALA DE LUCES MUERTAS (Dark Flickering East Wing) x:46..78, z:-18..34, h:3.6
  // ==========================================================================
  addFloor(46, 78, -18, 34, 0, 'damp');
  addCeiling(46, 78, -18, 34, 3.6, true);
  addWallZ(78, -18, 34, 0, 3.6, wallMatDark);
  addWallX(-18, 62, 78, 0, 3.6, wallMatDark);
  addWallX(34, 46, 78, 0, 3.6, wallMatDark, [{ min: 52, max: 57, height: 3.3 }]);

  // Partial divider partitions & utility shelves
  addWallZ(58, -10, 14, 0, 3.6, wallMatDark, [{ min: 0, max: 4.5, height: 3.1 }]);
  addWallX(16, 54, 72, 0, 3.6, wallMatDark);
  addWallZ(66, 20, 30, 0, 3.6, wallMatDark);
  addFilingCabinet(75.5, 0, -6, -Math.PI / 2);
  addFilingCabinet(75.5, 0, -5, -Math.PI / 2);

  for (let px = 52; px <= 74; px += 10) {
    for (let pz = -12; pz <= 28; pz += 10) {
      const m: FlickerPanelEntry['mode'] =
        (px + pz) % 20 === 0 ? 'dead' : px === 62 ? 'unstable' : 'dim';
      addPanel(px, 3.6, pz, 1.75, 0.56, m);
    }
  }
  addLight(60, 3.2, 4, 0xd8d094, 5.8, 24, 'unstable');
  addLight(68, 3.2, 24, 0xcac282, 4.5, 22, 'subtle');

  // ==========================================================================
  // ZONE 13: CORREDOR DE ESQUINAS EN ZIGZAG (SE L-Loop)
  // Band A: x:8..78, z:34..48   |   Band B: x:22..78, z:48..56   (h: 3.4)
  // ==========================================================================
  addFloor(8, 78, 34, 48, 0, 'main');
  addFloor(22, 78, 48, 56, 0, 'main');
  addCeiling(8, 78, 34, 48, 3.4);
  addCeiling(22, 78, 48, 56, 3.4);
  addWallZ(78, 34, 56, 0, 3.4, wallMatYellow);
  addWallX(56, 22, 78, 0, 3.4, wallMatYellow);
  addWallZ(22, 48, 56, 0, 3.4, wallMatYellow, [{ min: 50, max: 54, height: 3.2 }]);
  // Seal Z13 west side south of Z6 TV Room (z: 42..48)
  addWallZ(8, 42, 48, 0, 3.4, wallMatYellow);
  // Serpentine zigzag baffles creating authentic 90° turns
  addWallZ(18, 34, 43, 0, 3.4, wallMatYellow);
  addWallZ(32, 40, 56, 0, 3.4, wallMatYellow, [{ min: 48, max: 52, height: 3.1 }]);
  addWallZ(44, 34, 48, 0, 3.4, wallMatYellow, [{ min: 41, max: 45, height: 3.1 }]);
  addWallZ(58, 40, 56, 0, 3.4, wallMatYellow, [{ min: 49, max: 53, height: 3.1 }]);
  addWallZ(68, 34, 46, 0, 3.4, wallMatYellow);

  for (let px = 14; px <= 74; px += 10) {
    addPanel(px, 3.4, 40, 1.7, 0.56, px === 54 ? 'subtle' : 'steady');
    if (px >= 26) addPanel(px, 3.4, 52, 1.7, 0.56, 'dim');
  }
  addLight(38, 3.0, 42, 0xfff0c2, 7.5, 28, 'steady');
  addLight(66, 3.0, 46, 0xffe6aa, 6.2, 24, 'subtle');

  // ==========================================================================
  // ZONE 14: PASILLO DEL PERÍMETRO NORTE  x:-44..62, z:-84..-56, h:4.4
  // Long vanishing-point grand north corridor behind Void Room
  // ==========================================================================
  addFloor(-44, 62, -84, -56, 0, 'main');
  addCeiling(-44, 62, -84, -56, 4.4);
  addWallX(-84, -44, 62, 0, 4.4, wallMatYellow);
  addWallZ(-44, -84, -56, 0, 4.4, wallMatYellow);
  addWallZ(62, -84, -56, 0, 4.4, wallMatYellow);
  // South edge seals against Void Room (x: -16..16)
  addWallX(-56, -44, -16, 0, 4.4, wallMatYellow, [{ min: -38, max: -33, height: 3.5 }]);
  addWallX(-56, -16, 16, 0, 4.4, wallMatYellow);
  addWallX(-56, 16, 62, 0, 4.4, wallMatYellow, [{ min: 38, max: 43, height: 3.5 }]);

  // Rhythmic bay pillars creating dramatic perspective tunnel
  for (let px = -34; px <= 52; px += 12) {
    addPillar(px, -64, 1.3, 1.3, 4.4, 0, wallMatYellow);
    addPillar(px, -74, 1.3, 1.3, 4.4, 0, wallMatYellow);
  }
  // Low alcove dividers near outer wall
  addArchBox(-14, 2.2, -79, 0.45, 4.4, 8.5, wallMatYellow, 'stone', 4.6, true);
  addArchBox(14, 2.2, -79, 0.45, 4.4, 8.5, wallMatYellow, 'stone', 4.6, true);

  for (let px = -38; px <= 56; px += 10) {
    addPanel(px, 4.4, -69, 2.0, 0.65, px === 12 ? 'unstable' : px === -18 ? 'subtle' : 'steady');
  }
  addLight(0, 3.8, -69, 0xfff0c2, 9.5, 36, 'steady');
  addLight(-30, 3.8, -69, 0xffe8b8, 7.5, 28, 'subtle');
  addLight(36, 3.8, -69, 0xffe8b8, 7.5, 28, 'steady');

  // ==========================================================================
  // INSTANCED FLUORESCENT CEILING PANELS & C9 FESTIVE BULBS
  // ==========================================================================
  const panelGeo = trackGeo(new THREE.BoxGeometry(1, 0.08, 1));
  const panelMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const panelInst = new THREE.InstancedMesh(panelGeo, panelMat, panelSpecs.length);
  const dummy = new THREE.Object3D();
  panelSpecs.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(p.w, 1, p.d);
    dummy.updateMatrix();
    panelInst.setMatrixAt(idx, dummy.matrix);
    const col =
      p.mode === 'dead'
        ? new THREE.Color(0x464538)
        : p.mode === 'dim'
          ? new THREE.Color(0xb8b07d)
          : new THREE.Color(0xfffbe0);
    panelInst.setColorAt(idx, col);
    flickerPanels.push({
      index: idx,
      baseColor: col.clone(),
      phase: rng() * Math.PI * 2,
      speed: p.mode === 'unstable' ? 9 + rng() * 6 : 2.2 + rng() * 2.5,
      mode: p.mode,
    });
  });
  panelInst.instanceMatrix.needsUpdate = true;
  if (panelInst.instanceColor) panelInst.instanceColor.needsUpdate = true;
  group.add(panelInst);

  if (c9Positions.length > 0) {
    const bulbGeo = trackGeo(new THREE.SphereGeometry(0.068, 7, 6));
    const bulbMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, c9Positions.length);
    c9Positions.forEach((b, idx) => {
      dummy.position.copy(b.pos);
      dummy.scale.set(0.88, 1.25, 0.88);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(idx, dummy.matrix);
      bulbInst.setColorAt(idx, b.color);
    });
    bulbInst.instanceMatrix.needsUpdate = true;
    if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true;
    group.add(bulbInst);
  }

  // --- Shared Dynamic Physics Props (Synced over WebSocket) ---
  const propColorHex: Record<string, number> = {
    coral: 0xd96b52,
    mint: 0x5ab890,
    coconut: 0x916e4a,
    blue: 0x4b8ec7,
    gold: 0xdab43f,
  };
  for (const spec of BACKROOMS_OBJECT_SPECS) {
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: propColorHex[spec.colorVariant ?? 'coconut'] ?? 0x916e4a,
        roughness: 0.68,
        metalness: 0.08,
      }),
    );
    const geo =
      spec.kind === 'ball'
        ? trackGeo(new THREE.SphereGeometry(spec.radius, 18, 14))
        : trackGeo(new THREE.BoxGeometry(spec.radius * 2, (spec.halfHeight ?? spec.radius) * 2, spec.radius * 2));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(spec.x, spec.y, spec.z);
    group.add(mesh);
    dynamicProps.push({
      id: spec.id,
      kind: spec.kind,
      mesh,
      radius: spec.radius,
      halfHeight: spec.halfHeight,
      spawnPos: new THREE.Vector3(spec.x, spec.y, spec.z),
    });
  }

  // Subtle ambient bounce pad in the NW light-well pocket for vertical exploration fun
  const padGeo = trackGeo(new THREE.CylinderGeometry(1.3, 1.4, 0.26, 16));
  const padMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2b048, roughness: 0.55, metalness: 0.2 }));
  const padMesh = new THREE.Mesh(padGeo, padMat);
  const padX = -55.2 * SX;
  const padZ = -45.2 * SZ;
  padMesh.position.set(padX, 0.13, padZ);
  group.add(padMesh);
  bouncePads.push({
    id: 'br_nw_pad',
    x: padX,
    y: 0.22,
    z: padZ,
    radius: 1.5,
    impulseY: 16.5,
    mesh: padMesh,
    squash: 0,
  });
  colliders.push({
    kind: 'box',
    id: 'br_nw_pad_col',
    minX: padX - 1.25,
    maxX: padX + 1.25,
    minY: 0,
    maxY: 0.26,
    minZ: padZ - 1.25,
    maxZ: padZ + 1.25,
    surface: 'metal',
  });

  // --- Per-frame subtle fluorescent & bulb flicker animation ---
  const tmpColor = new THREE.Color();
  let accum = 0;

  return {
    id: 'backrooms',
    group,
    colliders,
    bouncePads,
    bells,
    dynamicProps,
    voteScreens,
    bgColor: 0x353219,
    fogColor: 0x353219,
    fogDensity: 0.0108,
    hemiSky: 0xd9d19c,
    hemiGround: 0x454020,
    hemiIntensity: 1.05,
    sunIntensity: 0.18,
    fallRespawnY: -10.5,
    voteBoardPos: brVoteScreen.center.clone(),
    updateVoteBoard: (vote: MapVoteState) => {
      brVoteScreen.update(vote, 'backrooms', null, null);
    },
    update: (dt: number, elapsed: number) => {
      accum += dt;
      // Subtle ambient flicker at ~20Hz to stay super lightweight
      if (accum < 0.05) return;
      accum = 0;

      for (const fl of flickerLights) {
        if (fl.mode === 'steady') continue;
        if (fl.mode === 'subtle') {
          fl.light.intensity = fl.baseIntensity * (0.94 + Math.sin(elapsed * fl.speed + fl.phase) * 0.06);
        } else if (fl.mode === 'unstable') {
          const wave = Math.sin(elapsed * fl.speed + fl.phase) * Math.sin(elapsed * 19.3 + fl.phase);
          fl.light.intensity = wave > 0.62 ? fl.baseIntensity * 0.18 : fl.baseIntensity * (0.85 + Math.sin(elapsed * 5) * 0.12);
        }
      }

      let colorChanged = false;
      for (const fp of flickerPanels) {
        if (fp.mode === 'unstable') {
          const wave = Math.sin(elapsed * fp.speed + fp.phase) * Math.sin(elapsed * 21.1 + fp.phase);
          const mult = wave > 0.65 ? 0.25 : 1.0;
          tmpColor.copy(fp.baseColor).multiplyScalar(mult);
          panelInst.setColorAt(fp.index, tmpColor);
          colorChanged = true;
        }
      }
      if (colorChanged && panelInst.instanceColor) {
        panelInst.instanceColor.needsUpdate = true;
      }
    },
    dispose: () => {
      voteScreens.forEach((vs) => vs.dispose());
      extraTextures.forEach((t) => t.dispose());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
