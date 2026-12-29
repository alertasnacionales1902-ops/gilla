import * as THREE from 'three';
import { WORLD_OBJECT_SPECS, type MapVoteState } from './netTypes';
import type { ProceduralTextureSet } from './textures';
import type {
  BellProp,
  BouncePad,
  DynamicPropDef,
  MapColliderDef,
  SurfaceType,
} from './types';

export interface MirrorSurface {
  frameGroup: THREE.Group;
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  normal: THREE.Vector3;
  width: number;
  height: number;
  material: THREE.MeshBasicMaterial;
}

import { createVoteScreen, type VoteScreenHandle } from './voteScreen';

export interface PlaygroundMap {
  id: 'playground' | 'backrooms';
  group: THREE.Group;
  colliders: MapColliderDef[];
  bouncePads: BouncePad[];
  bells: BellProp[];
  dynamicProps: DynamicPropDef[];
  mirror?: MirrorSurface;
  voteScreens?: VoteScreenHandle[];
  radioPos?: THREE.Vector3;
  updateRadio?: (dt: number, elapsed: number, playing: boolean) => void;
  bgColor: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunIntensity: number;
  fallRespawnY: number;
  voteBoardPos?: THREE.Vector3;
  updateVoteBoard?: (vote: MapVoteState) => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

function makeWedgeGeometry(
  width: number,
  height: number,
  depth: number,
  dir: '+x' | '-x' | '+z' | '-z',
): THREE.BufferGeometry {
  const hw = width / 2;
  const hd = depth / 2;
  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    ua: [number, number] = [0, 0],
    ub: [number, number] = [1, 0],
    uc: [number, number] = [0.5, 1],
  ) => {
    positions.push(...a, ...b, ...c);
    uvs.push(...ua, ...ub, ...uc);
  };

  const blb: [number, number, number] = [-hw, 0, -hd];
  const brb: [number, number, number] = [hw, 0, -hd];
  const flb: [number, number, number] = [-hw, 0, hd];
  const frb: [number, number, number] = [hw, 0, hd];
  const flt: [number, number, number] = [-hw, height, hd];
  const frt: [number, number, number] = [hw, height, hd];

  pushTri(blb, flt, brb, [0, 0], [0, 1], [1, 0]);
  pushTri(brb, flt, frt, [1, 0], [0, 1], [1, 1]);
  pushTri(frb, frt, flt, [0, 0], [0, 1], [1, 1]);
  pushTri(frb, flt, flb, [0, 0], [1, 1], [1, 0]);
  pushTri(blb, flb, flt, [0, 0], [1, 0], [1, 1]);
  pushTri(brb, frt, frb, [0, 0], [1, 1], [1, 0]);
  pushTri(blb, brb, frb, [0, 0], [1, 0], [1, 1]);
  pushTri(blb, frb, flb, [0, 0], [1, 1], [0, 1]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  if (dir === '-z') geo.rotateY(Math.PI);
  else if (dir === '+x') geo.rotateY(Math.PI / 2);
  else if (dir === '-x') geo.rotateY(-Math.PI / 2);

  geo.computeVertexNormals();
  return geo;
}

export function buildPlaygroundMap(textures: ProceduralTextureSet): PlaygroundMap {
  const group = new THREE.Group();
  const colliders: MapColliderDef[] = [];
  const bouncePads: BouncePad[] = [];
  const bells: BellProp[] = [];
  const dynamicProps: DynamicPropDef[] = [];
  const clouds: THREE.Group[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    extraTextures.push(t);
    return t;
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- MATERIALS ---
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.grassAlbedo,
      bumpMap: textures.grassBump,
      bumpScale: 0.04,
      roughness: 0.94,
    }),
  );
  const hillMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4f8c39, roughness: 0.95 }));
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodPlank,
      bumpMap: textures.woodBump,
      bumpScale: 0.035,
      roughness: 0.8,
    }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b472b,
      bumpMap: textures.woodBump,
      bumpScale: 0.03,
      roughness: 0.86,
    }),
  );
  const barkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.treeBark,
      bumpMap: textures.treeBarkBump,
      bumpScale: 0.06,
      roughness: 0.95,
    }),
  );
  const leafMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.leafCanopy, roughness: 0.88 }),
  );
  const pineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.stoneWall,
      bumpMap: textures.stoneBump,
      bumpScale: 0.05,
      roughness: 0.9,
    }),
  );
  const climbWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.climbRock,
      bumpMap: textures.stoneBump,
      bumpScale: 0.065,
      roughness: 0.84,
    }),
  );
  const cliffMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x767a6f, roughness: 0.94 }));
  const rampMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.rampStripe, roughness: 0.72 }),
  );
  const trimAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdf7c34, roughness: 0.55 }),
  );
  const tealAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b9d8f, roughness: 0.58 }),
  );
  const bounceTopMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.bounceTop, roughness: 0.42 }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.24, metalness: 0.88 }),
  );
  const coconutMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.coconutTex, roughness: 0.48 }),
  );
  const cubeCoralMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe66549, roughness: 0.52 }),
  );
  const cubeMintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4cc49c, roughness: 0.52 }),
  );
  const cubeBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4a90d9, roughness: 0.48 }),
  );
  const cubeGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe3b63a, roughness: 0.46 }),
  );

  // --- PROCEDURAL WINTER SPAWN HALL TEXTURES ---
  const makeSpawnFloorTex = () => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    // Warm beige concrete base
    ctx.fillStyle = '#c2b6a3';
    ctx.fillRect(0, 0, 512, 512);
    // Subtle concrete mottling
    for (let i = 0; i < 650; i++) {
      const x = (i * 197) % 512;
      const y = (i * 311) % 512;
      const r = 4 + (i % 16);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 118, 102, 0.08)' : 'rgba(220, 212, 198, 0.08)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Soft frost & snow-dust blotches matching the cozy winter hall reference
    for (let i = 0; i < 72; i++) {
      const x = (i * 139 + 41) % 512;
      const y = (i * 227 + 19) % 512;
      const rx = 20 + (i % 38);
      const ry = 12 + ((i * 3) % 24);
      const grad = ctx.createRadialGradient(x, y, 2, x, y, rx);
      grad.addColorStop(0, 'rgba(244, 248, 252, 0.48)');
      grad.addColorStop(0.55, 'rgba(235, 241, 246, 0.22)');
      grad.addColorStop(1, 'rgba(235, 241, 246, 0)');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    return trackTex(tex);
  };

  const makeSpawnWallTex = () => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#c8beaf';
    ctx.fillRect(0, 0, 512, 256);
    // Subtle plaster variation & soft lower grime gradient
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(180, 170, 155, 0.16)');
    g.addColorStop(0.5, 'rgba(255, 252, 245, 0.05)');
    g.addColorStop(1, 'rgba(92, 84, 76, 0.2)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 420; i++) {
      const x = (i * 173) % 512;
      const y = (i * 97) % 256;
      const r = 3 + (i % 14);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(120, 112, 100, 0.07)' : 'rgba(242, 236, 224, 0.08)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(2, 1);
    return trackTex(tex);
  };

  const makeSnowflakeTex = () => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.translate(64, 64);
    ctx.strokeStyle = '#ffe9a8';
    ctx.shadowColor = '#ffd270';
    ctx.shadowBlur = 12;
    ctx.lineCap = 'round';
    ctx.lineWidth = 6;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -44);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(-12, -34);
      ctx.moveTo(0, -24);
      ctx.lineTo(12, -34);
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.restore();
    }
    ctx.fillStyle = '#fff6d6';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const makeFrostedGlassTex = () => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 384;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 384);
    // Frosted icicle borders along bottom and top
    const topFrost = ctx.createLinearGradient(0, 0, 0, 95);
    topFrost.addColorStop(0, 'rgba(225, 240, 252, 0.72)');
    topFrost.addColorStop(1, 'rgba(225, 240, 252, 0)');
    ctx.fillStyle = topFrost;
    ctx.fillRect(0, 0, 512, 95);

    const botFrost = ctx.createLinearGradient(0, 384, 0, 270);
    botFrost.addColorStop(0, 'rgba(232, 244, 255, 0.85)');
    botFrost.addColorStop(1, 'rgba(232, 244, 255, 0)');
    ctx.fillStyle = botFrost;
    ctx.fillRect(0, 270, 512, 114);

    // Jagged icicles hanging from top edge
    ctx.fillStyle = 'rgba(238, 248, 255, 0.82)';
    for (let x = 8; x < 512; x += 22) {
      const len = 18 + ((x * 7) % 44);
      ctx.beginPath();
      ctx.moveTo(x - 7, 0);
      ctx.lineTo(x + 7, 0);
      ctx.lineTo(x, len);
      ctx.closePath();
      ctx.fill();
    }
    // Frost spikes up from bottom
    for (let x = 4; x < 512; x += 18) {
      const len = 24 + ((x * 11) % 52);
      ctx.beginPath();
      ctx.moveTo(x - 9, 384);
      ctx.lineTo(x + 9, 384);
      ctx.lineTo(x, 384 - len);
      ctx.closePath();
      ctx.fill();
    }
    // Subtle string light wire + colorful bulbs across upper glass
    const colors = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#ff9f43'];
    ctx.strokeStyle = 'rgba(40, 48, 56, 0.7)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 28);
    ctx.quadraticCurveTo(128, 72, 256, 36);
    ctx.quadraticCurveTo(384, 78, 512, 32);
    ctx.stroke();
    for (let i = 0; i < 14; i++) {
      const t = (i + 0.5) / 14;
      const lx = t * 512;
      const localT = t < 0.5 ? t * 2 : (t - 0.5) * 2;
      const ly = t < 0.5
        ? 28 + Math.sin(localT * Math.PI) * 26
        : 36 + Math.sin(localT * Math.PI) * 24;
      const col = colors[i % colors.length];
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(lx, ly + 6, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  // Vote screen is created via createVoteScreen inside Spawn Hall section below.
  let spawnVoteScreenRef: VoteScreenHandle | null = null;
  const updateVoteBoard = (vote?: MapVoteState) => {
    spawnVoteScreenRef?.update(vote ?? null, 'playground', null, null);
  };

  const makeGalleryBoardTex = () => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 320;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#2d3136';
    ctx.fillRect(0, 0, 512, 320);
    ctx.strokeStyle = '#1b1d20';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 498, 306);
    ctx.fillStyle = '#e8dec8';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GILLA MEMORIES', 256, 38);
    // Grid of warm framed winter photos
    const cols = 4;
    const rows = 2;
    const cardW = 102;
    const cardH = 92;
    const palettes = [
      ['#6b92b5', '#eef4fa'],
      ['#4d7d4f', '#d7ead1'],
      ['#c98c53', '#f4dcc0'],
      ['#5c6d80', '#e4ecf2'],
      ['#78648f', '#e7dff0'],
      ['#4b8580', '#d1ebe8'],
      ['#a6695b', '#f2dcd6'],
      ['#5a7852', '#e1ecd9'],
    ];
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const idx = r * cols + col;
        const x = 32 + col * 116;
        const y = 62 + r * 112;
        ctx.fillStyle = '#dfd6c1';
        ctx.fillRect(x - 4, y - 4, cardW + 8, cardH + 8);
        const [sky, hill] = palettes[idx];
        ctx.fillStyle = sky;
        ctx.fillRect(x, y, cardW, cardH * 0.6);
        ctx.fillStyle = hill;
        ctx.fillRect(x, y + cardH * 0.6, cardW, cardH * 0.4);
        ctx.fillStyle = '#3da828';
        ctx.beginPath();
        ctx.arc(x + cardW * 0.5, y + cardH * 0.54, 12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const makeWelcomeSignTex = () => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 192;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#1d2226';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = '#d4b46c';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 184);
    ctx.fillStyle = '#f6e7c4';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OUTSIDE', 128, 54);
    ctx.fillStyle = '#a8d99c';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('PLAYGROUND', 128, 86);
    ctx.fillStyle = '#d5dfe8';
    ctx.font = '15px sans-serif';
    ctx.fillText('MIRROR · CANYON · TREES', 128, 126);
    ctx.fillText('ESC: VOICE & ROOMS', 128, 154);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const spawnFloorMat = trackMat(
    new THREE.MeshStandardMaterial({ map: makeSpawnFloorTex(), roughness: 0.88, metalness: 0.02 }),
  );
  const spawnWallMat = trackMat(
    new THREE.MeshStandardMaterial({ map: makeSpawnWallTex(), roughness: 0.9, metalness: 0.02 }),
  );
  const spawnCeilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xbcb3a4, roughness: 0.92 }),
  );
  const baseboardMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.72 }),
  );
  const kioskGreenMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1d4a3a, roughness: 0.56 }),
  );
  const snowDriftMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xebf2f7, roughness: 0.95 }),
  );
  const snowflakeMat = trackMat(
    new THREE.MeshBasicMaterial({ map: makeSnowflakeTex(), transparent: true, depthWrite: false }),
  );
  const frostedGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: makeFrostedGlassTex(),
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0.76,
      roughness: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  const galleryBoardMat = trackMat(
    new THREE.MeshBasicMaterial({ map: makeGalleryBoardTex() }),
  );
  const welcomeSignMat = trackMat(
    new THREE.MeshBasicMaterial({ map: makeWelcomeSignTex() }),
  );
  const panelLightFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.6 }),
  );
  const panelLightGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfff3dc }),
  );
  const wreathMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2c5c32, roughness: 0.85 }),
  );
  const redRibbonMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb83333, roughness: 0.55 }),
  );

  // --- HELPER BUILDERS ---
  const addBox = (
    id: string,
    cx: number,
    minY: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    surface: SurfaceType,
    climbable = false,
    addTrim = false,
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(cx, minY + h / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (addTrim) {
      const trim = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.14, 0.16, d + 0.14)),
        trimAccentMat,
      );
      trim.position.set(cx, minY + h - 0.08, cz);
      trim.receiveShadow = true;
      group.add(trim);
    }

    colliders.push({
      kind: 'box',
      id,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY,
      maxY: minY + h,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      surface,
      climbable,
    });
  };

  const addClimbStrips = (x: number, y: number, z: number, h: number, w: number, rotY = 0) => {
    const stripGeo = trackGeo(new THREE.BoxGeometry(w * 0.76, 0.18, 0.22));
    const sg = new THREE.Group();
    sg.position.set(x, y, z);
    sg.rotation.y = rotY;
    for (let sy = 1.6; sy < h - 0.5; sy += 1.6) {
      const bar = new THREE.Mesh(stripGeo, trimAccentMat);
      bar.position.y = sy;
      bar.castShadow = true;
      sg.add(bar);
    }
    group.add(sg);
  };

  const addRamp = (
    id: string,
    cx: number,
    baseY: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    dir: '+x' | '-x' | '+z' | '-z',
    surface: SurfaceType = 'wood',
  ) => {
    const isX = dir === '+x' || dir === '-x';
    const mesh = new THREE.Mesh(
      trackGeo(makeWedgeGeometry(isX ? d : w, h, isX ? w : d, dir)),
      rampMat,
    );
    mesh.position.set(cx, baseY, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    colliders.push({
      kind: 'ramp',
      id,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      baseY,
      topY: baseY + h,
      dir,
      surface,
    });
  };

  const addCylinder = (
    id: string,
    x: number,
    minY: number,
    z: number,
    radius: number,
    h: number,
    mat: THREE.Material,
    surface: SurfaceType,
    climbable = false,
  ) => {
    const mesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 0.96, radius, h, 18)),
      mat,
    );
    mesh.position.set(x, minY + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    colliders.push({
      kind: 'cylinder',
      id,
      x,
      z,
      radius,
      minY,
      maxY: minY + h,
      surface,
      climbable,
    });
  };

  const addBouncePad = (
    id: string,
    x: number,
    y: number,
    z: number,
    radius = 1.75,
    impulseY = 20.5,
    impulseForward = 0,
  ) => {
    const padGroup = new THREE.Group();
    padGroup.position.set(x, y, z);

    const stem = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius * 0.55, radius * 0.72, 0.55, 16)),
      darkWoodMat,
    );
    stem.position.y = 0.27;
    stem.castShadow = true;
    padGroup.add(stem);

    const cap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius, radius * 0.92, 0.34, 24)),
      bounceTopMat,
    );
    cap.position.y = 0.52;
    cap.castShadow = true;
    cap.receiveShadow = true;
    padGroup.add(cap);

    const rim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius * 0.96, 0.08, 10, 24)).rotateX(Math.PI / 2),
      brassMat,
    );
    rim.position.y = 0.55;
    padGroup.add(rim);

    group.add(padGroup);

    bouncePads.push({
      id,
      x,
      y: y + 0.55,
      z,
      radius,
      impulseY,
      impulseForward,
      mesh: padGroup,
      squash: 0,
    });
  };

  const addBell = (id: string, x: number, y: number, z: number, label: string) => {
    const bg = new THREE.Group();
    bg.position.set(x, y, z);

    const postGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 2.9, 10));
    const p1 = new THREE.Mesh(postGeo, darkWoodMat);
    p1.position.set(-0.85, 1.45, 0);
    const p2 = new THREE.Mesh(postGeo, darkWoodMat);
    p2.position.set(0.85, 1.45, 0);
    const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 0.24, 0.28)), darkWoodMat);
    beam.position.set(0, 2.85, 0);
    bg.add(p1, p2, beam);

    const pivot = new THREE.Group();
    pivot.position.set(0, 2.75, 0);
    const bellPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.18, -0.05),
      new THREE.Vector2(0.28, -0.35),
      new THREE.Vector2(0.36, -0.72),
      new THREE.Vector2(0.52, -0.98),
      new THREE.Vector2(0.46, -1.04),
    ];
    const bellMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(bellPts, 20)), brassMat);
    bellMesh.castShadow = true;
    pivot.add(bellMesh);
    const clapper = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.12, 12, 10)), darkWoodMat);
    clapper.position.set(0, -1.06, 0);
    pivot.add(clapper);
    bg.add(pivot);

    group.add(bg);

    bells.push({
      id,
      label,
      position: new THREE.Vector3(x, y + 1.85, z),
      radius: 1.5,
      cooldown: 0,
      activated: false,
      ringTimer: 0,
      mesh: pivot,
    });
  };

  const addGiantTree = (
    id: string,
    x: number,
    z: number,
    radius: number,
    height: number,
    canopyHeight: number,
  ) => {
    addCylinder(id, x, 0, z, radius, height, barkMat, 'bark', true);
    const rootGeo = trackGeo(new THREE.ConeGeometry(radius * 0.72, 2.2, 7));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.3;
      const root = new THREE.Mesh(rootGeo, barkMat);
      root.position.set(x + Math.cos(a) * radius * 0.9, 0.7, z + Math.sin(a) * radius * 0.9);
      root.rotation.z = -Math.cos(a) * 0.45;
      root.rotation.x = Math.sin(a) * 0.45;
      group.add(root);
    }
    const puffGeo = trackGeo(new THREE.IcosahedronGeometry(radius * 3.1, 1));
    [
      [0, canopyHeight, 0, 1.15],
      [radius * 1.9, canopyHeight - 0.8, 0.6, 0.88],
      [-radius * 1.8, canopyHeight - 0.5, -1.0, 0.92],
      [0.4, canopyHeight + 2.1, -0.5, 0.82],
    ].forEach(([ox, oy, oz, sc]) => {
      const puff = new THREE.Mesh(puffGeo, leafMat);
      puff.position.set(x + ox, oy, z + oz);
      puff.scale.set(sc * 1.15, sc * 0.78, sc * 1.15);
      puff.castShadow = true;
      puff.receiveShadow = true;
      group.add(puff);
    });
  };

  // --- SKY DOME ---
  const skyGeo = trackGeo(new THREE.SphereGeometry(280, 28, 20));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x4f9be0) },
        horizonColor: { value: new THREE.Color(0xd7ecda) },
        sunDir: { value: new THREE.Vector3(0.55, 0.62, 0.56).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y * 1.15, 0.0, 1.0);
          vec3 col = mix(horizonColor, topColor, pow(h, 0.58));
          float sunDot = max(dot(dir, sunDir), 0.0);
          col += vec3(1.0, 0.94, 0.78) * pow(sunDot, 18.0) * 0.35;
          col += vec3(1.0, 0.98, 0.9) * smoothstep(0.996, 0.999, sunDot) * 0.85;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // --- CLOUDS ---
  const cloudGeo = trackGeo(new THREE.IcosahedronGeometry(3.4, 1));
  const cloudMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf9fcf7, roughness: 0.95 }));
  for (let i = 0; i < 11; i++) {
    const cg = new THREE.Group();
    const angle = (i / 11) * Math.PI * 2;
    const rad = 60 + (i % 3) * 34;
    cg.position.set(Math.cos(angle) * rad, 42 + (i % 4) * 5, Math.sin(angle) * rad);
    for (let j = 0; j < 4; j++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.position.set((j - 1.5) * 3.1, (j % 2) * 1.2, ((j * 7) % 3 - 1) * 1.4);
      m.scale.set(1.25 - Math.abs(j - 1.5) * 0.16, 0.62, 0.92);
      cg.add(m);
    }
    cg.userData = { speed: 0.9 + (i % 3) * 0.45 };
    clouds.push(cg);
    group.add(cg);
  }

  // --- GROUND ---
  const ground = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(210, 48)).rotateX(-Math.PI / 2), grassMat);
  ground.receiveShadow = true;
  group.add(ground);

  // =========================================================================
  // 1. CENTRAL TRAINING DECK + REAL WORKING VR MIRROR
  // =========================================================================
  addBox('central_deck', 0, 0, 0, 16, 0.42, 16, woodMat, 'wood');
  addRamp('central_ramp_n', 0, 0, -9.5, 6.2, 0.42, 3.0, '+z');
  addRamp('central_ramp_s', 0, 0, 9.5, 6.2, 0.42, 3.0, '-z');
  addRamp('central_ramp_e', 9.5, 0, 0, 3.0, 0.42, 6.2, '-x');
  addRamp('central_ramp_w', -9.5, 0, 0, 3.0, 0.42, 6.2, '+x');

  // === REAL WORKING GORILLA TAG MIRROR (Check out your Gilla arms & face live!) ===
  const mirrorW = 4.2;
  const mirrorH = 3.2;
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(-4.8, 0.42 + mirrorH * 0.5 + 0.16, -3.4);
  mirrorGroup.rotation.y = Math.PI * 0.18;
  group.add(mirrorGroup);

  // Timber frame backing
  const frameBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(mirrorW + 0.45, mirrorH + 0.45, 0.24)),
    darkWoodMat,
  );
  frameBack.position.z = -0.14;
  frameBack.castShadow = true;
  frameBack.receiveShadow = true;
  mirrorGroup.add(frameBack);

  const frameAccent = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(mirrorW + 0.22, mirrorH + 0.22, 0.16)),
    brassMat,
  );
  frameAccent.position.z = -0.09;
  mirrorGroup.add(frameAccent);

  // Mirror surface mesh (texture assigned dynamically by engine's planar WebGLRenderTarget!)
  const mirrorMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.FrontSide,
    }),
  );
  const mirrorMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(mirrorW, mirrorH)), mirrorMat);
  mirrorMesh.position.z = 0.01;
  // Flip X UV so reflection reads naturally like a real mirror!
  const mUv = mirrorMesh.geometry.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < mUv.count; i++) {
    mUv.setX(i, 1 - mUv.getX(i));
  }
  mUv.needsUpdate = true;
  mirrorGroup.add(mirrorMesh);

  // Mirror stand feet
  const footGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.26, 1.1));
  const f1 = new THREE.Mesh(footGeo, darkWoodMat);
  f1.position.set(-mirrorW * 0.42, -mirrorH * 0.5 - 0.12, -0.12);
  const f2 = new THREE.Mesh(footGeo, darkWoodMat);
  f2.position.set(mirrorW * 0.42, -mirrorH * 0.5 - 0.12, -0.12);
  mirrorGroup.add(f1, f2);

  // Header sign plate ("MIRROR")
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256;
  signCanvas.height = 64;
  const sCtx = signCanvas.getContext('2d')!;
  sCtx.fillStyle = '#3b281a';
  sCtx.fillRect(0, 0, 256, 64);
  sCtx.strokeStyle = '#f4c44e';
  sCtx.lineWidth = 4;
  sCtx.strokeRect(4, 4, 248, 56);
  sCtx.fillStyle = '#f8f5e8';
  sCtx.font = 'bold 30px sans-serif';
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText('MIRROR', 128, 34);
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMat = trackMat(new THREE.MeshBasicMaterial({ map: signTex }));
  const signMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.75, 0.44)), signMat);
  signMesh.position.set(0, mirrorH * 0.5 + 0.44, 0.02);
  mirrorGroup.add(signMesh);

  // Compute world mirror plane center & normal
  mirrorGroup.updateMatrixWorld(true);
  const mirrorCenter = new THREE.Vector3();
  mirrorMesh.getWorldPosition(mirrorCenter);
  const mirrorNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(
    mirrorMesh.getWorldQuaternion(new THREE.Quaternion()),
  ).normalize();

  // Dynamic Rapier physics objects built from WORLD_OBJECT_SPECS (synced per room via server!)
  const dynamicMatFor = (variant?: string, kind?: 'ball' | 'cube') => {
    if (variant === 'coral') return cubeCoralMat;
    if (variant === 'mint') return cubeMintMat;
    if (variant === 'blue') return cubeBlueMat;
    if (variant === 'gold') return cubeGoldMat;
    return kind === 'ball' ? coconutMat : cubeCoralMat;
  };
  for (const spec of WORLD_OBJECT_SPECS) {
    const geo =
      spec.kind === 'ball'
        ? trackGeo(new THREE.SphereGeometry(spec.radius, 18, 14))
        : trackGeo(
            new THREE.BoxGeometry(
              spec.radius * 2,
              (spec.halfHeight ?? spec.radius) * 2,
              spec.radius * 2,
            ),
          );
    const mesh = new THREE.Mesh(geo, dynamicMatFor(spec.colorVariant, spec.kind));
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    dynamicProps.push({
      id: spec.id,
      kind: spec.kind,
      radius: spec.radius,
      halfHeight: spec.halfHeight,
      mesh,
      spawnPos: new THREE.Vector3(spec.x, spec.y, spec.z),
    });
  }

  // Low hand-push training blocks right around the central meadow
  addBox('train_box_1', 12.5, 0, -9, 3.4, 1.35, 3.4, stoneMat, 'stone', true, true);
  addBox('train_box_2', 15.8, 0, -13, 3.0, 2.6, 3.0, stoneMat, 'stone', true, true);
  addBox('train_box_3', -13.8, 0, 9.5, 3.4, 1.4, 3.4, stoneMat, 'stone', true, true);

  // =========================================================================
  // 1B. ENLARGED COZY WINTER INDOOR SPAWN HALL (40m x 28m x 7.2m!)
  // =========================================================================
  const shMinX = -20;
  const shMaxX = 20;
  const shMinZ = 14;
  const shMaxZ = 42;
  const shW = shMaxX - shMinX; // 40m wide!
  const shD = shMaxZ - shMinZ; // 28m deep!
  const shCx = (shMinX + shMaxX) * 0.5; // 0
  const shCz = (shMinZ + shMaxZ) * 0.5; // 28
  const shFloorTop = 0.05;
  const shCeilY = 7.25;
  const shWallH = shCeilY - shFloorTop;

  // Floor slab (matches SPAWN_POINTS y = 0.05) + wide front & rear threshold aprons
  addBox('spawn_floor', shCx, -0.35, shCz, shW + 0.8, 0.4, shD + 0.8, spawnFloorMat, 'stone');
  addBox('spawn_apron_n', 0, -0.15, 12.4, 8.6, 0.2, 3.4, spawnFloorMat, 'stone');
  addBox('spawn_apron_s', 0, -0.15, 44.5, 8.6, 0.2, 5.2, spawnFloorMat, 'stone');

  // Tall flat ceiling slab
  addBox('spawn_ceiling', shCx, shCeilY, shCz, shW + 0.9, 0.5, shD + 0.9, spawnCeilMat, 'stone');

  // Prominent horizontal cross-beam across ceiling (y: 5.75..7.25)
  addBox('spawn_beam', shCx, 5.75, 27.6, shW, 1.5, 1.45, spawnWallMat, 'stone', true);
  // Decorative glowing golden snowflakes along the massive cross-beam (both faces!)
  const flakeGeo = trackGeo(new THREE.PlaneGeometry(0.92, 0.92));
  [-15.5, -10.5, -5.5, -0.5, 4.5, 9.5, 14.5].forEach((fx, i) => {
    const f1 = new THREE.Mesh(flakeGeo, snowflakeMat);
    f1.position.set(fx, 6.45 + (i % 2 === 0 ? 0.14 : -0.18), 28.34);
    const f2 = new THREE.Mesh(flakeGeo, snowflakeMat);
    f2.position.set(fx, 6.45 + (i % 2 === 0 ? -0.16 : 0.16), 26.86);
    f2.rotation.y = Math.PI;
    group.add(f1, f2);
  });

  // Recessed square ceiling panel lights (spaced cleanly across the grand hall)
  const addCeilingLight = (lx: number, lz: number, addPointLight: boolean, intensity = 11.5) => {
    const lg = new THREE.Group();
    lg.position.set(lx, shCeilY - 0.05, lz);
    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.1, 2.15)), panelLightFrameMat);
    const glow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.88, 1.88)).rotateX(Math.PI / 2), panelLightGlowMat);
    glow.position.y = -0.06;
    lg.add(frame, glow);
    group.add(lg);
    if (addPointLight) {
      const pl = new THREE.PointLight(0xffe9c7, intensity, 30, 1.25);
      pl.position.set(lx, shCeilY - 0.65, lz);
      group.add(pl);
    }
  };
  addCeilingLight(-10.5, 20.5, true, 12.5);
  addCeilingLight(10.5, 20.5, true, 11.5);
  addCeilingLight(-10.5, 34.5, true, 12.0);
  addCeilingLight(10.5, 34.5, true, 11.5);
  addCeilingLight(0, 20.5, false);
  addCeilingLight(0, 34.5, false);
  addCeilingLight(-10.5, 27.6, false);
  addCeilingLight(10.5, 27.6, false);

  // North wall (z = 14) with wide central recessed doorway (x: -3.2..3.2, y: 0.05..4.6)
  addBox('spawn_wall_n_l', -11.6, shFloorTop, shMinZ, 16.8, shWallH, 0.65, spawnWallMat, 'stone', true);
  addBox('spawn_wall_n_r', 11.6, shFloorTop, shMinZ, 16.8, shWallH, 0.65, spawnWallMat, 'stone', true);
  addBox('spawn_wall_n_top', 0, 4.6, shMinZ, 6.4, shCeilY - 4.6, 0.65, spawnWallMat, 'stone');
  // Dark doorway trim + flanking warm wall sconces
  const doorTrimL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 4.6, 0.86)), baseboardMat);
  doorTrimL.position.set(-3.24, shFloorTop + 2.3, shMinZ);
  const doorTrimR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 4.6, 0.86)), baseboardMat);
  doorTrimR.position.set(3.24, shFloorTop + 2.3, shMinZ);
  const doorTrimT = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.72, 0.28, 0.86)), baseboardMat);
  doorTrimT.position.set(0, 4.62, shMinZ);
  group.add(doorTrimL, doorTrimR, doorTrimT);
  [-4.2, 4.2].forEach((sx) => {
    const sconceBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.56, 0.3)), panelLightFrameMat);
    sconceBox.position.set(sx, 3.3, shMinZ + 0.45);
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.17, 10, 8)), panelLightGlowMat);
    bulb.position.set(sx, 3.3, shMinZ + 0.56);
    const sLight = new THREE.PointLight(0xffb85e, 6.0, 12, 1.6);
    sLight.position.set(sx, 3.3, shMinZ + 1.2);
    group.add(sconceBox, bulb, sLight);
  });

  // Interactive Hand-Touch Map Voting Screen on back/north wall (left of doorway)
  const spawnVoteScreen = createVoteScreen({
    position: new THREE.Vector3(-9.4, 2.05, shMinZ + 0.56),
    rotationY: 0,
    width: 5.2,
    height: 2.6,
    withStandPosts: true,
    frameColor: 0x26313a,
  });
  spawnVoteScreenRef = spawnVoteScreen;
  group.add(spawnVoteScreen.group);
  const voteBoardPos = spawnVoteScreen.center.clone();

  // Subtle floor mat zone in front of the voting screen
  const voteMatMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(5.6, 2.1)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x2a3b45, roughness: 0.92 })),
  );
  voteMatMesh.rotation.x = -Math.PI / 2;
  voteMatMesh.position.set(-9.4, shFloorTop + 0.015, shMinZ + 1.8);
  group.add(voteMatMesh);

  // --- Vintage Spawn Radio / Boombox on Wooden Crate Stand (touch to toggle music!) ---
  const radioCrateX = 9.2;
  const radioCrateZ = 22.8;
  addBox('spawn_radio_crate', radioCrateX, shFloorTop, radioCrateZ, 1.45, 0.96, 0.95, darkWoodMat, 'wood', true);

  const radioGroup = new THREE.Group();
  radioGroup.position.set(radioCrateX, shFloorTop + 0.96, radioCrateZ);
  radioGroup.rotation.y = -0.45;

  const rBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.52, metalness: 0.35 }));
  const rTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2cbd2, roughness: 0.35, metalness: 0.65 }));
  const rWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6e4727, roughness: 0.72 }));
  const rConeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.85 }));
  const rDialMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffc857 }));
  const rLedMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x56f062 }));

  const rBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.58, 0.44)), rBodyMat);
  rBody.position.set(0, 0.29, 0);
  const rSideL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.6, 0.46)), rWoodMat);
  rSideL.position.set(-0.6, 0.29, 0);
  const rSideR = rSideL.clone();
  rSideR.position.x = 0.6;
  const rHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.055, 0.06)), rTrimMat);
  rHandle.position.set(0, 0.7, 0);
  const rPostL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.14, 0.055)), rTrimMat);
  rPostL.position.set(-0.36, 0.62, 0);
  const rPostR = rPostL.clone();
  rPostR.position.x = 0.36;

  // Dual speaker cones
  const speakerL = new THREE.Group();
  speakerL.position.set(-0.33, 0.26, 0.225);
  const ringGeo = trackGeo(new THREE.TorusGeometry(0.16, 0.022, 8, 20));
  const coneGeo = trackGeo(new THREE.CircleGeometry(0.15, 18));
  speakerL.add(new THREE.Mesh(ringGeo, rTrimMat), new THREE.Mesh(coneGeo, rConeMat));
  const speakerR = speakerL.clone();
  speakerR.position.x = 0.33;

  // Glowing amber tuner dial + cassette bay + status LED
  const rDial = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.4, 0.1)), rDialMat);
  rDial.position.set(0, 0.44, 0.226);
  const rCassette = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.18, 0.03)), rTrimMat);
  rCassette.position.set(0, 0.22, 0.22);
  const rLed = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.022, 8, 8)), rLedMat);
  rLed.position.set(0.22, 0.51, 0.225);

  // Telescopic chrome antenna
  const rAntenna = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.015, 0.85, 6)), rTrimMat);
  rAntenna.position.set(0.42, 0.9, -0.14);
  rAntenna.rotation.z = -0.32;

  radioGroup.add(rBody, rSideL, rSideR, rHandle, rPostL, rPostR, speakerL, speakerR, rDial, rCassette, rLed, rAntenna);
  group.add(radioGroup);

  const radioPos = new THREE.Vector3(radioCrateX, shFloorTop + 1.25, radioCrateZ);
  const updateRadio = (_dt: number, elapsed: number, playing: boolean) => {
    if (playing) {
      const pulse = 1 + Math.pow(Math.abs(Math.sin(elapsed * Math.PI * 1.46)), 4) * 0.14;
      speakerL.scale.set(pulse, pulse, 1);
      speakerR.scale.set(pulse, pulse, 1);
      rDialMat.color.setHex(0xffc857);
      rLedMat.color.setHex(0x56f062);
    } else {
      speakerL.scale.set(1, 1, 1);
      speakerR.scale.set(1, 1, 1);
      rDialMat.color.setHex(0x4b4228);
      rLedMat.color.setHex(0x4f2323);
    }
  };

  const sideSign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 1.95)), welcomeSignMat);
  sideSign.position.set(7.4, 3.1, shMinZ + 0.36);
  group.add(sideSign);

  // Dark crates near left corner of poll board (echoing reference image)
  addBox('spawn_poll_crate', -17.2, shFloorTop, 16.0, 1.9, 1.35, 1.6, baseboardMat, 'wood', true);

  // South wall (z = 42) with wide rear doorway (x: -3.4..3.4, y: 0.05..4.6) out to South Parkour
  addBox('spawn_wall_s_l', -11.7, shFloorTop, shMaxZ, 16.6, shWallH, 0.65, spawnWallMat, 'stone', true);
  addBox('spawn_wall_s_r', 11.7, shFloorTop, shMaxZ, 16.6, shWallH, 0.65, spawnWallMat, 'stone', true);
  addBox('spawn_wall_s_top', 0, 4.6, shMaxZ, 6.8, shCeilY - 4.6, 0.65, spawnWallMat, 'stone');
  const sDoorL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 4.6, 0.86)), baseboardMat);
  sDoorL.position.set(-3.44, shFloorTop + 2.3, shMaxZ);
  const sDoorR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 4.6, 0.86)), baseboardMat);
  sDoorR.position.set(3.44, shFloorTop + 2.3, shMaxZ);
  const sDoorT = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.12, 0.28, 0.86)), baseboardMat);
  sDoorT.position.set(0, 4.62, shMaxZ);
  group.add(sDoorL, sDoorR, sDoorT);

  // East wall (x = +20) with large framed winter photo gallery wall + green reception counter/kiosk
  addBox('spawn_wall_e', shMaxX, shFloorTop, shCz, 0.65, shWallH, shD + 0.6, spawnWallMat, 'stone', true);
  const galleryFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 3.8, 6.4)), baseboardMat);
  galleryFrame.position.set(shMaxX - 0.42, 3.25, 21.8);
  const galleryFace = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.1, 3.56)), galleryBoardMat);
  galleryFace.position.set(shMaxX - 0.55, 3.25, 21.8);
  galleryFace.rotation.y = -Math.PI / 2;
  group.add(galleryFrame, galleryFace);

  // Green reception kiosk/counter on the right side (generously scaled)
  addBox('spawn_kiosk_base', 16.8, shFloorTop, 32.8, 2.6, 1.75, 5.8, kioskGreenMat, 'wood', true);
  addBox('spawn_kiosk_top', 16.65, 1.8, 32.8, 3.0, 0.18, 6.1, darkWoodMat, 'wood');
  addBox('spawn_kiosk_side', 17.65, 1.98, 30.2, 0.72, 2.2, 0.72, kioskGreenMat, 'wood');
  addBox('spawn_kiosk_side_r', 17.65, 1.98, 35.4, 0.72, 2.2, 0.72, kioskGreenMat, 'wood');

  // West wall (x = -20) with TWO GIANT FROSTED WINDOWS looking out at a snowy winter courtyard
  addBox('spawn_wall_w_front', shMinX, shFloorTop, 17.0, 0.65, shWallH, 6.0, spawnWallMat, 'stone', true);
  addBox('spawn_wall_w_pillar', shMinX, shFloorTop, 28.0, 0.75, shWallH, 2.8, spawnWallMat, 'stone', true);
  addBox('spawn_wall_w_back', shMinX, shFloorTop, 39.0, 0.65, shWallH, 6.0, spawnWallMat, 'stone', true);
  addBox('spawn_wall_w_top', shMinX, 5.3, 28.0, 0.7, shCeilY - 5.3, 18.0, spawnWallMat, 'stone');
  colliders.push({
    kind: 'box',
    id: 'spawn_window_glass_l',
    minX: shMinX - 0.22,
    maxX: shMinX + 0.22,
    minY: shFloorTop,
    maxY: 5.3,
    minZ: 20.0,
    maxZ: 36.0,
    surface: 'stone',
  });
  const winPaneGeo = trackGeo(new THREE.PlaneGeometry(6.6, 5.25));
  [23.3, 32.7].forEach((wz, idx) => {
    const pane = new THREE.Mesh(winPaneGeo, frostedGlassMat);
    pane.position.set(shMinX + 0.12, shFloorTop + 2.62, wz);
    pane.rotation.y = Math.PI / 2;
    group.add(pane);
    const gf = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.86, 0.86)), snowflakeMat);
    gf.position.set(shMinX + 0.18, 3.6 - (idx % 2) * 0.6, wz + (idx === 0 ? -0.9 : 0.8));
    gf.rotation.y = Math.PI / 2;
    group.add(gf);
  });
  // Festive evergreen wreath between the two giant windows
  const wreath = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.58, 0.18, 10, 20)), wreathMat);
  wreath.position.set(shMinX + 0.48, 3.4, 28.0);
  wreath.rotation.y = Math.PI / 2;
  const bow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.36, 0.42)), redRibbonMat);
  bow.position.set(shMinX + 0.58, 2.86, 28.0);
  group.add(wreath, bow);

  // Snowy Winter Courtyard Diorama outside the giant frosted windows (x: -29..-20.3)
  const snowSkyMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xb6cce0 }));
  const snowFloorExt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.0, 0.25, 22.0)), snowDriftMat);
  snowFloorExt.position.set(-24.8, 0.0, 28.0);
  const snowBackWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 7.6, 22.0)), snowSkyMat);
  snowBackWall.position.set(-29.2, 3.7, 28.0);
  const snowSideN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 7.6, 0.5)), snowSkyMat);
  snowSideN.position.set(-24.8, 3.7, 17.0);
  const snowSideS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 7.6, 0.5)), snowSkyMat);
  snowSideS.position.set(-24.8, 3.7, 39.0);
  const snowRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.3, 0.35, 22.3)), snowSkyMat);
  snowRoof.position.set(-24.8, 7.4, 28.0);
  group.add(snowFloorExt, snowBackWall, snowSideN, snowSideS, snowRoof);
  const extShelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.3, 9.6)), darkWoodMat);
  extShelf.position.set(-27.6, 2.6, 24.5);
  const extShelfSnow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 0.14, 9.7)), snowDriftMat);
  extShelfSnow.position.set(-27.6, 2.8, 24.5);
  const sled = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.2, 0.35, 2.2)), redRibbonMat);
  sled.position.set(-24.0, 0.35, 33.5);
  sled.rotation.y = 0.28;
  group.add(extShelf, extShelfSnow, sled);
  const courtyardLight = new THREE.PointLight(0xd2e9ff, 12.0, 22, 1.2);
  courtyardLight.position.set(-24.0, 5.4, 28.0);
  group.add(courtyardLight);

  // Dark slate baseboard trim wrapping interior base of walls
  const addBaseboard = (bx: number, bz: number, bw: number, bd: number) => {
    const bb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bw, 0.38, bd)), baseboardMat);
    bb.position.set(bx, shFloorTop + 0.19, bz);
    group.add(bb);
  };
  addBaseboard(-11.6, shMinZ + 0.36, 16.8, 0.14);
  addBaseboard(11.6, shMinZ + 0.36, 16.8, 0.14);
  addBaseboard(-11.7, shMaxZ - 0.36, 16.6, 0.14);
  addBaseboard(11.7, shMaxZ - 0.36, 16.6, 0.14);
  addBaseboard(shMaxX - 0.36, shCz, 0.14, shD);
  addBaseboard(shMinX + 0.36, 17.0, 0.14, 6.0);
  addBaseboard(shMinX + 0.40, 28.0, 0.16, 2.9);
  addBaseboard(shMinX + 0.36, 39.0, 0.14, 6.0);

  // Cozy soft snowdrifts tucked into the grand hall corners
  const driftGeo = trackGeo(new THREE.SphereGeometry(1.75, 14, 10));
  [
    [18.2, 0.1, 15.8, 2.1, 0.55, 1.5],
    [6.6, 0.1, 15.2, 1.5, 0.48, 1.2],
    [-18.3, 0.1, 17.8, 1.5, 0.45, 1.6],
    [18.1, 0.1, 40.0, 1.9, 0.55, 1.6],
    [-18.1, 0.1, 39.8, 1.7, 0.5, 1.5],
  ].forEach(([dx, dy, dz, sx, sy, sz]) => {
    const dr = new THREE.Mesh(driftGeo, snowDriftMat);
    dr.position.set(dx, dy, dz);
    dr.scale.set(sx, sy, sz);
    dr.receiveShadow = true;
    group.add(dr);
  });

  // Gentle indoor drifting snowflakes across the enlarged Spawn Hall
  const snowCount = 150;
  const snowPositions = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPositions[i * 3] = shMinX + 1.2 + Math.random() * (shW - 2.4);
    snowPositions[i * 3 + 1] = shFloorTop + 0.3 + Math.random() * (shWallH - 0.6);
    snowPositions[i * 3 + 2] = shMinZ + 1.2 + Math.random() * (shD - 2.4);
  }
  const snowGeo = trackGeo(new THREE.BufferGeometry());
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  const indoorSnow = new THREE.Points(
    snowGeo,
    trackMat(
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.18,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    ),
  );
  group.add(indoorSnow);

  // === MULTIPLAYER MEETING & VOICE CHAT HUB (Shifted cleanly east of enlarged Spawn Hall) ===
  const hubX = 27.5;
  const hubZ = 9.5;
  const hubPad = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(4.8, 5.2, 0.16, 24)),
    stoneMat,
  );
  hubPad.position.set(hubX, 0.08, hubZ);
  hubPad.receiveShadow = true;
  group.add(hubPad);

  // Warm stylized campfire ring at center of meeting circle
  const fireStoneGeo = trackGeo(new THREE.DodecahedronGeometry(0.32, 0));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const st = new THREE.Mesh(fireStoneGeo, stoneMat);
    st.position.set(hubX + Math.cos(a) * 0.95, 0.25, hubZ + Math.sin(a) * 0.95);
    st.castShadow = true;
    group.add(st);
  }
  const flameMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffa43b }),
  );
  const flameCore = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.46, 1.15, 6)), flameMat);
  flameCore.position.set(hubX, 0.72, hubZ);
  group.add(flameCore);
  const fireLight = new THREE.PointLight(0xffb45c, 6.5, 14, 1.6);
  fireLight.position.set(hubX, 1.35, hubZ);
  group.add(fireLight);

  // Log seating benches arranged around the meeting campfire
  const logGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.36, 2.5, 10).rotateZ(Math.PI / 2));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const lx = hubX + Math.cos(a) * 3.2;
    const lz = hubZ + Math.sin(a) * 3.2;
    const log = new THREE.Mesh(logGeo, barkMat);
    log.position.set(lx, 0.42, lz);
    log.rotation.y = -a + Math.PI / 2;
    log.castShadow = true;
    log.receiveShadow = true;
    group.add(log);
  }

  // Welcoming timber "GILLA HUB" arch facing central deck
  const archGroup = new THREE.Group();
  archGroup.position.set(0, 0.42, -7.8);
  const archPostGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 4.4, 10));
  const ap1 = new THREE.Mesh(archPostGeo, darkWoodMat);
  ap1.position.set(-3.2, 2.2, 0);
  ap1.castShadow = true;
  const ap2 = new THREE.Mesh(archPostGeo, darkWoodMat);
  ap2.position.set(3.2, 2.2, 0);
  ap2.castShadow = true;
  const archBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.42, 0.42)), darkWoodMat);
  archBeam.position.set(0, 4.35, 0);
  archBeam.castShadow = true;
  archGroup.add(ap1, ap2, archBeam);

  const hubCanvas = document.createElement('canvas');
  hubCanvas.width = 512;
  hubCanvas.height = 96;
  const hCtx = hubCanvas.getContext('2d')!;
  hCtx.fillStyle = '#2d452c';
  hCtx.fillRect(0, 0, 512, 96);
  hCtx.strokeStyle = '#f4c44e';
  hCtx.lineWidth = 6;
  hCtx.strokeRect(6, 6, 500, 84);
  hCtx.fillStyle = '#f8f5e8';
  hCtx.font = 'bold 46px sans-serif';
  hCtx.textAlign = 'center';
  hCtx.textBaseline = 'middle';
  hCtx.fillText('GILLA HUB', 256, 50);
  const hubTex = new THREE.CanvasTexture(hubCanvas);
  hubTex.colorSpace = THREE.SRGBColorSpace;
  const hubSignMat = trackMat(new THREE.MeshBasicMaterial({ map: hubTex, side: THREE.DoubleSide }));
  const hubSign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.8, 0.72)), hubSignMat);
  hubSign.position.set(0, 4.35, 0.24);
  archGroup.add(hubSign);
  group.add(archGroup);

  // =========================================================================
  // 2. NORTH ZONE: CLASSIC GORILLA TAG DOUBLE WALLS (Wall-Bounce & Pinch Climb!)
  // =========================================================================
  addBox('canyon_wall_left', -3.3, 0, -30, 2.1, 18, 14, climbWallMat, 'stone', true);
  addClimbStrips(-2.23, 0, -30, 18, 11, Math.PI / 2);

  addBox('canyon_wall_right', 3.3, 0, -30, 2.1, 18, 14, climbWallMat, 'stone', true);
  addClimbStrips(2.23, 0, -30, 18, 11, Math.PI / 2);

  addBox('canyon_wall_back', 0, 0, -38, 8.8, 19, 2.1, climbWallMat, 'stone', true);
  addClimbStrips(0, 0, -36.92, 19, 7.6, 0);

  addBox('canyon_deck_top', 0, 17.5, -42, 14, 1.0, 9.5, woodMat, 'wood', false, true);
  addBox('canyon_leg_l', -5.4, 0, -45, 1.2, 17.5, 1.2, darkWoodMat, 'wood', true);
  addBox('canyon_leg_r', 5.4, 0, -45, 1.2, 17.5, 1.2, darkWoodMat, 'wood', true);
  addBell('bell_canyon', 0, 18.5, -43, 'Canyon Bell');

  addBouncePad('pad_canyon_boost', 10, 0, -28, 1.85, 22.0, 0);
  addBox('canyon_east_ledge', 11.5, 10, -36, 7, 1.1, 7, woodMat, 'wood', false, true);

  // =========================================================================
  // 3. EAST ZONE: GIANT REDWOOD CANOPY & BRANCH COURSE
  // =========================================================================
  addGiantTree('redwood_1', 26, -4, 1.65, 18, 17.5);
  addGiantTree('redwood_2', 37, -14, 1.85, 22, 21.5);
  addGiantTree('redwood_3', 36, 11, 1.75, 20, 19.5);
  addGiantTree('redwood_4', 49, -2, 2.0, 25, 24.5);

  addBox('branch_1a', 23, 5.5, -4, 6.0, 0.85, 4.2, woodMat, 'wood', false, true);
  addBox('branch_1b', 30, 9.2, -7.5, 6.6, 0.85, 4.4, woodMat, 'wood', false, true);
  addBox('branch_2a', 35, 12.8, -11, 7.0, 0.9, 5.0, woodMat, 'wood', false, true);
  addBox('branch_bridge', 36, 11.4, -1.5, 3.6, 0.7, 10.5, woodMat, 'wood', false, false);
  addBox('branch_3a', 34, 8.6, 8.5, 6.2, 0.85, 4.8, woodMat, 'wood', false, true);
  addBox('canopy_summit', 46, 16.5, -2, 10.5, 1.1, 10.5, woodMat, 'wood', false, true);
  addBell('bell_canopy', 48, 17.6, -2, 'Canopy Bell');

  addRamp('east_entry_ramp', 18, 0, -4, 7.2, 5.5, 4.2, '+x');
  addBouncePad('pad_east_canopy', 26, 0, 7, 1.75, 19.0);

  // =========================================================================
  // 4. SOUTH ZONE: RAMP PARK & GAP JUMPS (Behind enlarged Spawn Hall rear door)
  // =========================================================================
  addRamp('south_launch_ramp', 0, 0, 52, 7.6, 4.8, 10, '+z');
  addBox('south_start_plat', 0, 0, 60.5, 9.2, 4.8, 7.0, woodMat, 'wood', false, true);
  addBox('gap_plat_1', 0, 4.8, 68.5, 6.8, 1.0, 5.0, stoneMat, 'stone', false, true);
  addBox('gap_plat_2', 0, 5.8, 76.5, 6.2, 1.0, 5.0, stoneMat, 'stone', false, true);
  addBox('gap_plat_3', 0, 6.8, 84.5, 9.6, 1.2, 6.8, woodMat, 'wood', false, true);
  addBell('bell_ramps', 0, 8.0, 85.0, 'Parkour Bell');

  addRamp('south_flank_w', -18, 0, 54, 5.6, 5.4, 14, '+z');
  addBox('south_flank_w_top', -18, 0, 64, 7.6, 5.4, 6.2, woodMat, 'wood', false, true);
  addBouncePad('pad_south_fly', 18, 0, 52, 1.8, 19.5, 5.0);

  // =========================================================================
  // 5. WEST ZONE: WATCHTOWER & CLIMBING PILLARS
  // =========================================================================
  addBox('tower_base', -30, 0, -2, 9.0, 5.2, 9.0, woodMat, 'wood', true, true);
  addBox('tower_tier_2', -30, 5.2, -2, 7.4, 5.2, 7.4, woodMat, 'wood', true, true);
  addBox('tower_tier_3', -30, 10.4, -2, 6.0, 5.2, 6.0, woodMat, 'wood', true, true);
  addClimbStrips(-30, 0, 2.52, 5.2, 7.0, 0);
  addClimbStrips(-30, 5.2, 1.72, 5.2, 5.8, 0);
  addClimbStrips(-30, 10.4, 1.02, 5.2, 4.6, 0);

  addBox('tower_crown', -30, 15.6, -2, 9.8, 1.0, 9.8, woodMat, 'wood', false, true);
  const tPostGeo = trackGeo(new THREE.BoxGeometry(0.5, 4.4, 0.5));
  for (const sx of [-4.2, 4.2]) {
    for (const sz of [-4.2, 4.2]) {
      const p = new THREE.Mesh(tPostGeo, darkWoodMat);
      p.position.set(-30 + sx, 18.8, -2 + sz);
      p.castShadow = true;
      group.add(p);
    }
  }
  const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(8.2, 3.6, 4)), tealAccentMat);
  roof.position.set(-30, 22.8, -2);
  roof.rotation.y = Math.PI / 4;
  group.add(roof);
  addBell('bell_tower', -30, 16.6, -2, 'Watchtower Bell');

  // Ascending Climbing Pillars Gauntlet
  [
    [-22, -13, 1.25, 4.5],
    [-28, -17, 1.2, 7.2],
    [-35, -16, 1.15, 10.2],
    [-39, -9, 1.25, 13.0],
  ].forEach(([px, pz, pr, ph], idx) => {
    addCylinder(`pillar_${idx}`, px, 0, pz, pr, ph, stoneMat, 'stone', true);
    const cap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(pr + 0.2, pr + 0.1, 0.3, 18)),
      trimAccentMat,
    );
    cap.position.set(px, ph - 0.1, pz);
    group.add(cap);
  });

  // =========================================================================
  // 6. NATURAL PERIMETER (Cliffs, Distant Hills & Instanced Pine Forest)
  // =========================================================================
  const cliffGeo = trackGeo(new THREE.DodecahedronGeometry(9, 1));
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2;
    const rad = 104 + (i % 3) * 8;
    const cliff = new THREE.Mesh(cliffGeo, cliffMat);
    const sy = 1.2 + ((i * 5) % 5) * 0.42;
    cliff.position.set(Math.cos(a) * rad, sy * 3.2 - 2, Math.sin(a) * rad);
    cliff.scale.set(1.4 + (i % 4) * 0.35, sy, 1.2 + (i % 3) * 0.3);
    cliff.rotation.set((i % 3) * 0.1, a + i * 0.4, 0);
    cliff.receiveShadow = true;
    group.add(cliff);
  }

  const hillGeo = trackGeo(new THREE.SphereGeometry(28, 16, 12));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.15;
    const r = 128 + (i % 2) * 18;
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(Math.cos(a) * r, -10 + (i % 3) * 5, Math.sin(a) * r);
    hill.scale.set(1.8, 0.72 + (i % 3) * 0.25, 1.3);
    group.add(hill);
  }

  const treeCount = 68;
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.85, 8.5, 8));
  trunkGeo.translate(0, 4.25, 0);
  const foliageGeo = trackGeo(new THREE.ConeGeometry(4.4, 11.5, 8));
  foliageGeo.translate(0, 10.5, 0);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, treeCount);
  const foliageInst = new THREE.InstancedMesh(foliageGeo, pineMat, treeCount);
  foliageInst.castShadow = true;
  foliageInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();
  const pinePalette = [0x387d32, 0x458e39, 0x2f6b2e, 0x529b3e];
  for (let i = 0; i < treeCount; i++) {
    const a = (i / treeCount) * Math.PI * 2 + (i % 3) * 0.04;
    const r = 64 + (i % 5) * 4.2;
    const sc = 0.82 + ((i * 17) % 10) * 0.055;
    dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    dummy.rotation.set(0, i * 1.1, 0);
    dummy.scale.set(sc, sc * (0.92 + (i % 3) * 0.14), sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    foliageInst.setMatrixAt(i, dummy.matrix);
    tintColor.setHex(pinePalette[i % pinePalette.length]);
    foliageInst.setColorAt(i, tintColor);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  foliageInst.instanceMatrix.needsUpdate = true;
  if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  foliageInst.computeBoundingSphere();
  group.add(trunkInst, foliageInst);

  // Floating sunlit pollen motes
  const moteCount = 120;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * 85;
    motePositions[i * 3 + 1] = 1.2 + Math.random() * 18;
    motePositions[i * 3 + 2] = (Math.random() - 0.5) * 85;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const motes = new THREE.Points(
    moteGeo,
    trackMat(
      new THREE.PointsMaterial({
        color: 0xfff6c7,
        size: 0.2,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    ),
  );
  group.add(motes);

  const update = (dt: number, elapsed: number) => {
    for (let i = 0; i < clouds.length; i++) {
      clouds[i].position.x += (clouds[i].userData.speed as number) * dt;
      if (clouds[i].position.x > 125) clouds[i].position.x = -125;
    }
    motes.position.y = Math.sin(elapsed * 0.4) * 0.35;
    motes.rotation.y = elapsed * 0.015;

    // Gentle indoor falling snow loop inside the Spawn Hall
    const spAttr = snowGeo.attributes.position as THREE.BufferAttribute;
    const spArr = spAttr.array as Float32Array;
    for (let i = 0; i < snowCount; i++) {
      const idx = i * 3;
      spArr[idx] += Math.sin(elapsed * 0.7 + i) * dt * 0.14;
      spArr[idx + 1] -= dt * (0.42 + (i % 4) * 0.08);
      if (spArr[idx + 1] < shFloorTop + 0.1) {
        spArr[idx + 1] = shCeilY - 0.18;
      }
      if (spArr[idx] < shMinX + 0.6) spArr[idx] = shMaxX - 0.6;
      if (spArr[idx] > shMaxX - 0.6) spArr[idx] = shMinX + 0.6;
    }
    spAttr.needsUpdate = true;

    for (let i = 0; i < bouncePads.length; i++) {
      const pad = bouncePads[i];
      if (!pad.mesh) continue;
      const sq = pad.squash;
      pad.mesh.scale.set(1 + sq * 0.28, 1 - sq * 0.36, 1 + sq * 0.28);
    }

    for (let i = 0; i < bells.length; i++) {
      const b = bells[i];
      if (b.cooldown > 0) b.cooldown = Math.max(0, b.cooldown - dt);
      if (b.ringTimer > 0) {
        b.ringTimer = Math.max(0, b.ringTimer - dt);
        b.mesh.rotation.z = Math.sin(b.ringTimer * 18) * (b.ringTimer / 1.9) * 0.55;
      } else {
        b.mesh.rotation.z = 0;
      }
    }
  };

  const dispose = () => {
    spawnVoteScreen.dispose();
    signTex.dispose();
    hubTex.dispose();
    extraTextures.forEach((t) => t.dispose());
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    id: 'playground',
    group,
    colliders,
    bouncePads,
    bells,
    dynamicProps,
    mirror: {
      frameGroup: mirrorGroup,
      mesh: mirrorMesh,
      center: mirrorCenter,
      normal: mirrorNormal,
      width: mirrorW,
      height: mirrorH,
      material: mirrorMat,
    },
    voteScreens: [spawnVoteScreen],
    radioPos,
    updateRadio,
    bgColor: 0xcde6d4,
    fogColor: 0xd5ebd8,
    fogDensity: 0.0068,
    hemiSky: 0xa8d8ff,
    hemiGround: 0x5d7a42,
    hemiIntensity: 0.94,
    sunIntensity: 2.15,
    fallRespawnY: -15,
    voteBoardPos,
    updateVoteBoard,
    update,
    dispose,
  };
}
