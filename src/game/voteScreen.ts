import * as THREE from 'three';
import type { MapId, MapVoteState } from './netTypes';

export interface VoteCardRegion {
  mapId: MapId;
  // Normalized canvas coords: u left->right (0..1), v top->bottom (0..1)
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

export interface VoteScreenHandle {
  group: THREE.Group;
  mesh: THREE.Mesh;
  center: THREE.Vector3;
  normal: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  width: number;
  height: number;
  cards: VoteCardRegion[];
  update: (vote: MapVoteState | null, activeMap: MapId, youId: string | null, hoverMapId: MapId | null) => void;
  dispose: () => void;
}

export interface CreateVoteScreenOptions {
  position: THREE.Vector3;
  rotationY: number;
  width?: number;
  height?: number;
  withStandPosts?: boolean;
  frameColor?: number;
}

const CARD_REGIONS: VoteCardRegion[] = [
  { mapId: 'playground', minU: 0.05, maxU: 0.48, minV: 0.2, maxV: 0.8 },
  { mapId: 'backrooms', minU: 0.52, maxU: 0.95, minV: 0.2, maxV: 0.8 },
];

function drawPlaygroundPreview(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Crisp winter-to-meadow sky
  const sky = ctx.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, '#4f90cc');
  sky.addColorStop(0.58, '#c8e4d8');
  sky.addColorStop(1, '#e8f0f6');
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);

  // Distant hills
  ctx.fillStyle = '#4e8a3d';
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.72);
  ctx.quadraticCurveTo(x + w * 0.3, y + h * 0.48, x + w * 0.6, y + h * 0.68);
  ctx.quadraticCurveTo(x + w * 0.85, y + h * 0.5, x + w, y + h * 0.66);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();

  // Pine silhouettes
  const drawPine = (px: number, py: number, s: number, col: string) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(px, py - 42 * s);
    ctx.lineTo(px - 18 * s, py);
    ctx.lineTo(px + 18 * s, py);
    ctx.closePath();
    ctx.fill();
  };
  drawPine(x + w * 0.16, y + h * 0.76, 1.05, '#2b5e2e');
  drawPine(x + w * 0.28, y + h * 0.8, 0.8, '#387638');
  drawPine(x + w * 0.72, y + h * 0.78, 0.9, '#316a33');
  drawPine(x + w * 0.86, y + h * 0.75, 1.15, '#265328');

  // Foreground snow deck / cozy lodge arch
  ctx.fillStyle = '#dbe5ec';
  ctx.fillRect(x, y + h * 0.76, w, h * 0.24);
  ctx.fillStyle = '#8b6139';
  ctx.fillRect(x + w * 0.42, y + h * 0.54, w * 0.16, h * 0.26);
  ctx.fillStyle = '#1d2b20';
  ctx.fillRect(x + w * 0.455, y + h * 0.62, w * 0.09, h * 0.18);

  // Subtle glowing warm window dots
  ctx.fillStyle = '#ffd97d';
  ctx.fillRect(x + w * 0.44, y + h * 0.58, 6, 8);
  ctx.fillRect(x + w * 0.55 - 4, y + h * 0.58, 6, 8);

  ctx.restore();
}

function drawBackroomsPreview(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Perspective classic Level 0 corridor
  ctx.fillStyle = '#c4ba80';
  ctx.fillRect(x, y, w, h * 0.34);
  ctx.fillStyle = '#8b8347';
  ctx.fillRect(x, y + h * 0.66, w, h * 0.34);

  // Left & right olive-yellow walls converging to vanishing point
  const vx = x + w * 0.52;
  const vy = y + h * 0.49;

  ctx.fillStyle = '#9f9854';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(vx - 30, vy - 18);
  ctx.lineTo(vx - 30, vy + 22);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#8c8546';
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(vx + 30, vy - 18);
  ctx.lineTo(vx + 30, vy + 22);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();

  // Distant dim hallway back
  ctx.fillStyle = '#3c391d';
  ctx.fillRect(vx - 30, vy - 18, 60, 40);

  // Repeating perspective ceiling fluorescent panels
  for (let i = 0; i < 4; i++) {
    const t = i / 4;
    const pw = 66 * (1 - t * 0.68);
    const ph = 12 * (1 - t * 0.62);
    const py = y + 10 + t * (vy - 24 - (y + 10));
    ctx.fillStyle = i === 2 ? '#a8a274' : '#fffce0';
    ctx.fillRect(vx - pw / 2, py, pw, ph);
  }

  // Side pillar shadow
  ctx.fillStyle = '#6f6935';
  ctx.fillRect(x + w * 0.22, y + h * 0.16, 18, h * 0.68);

  // Baseboards
  ctx.strokeStyle = '#504724';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, y + h - 8);
  ctx.lineTo(vx - 30, vy + 22);
  ctx.moveTo(x + w, y + h - 8);
  ctx.lineTo(vx + 30, vy + 22);
  ctx.stroke();

  // Tiny festive C9 bulbs hint at top (Gilla tribute!)
  const cols = ['#ff3b30', '#34c759', '#007aff', '#ff9500', '#af52de', '#ffcc00'];
  ctx.strokeStyle = '#181814';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + 14);
  ctx.quadraticCurveTo(x + w * 0.5, y + 34, x + w, y + 12);
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    const bx = x + t * w;
    const by = y + 13 + Math.sin(t * Math.PI) * 12;
    ctx.fillStyle = cols[i % cols.length];
    ctx.beginPath();
    ctx.arc(bx, by + 3, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function createVoteScreen(options: CreateVoteScreenOptions): VoteScreenHandle {
  const width = options.width ?? 5.2;
  const height = options.height ?? 2.6;
  const frameColor = options.frameColor ?? 0x2a333c;

  const group = new THREE.Group();
  group.position.copy(options.position);
  group.rotation.y = options.rotationY;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Kiosk bezel frame
  const bezelMat = trackMat(new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.48, metalness: 0.35 }));
  const bezelBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width + 0.32, height + 0.32, 0.2)), bezelMat);
  bezelBack.position.set(0, 0, -0.11);
  group.add(bezelBack);

  const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4a5763, roughness: 0.4, metalness: 0.5 }));
  const topBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width + 0.38, 0.1, 0.26)), trimMat);
  topBar.position.set(0, height / 2 + 0.15, -0.09);
  const botBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width + 0.38, 0.1, 0.26)), trimMat);
  botBar.position.set(0, -height / 2 - 0.15, -0.09);
  group.add(topBar, botBar);

  if (options.withStandPosts) {
    const postGeo = trackGeo(new THREE.BoxGeometry(0.18, options.position.y + 0.2, 0.22));
    const pL = new THREE.Mesh(postGeo, bezelMat);
    pL.position.set(-width * 0.42, -(options.position.y - 0.05) * 0.5 - 0.1, -0.14);
    const pR = new THREE.Mesh(postGeo, bezelMat);
    pR.position.set(width * 0.42, -(options.position.y - 0.05) * 0.5 - 0.1, -0.14);
    group.add(pL, pR);
  }

  // Interactive LCD Canvas Texture (1024 x 512)
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  textures.push(tex);

  const screenMat = trackMat(new THREE.MeshBasicMaterial({ map: tex }));
  const screenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(width, height)), screenMat);
  screenMesh.position.set(0, 0, 0.01);
  group.add(screenMesh);

  let lastDrawKey = '';

  const draw = (
    vote: MapVoteState | null,
    activeMap: MapId,
    youId: string | null,
    hoverMapId: MapId | null,
  ) => {
    const players = vote?.playersInRoom ?? 1;
    const needed = vote?.votesNeeded ?? 2;
    const pgVotes = vote?.counts?.playground ?? 0;
    const brVotes = vote?.counts?.backrooms ?? 0;
    const countdown = vote?.countdownSec ?? null;
    const target = vote?.targetMap ?? null;
    const myVote = youId ? vote?.voters?.[youId] ?? '' : '';

    const key = `${activeMap}|${players}|${needed}|${pgVotes}|${brVotes}|${countdown}|${target}|${myVote}|${hoverMapId ?? ''}`;
    if (key === lastDrawKey) return;
    lastDrawKey = key;

    // Deep slate screen background
    ctx.fillStyle = '#0e1418';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.strokeStyle = '#33424f';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 1016, 504);

    // Header
    ctx.fillStyle = '#f3f7fa';
    ctx.font = 'bold 38px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VOTACIÓN DE MAPAS', 512, 46);

    ctx.fillStyle = '#9bb2c5';
    ctx.font = '600 18px sans-serif';
    ctx.fillText('Toca un mapa con la mano izquierda o derecha para votar', 512, 80);

    const drawCard = (
      mapId: MapId,
      region: VoteCardRegion,
      title: string,
      subtitle: string,
      accentHex: string,
      votes: number,
    ) => {
      const cx = region.minU * 1024;
      const cy = region.minV * 512;
      const cw = (region.maxU - region.minU) * 1024;
      const ch = (region.maxV - region.minV) * 512;
      const isCurrent = activeMap === mapId;
      const isHovered = hoverMapId === mapId;
      const isMyVote = myVote === mapId;
      const isWinning = target === mapId && countdown !== null;

      // Card fill & reactive touch highlight border
      ctx.fillStyle = isHovered ? '#1d2b32' : isMyVote ? '#1a2d1f' : '#151e24';
      ctx.fillRect(cx, cy, cw, ch);

      ctx.strokeStyle = isWinning
        ? '#7bf06b'
        : isHovered
          ? '#ffffff'
          : isMyVote
            ? '#7bf06b'
            : isCurrent
              ? '#5a6e7d'
              : accentHex;
      ctx.lineWidth = isHovered || isWinning || isMyVote ? 7 : 4;
      ctx.strokeRect(cx + 2, cy + 2, cw - 4, ch - 4);

      // Map preview illustration
      const pad = 16;
      if (mapId === 'playground') {
        drawPlaygroundPreview(ctx, cx + pad, cy + pad, cw - pad * 2, 138);
      } else {
        drawBackroomsPreview(ctx, cx + pad, cy + pad, cw - pad * 2, 138);
      }

      // Title & subtitle
      ctx.textAlign = 'left';
      ctx.fillStyle = isCurrent ? '#d6e2ec' : '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(title, cx + pad, cy + 186);

      ctx.fillStyle = '#9ab0bf';
      ctx.font = '500 17px sans-serif';
      ctx.fillText(subtitle, cx + pad, cy + 214);

      // Vote bar or Active indicator
      const barY = cy + 238;
      const barW = cw - pad * 2;
      ctx.fillStyle = '#090d10';
      ctx.fillRect(cx + pad, barY, barW, 20);
      if (!isCurrent) {
        const ratio = needed > 0 ? Math.min(1, votes / needed) : 0;
        ctx.fillStyle = isWinning || isMyVote ? '#7bf06b' : accentHex;
        ctx.fillRect(cx + pad, barY, Math.round(barW * ratio), 20);
      } else {
        ctx.fillStyle = '#3b4e5c';
        ctx.fillRect(cx + pad, barY, barW, 20);
      }

      ctx.textAlign = 'center';
      ctx.font = 'bold 20px sans-serif';
      if (isCurrent) {
        ctx.fillStyle = '#cde0ec';
        ctx.fillText('MAPA ACTUAL', cx + cw / 2, cy + 282);
      } else if (isWinning) {
        ctx.fillStyle = '#7bf06b';
        ctx.fillText(`ENTRANDO EN ${countdown}s…`, cx + cw / 2, cy + 282);
      } else if (isMyVote) {
        ctx.fillStyle = '#9dff8f';
        ctx.fillText(`TU VOTO ✓ (${votes}/${needed}) · TOCA PARA QUITAR`, cx + cw / 2, cy + 282);
      } else if (isHovered) {
        ctx.fillStyle = '#ffffff';
        ctx.fillText('¡TOCA AHORA PARA VOTAR!', cx + cw / 2, cy + 282);
      } else {
        ctx.fillStyle = accentHex;
        ctx.fillText(`TOCA PARA VOTAR  (${votes}/${needed})`, cx + cw / 2, cy + 282);
      }
    };

    drawCard(
      'playground',
      CARD_REGIONS[0],
      'PLAYGROUND',
      'Spawn Hall · Bosque y Rampas',
      '#6fd662',
      pgVotes,
    );
    drawCard(
      'backrooms',
      CARD_REGIONS[1],
      'THE BACKROOMS',
      'Level 0 · 14 Zonas · Laberinto',
      '#e5d25c',
      brVotes,
    );

    // Footer status
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px sans-serif';
    if (countdown !== null && target) {
      const label = target === 'backrooms' ? 'THE BACKROOMS' : 'PLAYGROUND';
      ctx.fillStyle = '#7bf06b';
      ctx.fillText(`¡MAYORÍA ALCANZADA! VIAJANDO A ${label} EN ${countdown}s…`, 512, 460);
    } else if (players < 2) {
      ctx.fillStyle = '#ffd27a';
      ctx.fillText('SE NECESITAN 2+ JUGADORES EN LA SALA PARA CAMBIAR DE MAPA', 512, 460);
    } else {
      ctx.fillStyle = '#b4e5a8';
      ctx.fillText(`${players} JUGADORES EN LA SALA · VOTOS NECESARIOS: ${needed}`, 512, 460);
    }

    tex.needsUpdate = true;
  };

  // Initial paint
  draw(null, 'playground', null, null);

  group.updateMatrixWorld(true);
  const center = new THREE.Vector3();
  screenMesh.getWorldPosition(center);
  const worldQuat = new THREE.Quaternion();
  screenMesh.getWorldQuaternion(worldQuat);
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQuat).normalize();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(worldQuat).normalize();
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(worldQuat).normalize();

  return {
    group,
    mesh: screenMesh,
    center,
    normal,
    right,
    up,
    width,
    height,
    cards: CARD_REGIONS,
    update: draw,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
