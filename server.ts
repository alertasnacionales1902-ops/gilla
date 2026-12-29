import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { BACKROOMS_WALL_AABBS, hasClearLineOfSight } from './src/game/backroomsWallAabbs';

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS_PER_ROOM = 8;
const MAX_ROOMS = 40;
const MAX_REPORTS = 200;
const ARENA_XZ_LIMIT = 190;
const ARENA_Y_MIN = -16;
const ARENA_Y_MAX = 68;
const MAX_OBJ_LINVEL = 38;
const MAX_OBJ_ANGVEL = 24;
const HOLD_LEASE_MS = 10_000;
const THROW_LEASE_MS = 4_000;
const MAP_VOTE_COUNTDOWN_SEC = 4;
const HUNT_COUNTDOWN_SEC = 10;
const HUNT_ROUND_DURATION_SEC = 180; // Exact 3:00 round
const HUNT_END_SCREEN_MS = 7_500;
const HUNT_GRAB_RANGE = 3.6;
const HUNT_GRAB_HOLD_DIST = 1.48;
const HUNT_GRABBING_MS = 380; // Initial dual-hand grab animation
const HUNT_HOLD_MS = 1_500; // Preparation hold window (1-2s requested)
const HUNT_READY_TIMEOUT_MS = 20_000; // Safety anti-softlock timeout
const HUNT_ATTACKING_MS = 620; // Final attack animation before elimination
const HUNT_COOLDOWN_MS = 1_200; // Recovery cooldown before next grab
const HUNT_ATTACK_COOLDOWN_MS = HUNT_COOLDOWN_MS;
const HUNT_MIN_PLAYERS = 2;

type MapId = 'playground' | 'backrooms';
const VOTABLE_MAP_IDS = new Set<MapId>(['playground', 'backrooms']);

interface SpawnSlot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

// 8 non-overlapping spawn points inside the ENLARGED Winter Spawn Hall (40m x 28m)
const SPAWN_POINTS: SpawnSlot[] = [
  { x: -6.5, y: 0.05, z: 34.5, yaw: -0.15 },
  { x: 0.0, y: 0.05, z: 35.5, yaw: 0.0 },
  { x: 6.5, y: 0.05, z: 34.5, yaw: 0.15 },
  { x: -11.5, y: 0.05, z: 28.5, yaw: -0.32 },
  { x: 11.5, y: 0.05, z: 28.5, yaw: 0.32 },
  { x: -4.8, y: 0.05, z: 25.5, yaw: -0.1 },
  { x: 4.8, y: 0.05, z: 25.5, yaw: 0.1 },
  { x: 0.0, y: 0.05, z: 21.5, yaw: 0.0 },
];

// 8 non-overlapping spawn points inside Backrooms (1. SALA PRINCIPAL)
const BACKROOMS_SPAWN_POINTS: SpawnSlot[] = [
  { x: -3.6, y: 0.05, z: -2.0, yaw: -0.12 },
  { x: 0.0, y: 0.05, z: -1.5, yaw: 0.0 },
  { x: 3.6, y: 0.05, z: -2.0, yaw: 0.12 },
  { x: -6.2, y: 0.05, z: -4.6, yaw: -0.25 },
  { x: 6.2, y: 0.05, z: -4.6, yaw: 0.25 },
  { x: -2.4, y: 0.05, z: -5.8, yaw: -0.08 },
  { x: 2.4, y: 0.05, z: -5.8, yaw: 0.08 },
  { x: 0.0, y: 0.05, z: -7.8, yaw: 0.0 },
];

const INITIAL_OBJECT_SPECS: Array<{ id: string; kind: 'ball' | 'cube'; x: number; y: number; z: number }> = [
  { id: 'spawn_ball_0', kind: 'ball', x: -4.6, y: 0.9, z: 22.8 },
  { id: 'spawn_ball_1', kind: 'ball', x: 5.8, y: 0.9, z: 21.6 },
  { id: 'spawn_cube_0', kind: 'cube', x: 2.2, y: 0.75, z: 23.4 },
  { id: 'spawn_cube_1', kind: 'cube', x: 3.6, y: 0.75, z: 24.4 },
  { id: 'spawn_cube_2', kind: 'cube', x: 2.9, y: 1.75, z: 23.9 },
  { id: 'ball_0', kind: 'ball', x: 2.6, y: 1.4, z: 0.4 },
  { id: 'ball_1', kind: 'ball', x: -1.4, y: 1.4, z: -2.1 },
  { id: 'ball_2', kind: 'ball', x: 4.4, y: 1.4, z: 3.2 },
  { id: 'cube_0', kind: 'cube', x: 4.8, y: 1.0, z: -3.5 },
  { id: 'cube_1', kind: 'cube', x: 5.8, y: 1.0, z: -2.2 },
  { id: 'cube_2', kind: 'cube', x: 5.1, y: 2.2, z: -3.0 },
];

const BACKROOMS_OBJECT_SPECS: Array<{ id: string; kind: 'ball' | 'cube'; x: number; y: number; z: number }> = [
  { id: 'br_ball_0', kind: 'ball', x: 5.2, y: 0.9, z: -13.1 },
  { id: 'br_cube_0', kind: 'cube', x: 7.6, y: 0.8, z: -16.6 },
  { id: 'br_cube_1', kind: 'cube', x: -3.0, y: 0.8, z: -15.7 },
  { id: 'br_office_cube', kind: 'cube', x: -36.6, y: 0.8, z: -2.1 },
  { id: 'br_office_ball', kind: 'ball', x: -42.1, y: 0.9, z: 4.8 },
  { id: 'br_sunken_ball', kind: 'ball', x: 40.0, y: 0.9, z: -7.6 },
  { id: 'br_tv_cube', kind: 'cube', x: 2.1, y: 0.75, z: 48.3 },
  { id: 'br_hypo_ball', kind: 'ball', x: 46.9, y: 0.9, z: -49.7 },
  { id: 'br_maze_cube', kind: 'cube', x: -33.1, y: 0.8, z: 35.9 },
  { id: 'br_echo_ball', kind: 'ball', x: -11.0, y: 0.95, z: 85.6 },
  { id: 'br_echo_cube', kind: 'cube', x: 6.2, y: 0.8, z: 88.3 },
];

function getSpawnPointsForMap(mapId: MapId): SpawnSlot[] {
  return mapId === 'backrooms' ? BACKROOMS_SPAWN_POINTS : SPAWN_POINTS;
}

function getObjectSpecsForMap(mapId: MapId) {
  return mapId === 'backrooms' ? BACKROOMS_OBJECT_SPECS : INITIAL_OBJECT_SPECS;
}

const ALLOWED_COLORS = new Set([
  '#3da828',
  '#3376d8',
  '#e07a2c',
  '#d44c8a',
  '#2aa6b8',
  '#d9b126',
  '#834ec9',
  '#586269',
]);

const ALLOWED_STATES = new Set([
  'idle',
  'pushing',
  'running',
  'airborne',
  'climbing',
  'wallBounce',
  'crouching',
  'landing',
]);

const TURNIX_ICE_URL = 'https://turnix.io/api/v1/credentials/ice';
const TURNIX_TTL_SECONDS = 3600;
const TURNIX_REFRESH_BUFFER_MS = 5 * 60_000;
const ICE_URL_RE = /^(stun|stuns|turn|turns):/i;

interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

type IceSource = 'loading' | 'turnix' | 'env-turn' | 'stun-fallback';

interface ResolvedIceConfig {
  ok: boolean;
  source: IceSource;
  fallback: boolean;
  error: string | null;
  iceServers: IceServerEntry[];
  expiresAt: number | null;
  statusCode: number;
  upstreamStatus?: number;
  upstreamBody?: unknown;
}

const DEFAULT_ICE_SERVERS: IceServerEntry[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

let cachedTurnixConfig: ResolvedIceConfig | null = null;
let turnixInFlight: Promise<ResolvedIceConfig> | null = null;

function sanitizeIceServers(raw: unknown): IceServerEntry[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: IceServerEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawUrls = Array.isArray(obj.urls)
      ? obj.urls
      : typeof obj.urls === 'string'
        ? [obj.urls]
        : [];
    const urls = rawUrls
      .filter((u): u is string => typeof u === 'string')
      .map((u) => u.trim())
      .filter((u) => u.length > 0 && u.length <= 512 && ICE_URL_RE.test(u));
    if (urls.length === 0) continue;

    const entry: IceServerEntry = { urls };
    if (typeof obj.username === 'string' && obj.username.trim().length > 0) {
      entry.username = obj.username.slice(0, 1024);
    }
    if (typeof obj.credential === 'string' && obj.credential.trim().length > 0) {
      entry.credential = obj.credential.slice(0, 1024);
    }
    cleaned.push(entry);
  }
  return cleaned;
}

function getManualEnvTurnServers(): IceServerEntry[] | null {
  const url = process.env.TURN_URL?.trim();
  const username = process.env.TURN_USERNAME?.trim();
  const credential = process.env.TURN_CREDENTIAL?.trim();
  if (!url || !username || !credential || !ICE_URL_RE.test(url)) return null;
  return [
    ...DEFAULT_ICE_SERVERS,
    { urls: url, username, credential },
  ];
}

function getWarmIceConfigSnapshot(): ResolvedIceConfig | null {
  if (
    cachedTurnixConfig &&
    cachedTurnixConfig.ok &&
    cachedTurnixConfig.expiresAt &&
    Date.now() < cachedTurnixConfig.expiresAt - TURNIX_REFRESH_BUFFER_MS
  ) {
    return cachedTurnixConfig;
  }
  const hasTurnixToken = Boolean(process.env.TURNIX_API_TOKEN?.trim());
  if (!hasTurnixToken) {
    const envTurn = getManualEnvTurnServers();
    if (envTurn) {
      return {
        ok: true,
        source: 'env-turn',
        fallback: false,
        error: null,
        iceServers: envTurn,
        expiresAt: null,
        statusCode: 200,
      };
    }
    return {
      ok: false,
      source: 'stun-fallback',
      fallback: true,
      error: 'TURNIX_API_TOKEN is not configured on the server. Using STUN fallback for development.',
      iceServers: DEFAULT_ICE_SERVERS,
      expiresAt: null,
      statusCode: 503,
    };
  }
  return null;
}

async function resolveIceConfig(forceRefresh = false): Promise<ResolvedIceConfig> {
  const token = process.env.TURNIX_API_TOKEN?.trim();
  if (!token) {
    const envTurn = getManualEnvTurnServers();
    if (envTurn) {
      return {
        ok: true,
        source: 'env-turn',
        fallback: false,
        error: null,
        iceServers: envTurn,
        expiresAt: null,
        statusCode: 200,
      };
    }
    return {
      ok: false,
      source: 'stun-fallback',
      fallback: true,
      error: 'TURNIX_API_TOKEN is not configured on the server. Using STUN fallback for development.',
      iceServers: DEFAULT_ICE_SERVERS,
      expiresAt: null,
      statusCode: 503,
    };
  }

  if (
    !forceRefresh &&
    cachedTurnixConfig &&
    cachedTurnixConfig.ok &&
    cachedTurnixConfig.expiresAt &&
    Date.now() < cachedTurnixConfig.expiresAt - TURNIX_REFRESH_BUFFER_MS
  ) {
    return cachedTurnixConfig;
  }

  if (turnixInFlight && !forceRefresh) {
    return turnixInFlight;
  }

  const fetchPromise = (async (): Promise<ResolvedIceConfig> => {
    try {
      const response = await fetch(TURNIX_ICE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ ttl: TURNIX_TTL_SECONDS }),
        signal: AbortSignal.timeout(7000),
      });

      if (!response.ok) {
        let upstreamBody: unknown = null;
        try {
          let rawText = await response.text();
          if (token.length >= 4) rawText = rawText.split(token).join('[REDACTED]');
          const rawEnv = process.env.TURNIX_API_TOKEN || '';
          if (rawEnv.length >= 4 && rawEnv !== token) rawText = rawText.split(rawEnv).join('[REDACTED]');
          rawText = rawText.slice(0, 500);
          try {
            upstreamBody = JSON.parse(rawText);
          } catch {
            upstreamBody = rawText;
          }
        } catch {
          upstreamBody = null;
        }
        const upstreamMsg =
          upstreamBody && typeof upstreamBody === 'object'
            ? (upstreamBody as Record<string, unknown>).error ??
              (upstreamBody as Record<string, unknown>).message ??
              JSON.stringify(upstreamBody)
            : typeof upstreamBody === 'string' && upstreamBody.length > 0
              ? upstreamBody
              : null;
        return {
          ok: false,
          source: 'stun-fallback',
          fallback: true,
          error: upstreamMsg
            ? `Turnix returned HTTP ${response.status}: ${String(upstreamMsg).slice(0, 220)}. Using STUN fallback for development.`
            : `Turnix returned HTTP ${response.status}. Using STUN fallback for development.`,
          iceServers: DEFAULT_ICE_SERVERS,
          expiresAt: null,
          statusCode: 502,
          upstreamStatus: response.status,
          upstreamBody,
        };
      }

      const data = (await response.json()) as { iceServers?: unknown };
      const sanitized = sanitizeIceServers(data?.iceServers);
      if (sanitized.length === 0) {
        return {
          ok: false,
          source: 'stun-fallback',
          fallback: true,
          error: 'Turnix response did not include any valid ICE servers. Using STUN fallback for development.',
          iceServers: DEFAULT_ICE_SERVERS,
          expiresAt: null,
          statusCode: 502,
        };
      }

      const resolved: ResolvedIceConfig = {
        ok: true,
        source: 'turnix',
        fallback: false,
        error: null,
        iceServers: sanitized,
        expiresAt: Date.now() + TURNIX_TTL_SECONDS * 1000,
        statusCode: 200,
      };
      cachedTurnixConfig = resolved;
      return resolved;
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return {
        ok: false,
        source: 'stun-fallback',
        fallback: true,
        error: isTimeout
          ? 'Turnix request timed out. Using STUN fallback for development.'
          : 'Could not reach Turnix ICE service. Using STUN fallback for development.',
        iceServers: DEFAULT_ICE_SERVERS,
        expiresAt: null,
        statusCode: 502,
      };
    }
  })();

  turnixInFlight = fetchPromise;
  fetchPromise.finally(() => {
    if (turnixInFlight === fetchPromise) {
      turnixInFlight = null;
    }
  });
  return fetchPromise;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface HandSync {
  pos: Vec3;
  normal: Vec3;
  touching: boolean;
  active: boolean;
}

type MicPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unavailable';

interface PlayerVoiceSync {
  permission: MicPermissionState;
  micEnabled: boolean;
  muted: boolean;
  pttEnabled: boolean;
  pttHeld: boolean;
  transmitting: boolean;
  speaking: boolean;
}

const ALLOWED_MIC_PERMISSIONS = new Set<MicPermissionState>([
  'unknown',
  'prompt',
  'granted',
  'denied',
  'unavailable',
]);

function makeDefaultVoiceState(): PlayerVoiceSync {
  return {
    permission: 'unknown',
    micEnabled: false,
    muted: false,
    pttEnabled: false,
    pttHeld: false,
    transmitting: false,
    speaking: false,
  };
}

function sanitizeVoiceState(raw: unknown, current: PlayerVoiceSync): PlayerVoiceSync {
  if (!raw || typeof raw !== 'object') return current;
  const obj = raw as Record<string, unknown>;
  const permission =
    typeof obj.permission === 'string' && ALLOWED_MIC_PERMISSIONS.has(obj.permission as MicPermissionState)
      ? (obj.permission as MicPermissionState)
      : current.permission;
  const micEnabled = typeof obj.micEnabled === 'boolean' ? obj.micEnabled : current.micEnabled;
  const muted = typeof obj.muted === 'boolean' ? obj.muted : current.muted;
  const pttEnabled = typeof obj.pttEnabled === 'boolean' ? obj.pttEnabled : current.pttEnabled;
  const pttHeld = typeof obj.pttHeld === 'boolean' ? obj.pttHeld : current.pttHeld;
  const transmitting = micEnabled && !muted && (!pttEnabled || pttHeld);
  const speaking = transmitting && Boolean(typeof obj.speaking === 'boolean' ? obj.speaking : current.speaking);
  return {
    permission,
    micEnabled,
    muted,
    pttEnabled,
    pttHeld,
    transmitting,
    speaking,
  };
}

interface PlayerStateSync {
  id: string;
  username: string;
  color: string;
  pos: Vec3;
  yaw: number;
  pitch: number;
  eyeHeight: number;
  grounded: boolean;
  crouched: boolean;
  state: string;
  leftHand: HandSync;
  rightHand: HandSync;
  speaking: boolean;
  micMuted: boolean;
  mouthLevel?: number;
  voice: PlayerVoiceSync;
  timestamp: number;
}

interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

interface SharedObjectState {
  id: string;
  kind: 'ball' | 'cube';
  pos: Vec3;
  rot: Quat;
  linvel: Vec3;
  angvel: Vec3;
  heldBy: string | null;
  heldHand: 'left' | 'right' | null;
  ownerId: string | null;
  ownerUntil: number;
  seq: number;
  sleeping: boolean;
  updatedAt: number;
}

function createInitialRoomObjects(mapId: MapId = 'playground'): Map<string, SharedObjectState> {
  const map = new Map<string, SharedObjectState>();
  const now = Date.now();
  for (const spec of getObjectSpecsForMap(mapId)) {
    map.set(spec.id, {
      id: spec.id,
      kind: spec.kind,
      pos: { x: spec.x, y: spec.y, z: spec.z },
      rot: { x: 0, y: 0, z: 0, w: 1 },
      linvel: { x: 0, y: 0, z: 0 },
      angvel: { x: 0, y: 0, z: 0 },
      heldBy: null,
      heldHand: null,
      ownerId: null,
      ownerUntil: 0,
      seq: 0,
      sleeping: true,
      updatedAt: now,
    });
  }
  return map;
}

function normalizeQuat(raw: Record<string, unknown> | undefined, fallback: Quat): Quat {
  if (!raw) return fallback;
  const x = clampNum(raw.x, -1, 1, fallback.x);
  const y = clampNum(raw.y, -1, 1, fallback.y);
  const z = clampNum(raw.z, -1, 1, fallback.z);
  const w = clampNum(raw.w, -1, 1, fallback.w);
  const len = Math.hypot(x, y, z, w);
  if (len < 0.0001) return { x: 0, y: 0, z: 0, w: 1 };
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

function assignSpawnIndex(room: Room): number {
  const spawns = getSpawnPointsForMap(room.activeMap);
  const used = new Set<number>();
  for (const c of room.clients.values()) {
    used.add(c.spawnIndex);
  }
  for (let i = 0; i < spawns.length; i++) {
    if (!used.has(i)) return i;
  }
  return room.clients.size % spawns.length;
}

interface ClientSession {
  id: string;
  ws: WebSocket;
  roomId: string | null;
  spawnIndex: number;
  username: string;
  color: string;
  voice: PlayerVoiceSync;
  lastStateAt: number;
  lastObjUpdateAt: Map<string, number>;
  msgWindowStart: number;
  msgCount: number;
  alive: boolean;
  state: PlayerStateSync;
}

type HuntPhase = 'idle' | 'countdown' | 'playing' | 'ended';
type HuntWinner = 'monster' | 'survivors' | null;
type MonsterCombatState =
  | 'IDLE'
  | 'GRABBING'
  | 'HOLDING'
  | 'READY_TO_ATTACK'
  | 'ATTACKING'
  | 'COOLDOWN';

interface RoomHuntState {
  phase: HuntPhase;
  monsterId: string | null;
  monsterName: string | null;
  survivorIds: Set<string>;
  eliminatedIds: Set<string>;
  countdownEndsAt: number | null;
  roundEndsAt: number | null;
  endedAt: number | null;
  nextRoundAt: number | null;
  winner: HuntWinner;
  roundNumber: number;
  lastAttackAt: number;
  lastBroadcastSec: number;
  // 6-state combat machine
  monsterState: MonsterCombatState;
  grabbedVictimId: string | null;
  grabbedVictimName: string | null;
  grabAnchor: Vec3 | null;
  stateStartedAt: number | null;
  stateEndsAt: number | null;
  holdReadyAt: number | null;
  timer: NodeJS.Timeout | null;
}

function createEmptyHuntState(): RoomHuntState {
  return {
    phase: 'idle',
    monsterId: null,
    monsterName: null,
    survivorIds: new Set(),
    eliminatedIds: new Set(),
    countdownEndsAt: null,
    roundEndsAt: null,
    endedAt: null,
    nextRoundAt: null,
    winner: null,
    roundNumber: 0,
    lastAttackAt: 0,
    lastBroadcastSec: -1,
    monsterState: 'IDLE',
    grabbedVictimId: null,
    grabbedVictimName: null,
    grabAnchor: null,
    stateStartedAt: null,
    stateEndsAt: null,
    holdReadyAt: null,
    timer: null,
  };
}

function clearMonsterCombatHold(h: RoomHuntState, nextState: MonsterCombatState = 'IDLE') {
  h.monsterState = nextState;
  h.grabbedVictimId = null;
  h.grabbedVictimName = null;
  h.grabAnchor = null;
  h.holdReadyAt = null;
  h.stateStartedAt = nextState === 'IDLE' ? null : Date.now();
  h.stateEndsAt = nextState === 'COOLDOWN' ? Date.now() + HUNT_COOLDOWN_MS : null;
}

function computeGrabAnchor(room: Room, monster: ClientSession): Vec3 {
  const mx = monster.state.pos.x;
  const my = monster.state.pos.y;
  const mz = monster.state.pos.z;
  const fwdX = -Math.sin(monster.state.yaw);
  const fwdZ = -Math.cos(monster.state.yaw);
  const targetX = mx + fwdX * HUNT_GRAB_HOLD_DIST;
  const targetZ = mz + fwdZ * HUNT_GRAB_HOLD_DIST;
  if (room.activeMap === 'backrooms') {
    if (!hasClearLineOfSight(mx, my + 1.15, mz, targetX, my + 1.15, targetZ, BACKROOMS_WALL_AABBS)) {
      // Pull closer if monster is right up against a wall so survivor doesn't clip inside the wall
      const shortX = mx + fwdX * 0.72;
      const shortZ = mz + fwdZ * 0.72;
      if (hasClearLineOfSight(mx, my + 1.15, mz, shortX, my + 1.15, shortZ, BACKROOMS_WALL_AABBS)) {
        return { x: shortX, y: my, z: shortZ };
      }
      return { x: mx, y: my, z: mz };
    }
  }
  return { x: targetX, y: my, z: targetZ };
}

function clearRoomHuntTimer(room: Room) {
  if (room.hunt.timer) {
    clearInterval(room.hunt.timer);
    room.hunt.timer = null;
  }
}

function buildHuntSnapshot(room: Room) {
  const h = room.hunt;
  const now = Date.now();
  let remainingSec = HUNT_ROUND_DURATION_SEC;
  if (h.phase === 'countdown' && h.countdownEndsAt !== null) {
    remainingSec = Math.max(0, Math.ceil((h.countdownEndsAt - now) / 1000));
  } else if (h.phase === 'playing' && h.roundEndsAt !== null) {
    remainingSec = Math.max(0, Math.ceil((h.roundEndsAt - now) / 1000));
  } else if (h.phase === 'ended') {
    remainingSec = 0;
  }
  return {
    phase: h.phase,
    monsterId: h.monsterId,
    monsterName: h.monsterName,
    survivorIds: Array.from(h.survivorIds),
    eliminatedIds: Array.from(h.eliminatedIds),
    countdownEndsAt: h.countdownEndsAt,
    roundEndsAt: h.roundEndsAt,
    endedAt: h.endedAt,
    nextRoundAt: h.nextRoundAt,
    remainingSec,
    winner: h.winner,
    roundNumber: h.roundNumber,
    minPlayersRequired: HUNT_MIN_PLAYERS,
    attackCooldownMs: HUNT_ATTACK_COOLDOWN_MS,
    monsterState: h.monsterState,
    grabbedVictimId: h.grabbedVictimId,
    grabbedVictimName: h.grabbedVictimName,
    grabAnchor: h.grabAnchor,
    stateStartedAt: h.stateStartedAt,
    stateEndsAt: h.stateEndsAt,
    holdDurationMs: HUNT_HOLD_MS,
    cooldownDurationMs: HUNT_COOLDOWN_MS,
  };
}

interface Room {
  id: string;
  name: string;
  code: string;
  isPrivate: boolean;
  hostId: string;
  activeMap: MapId;
  votes: Map<string, MapId>;
  voteTargetMap: MapId | null;
  voteCountdownEndsAt: number | null;
  voteTimer: NodeJS.Timeout | null;
  hunt: RoomHuntState;
  clients: Map<string, ClientSession>;
  objects: Map<string, SharedObjectState>;
  createdAt: number;
}

function getVotesNeeded(playerCount: number): number {
  return Math.max(2, Math.floor(playerCount / 2) + 1);
}

function buildMapVoteState(room: Room) {
  const counts: Record<string, number> = { playground: 0, backrooms: 0 };
  const voters: Record<string, string> = {};
  for (const [playerId, mapId] of room.votes.entries()) {
    if (!room.clients.has(playerId)) continue;
    counts[mapId] = (counts[mapId] ?? 0) + 1;
    voters[playerId] = mapId;
  }
  const playersInRoom = room.clients.size;
  const countdownSec =
    room.voteCountdownEndsAt !== null
      ? Math.max(1, Math.ceil((room.voteCountdownEndsAt - Date.now()) / 1000))
      : null;
  return {
    activeMap: room.activeMap,
    counts,
    voters,
    playersInRoom,
    minPlayersRequired: 2,
    votesNeeded: getVotesNeeded(playersInRoom),
    countdownSec,
    targetMap: room.voteTargetMap,
  };
}

function clearRoomVoteTimer(room: Room) {
  if (room.voteTimer) {
    clearInterval(room.voteTimer);
    room.voteTimer = null;
  }
  room.voteCountdownEndsAt = null;
  room.voteTargetMap = null;
}

interface SafetyReport {
  id: string;
  reporterId: string;
  targetId: string;
  roomId: string;
  reason: string;
  createdAt: number;
}

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeColor(raw: unknown): string {
  if (typeof raw === 'string' && ALLOWED_COLORS.has(raw.toLowerCase())) {
    return raw.toLowerCase();
  }
  return '#3da828';
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function generateRoomCode(rooms: Map<string, Room>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(5);
    for (let i = 0; i < 5; i++) {
      code += chars[bytes[i] % chars.length];
    }
    let exists = false;
    for (const r of rooms.values()) {
      if (r.code === code) {
        exists = true;
        break;
      }
    }
    if (!exists) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function makeDefaultState(id: string, username: string, color: string): PlayerStateSync {
  return {
    id,
    username,
    color,
    pos: { x: SPAWN_POINTS[1].x, y: SPAWN_POINTS[1].y, z: SPAWN_POINTS[1].z },
    yaw: SPAWN_POINTS[1].yaw,
    pitch: 0.04,
    eyeHeight: 1.44,
    grounded: true,
    crouched: false,
    state: 'idle',
    leftHand: {
      pos: { x: -0.45, y: 0.85, z: 2.3 },
      normal: { x: 0, y: 1, z: 0 },
      touching: false,
      active: false,
    },
    rightHand: {
      pos: { x: 0.45, y: 0.85, z: 2.3 },
      normal: { x: 0, y: 1, z: 0 },
      touching: false,
      active: false,
    },
    speaking: false,
    micMuted: false,
    mouthLevel: 0,
    voice: makeDefaultVoiceState(),
    timestamp: Date.now(),
  };
}

function safeSend(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getRoomSummary(room: Room) {
  return {
    id: room.id,
    name: room.name,
    code: room.code,
    isPrivate: room.isPrivate,
    playerCount: room.clients.size,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    hostId: room.hostId,
    activeMap: room.activeMap,
  };
}

function getPublicRoomSummaries(rooms: Map<string, Room>) {
  const list: ReturnType<typeof getRoomSummary>[] = [];
  for (const room of rooms.values()) {
    if (!room.isPrivate) {
      list.push(getRoomSummary(room));
    }
  }
  list.sort((a, b) => b.playerCount - a.playerCount);
  return list;
}

function broadcastRoom(room: Room, payload: unknown, excludeId?: string) {
  const raw = JSON.stringify(payload);
  for (const client of room.clients.values()) {
    if (excludeId && client.id === excludeId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function buildPlayerInfo(c: ClientSession, hostId: string) {
  return {
    id: c.id,
    username: c.username,
    color: c.color,
    isHost: c.id === hostId,
    speaking: c.voice.speaking,
    micMuted: c.voice.muted,
    voice: c.voice,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

  const rooms = new Map<string, Room>();
  const clients = new Map<string, ClientSession>();
  const reports: SafetyReport[] = [];
  const reportRateLimit = new Map<string, { windowStart: number; count: number }>();
  const iceRateLimit = new Map<string, { windowStart: number; count: number }>();

  const broadcastPublicRooms = () => {
    const summary = getPublicRoomSummaries(rooms);
    const raw = JSON.stringify({ type: 'rooms', rooms: summary });
    for (const c of clients.values()) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(raw);
      }
    }
  };

  const broadcastHuntState = (room: Room) => {
    broadcastRoom(room, { type: 'monsterHuntState', hunt: buildHuntSnapshot(room) });
  };

  const resetHuntToIdle = (room: Room) => {
    clearRoomHuntTimer(room);
    room.hunt.phase = 'idle';
    room.hunt.monsterId = null;
    room.hunt.monsterName = null;
    room.hunt.survivorIds.clear();
    room.hunt.eliminatedIds.clear();
    room.hunt.countdownEndsAt = null;
    room.hunt.roundEndsAt = null;
    room.hunt.endedAt = null;
    room.hunt.nextRoundAt = null;
    room.hunt.winner = null;
    room.hunt.lastAttackAt = 0;
    room.hunt.lastBroadcastSec = -1;
    clearMonsterCombatHold(room.hunt, 'IDLE');
    broadcastHuntState(room);
  };

  const finishHuntRound = (room: Room, winner: HuntWinner) => {
    const h = room.hunt;
    if (h.phase === 'ended') return;
    const now = Date.now();
    h.phase = 'ended';
    h.winner = winner;
    h.endedAt = now;
    h.roundEndsAt = null;
    h.nextRoundAt = room.clients.size >= HUNT_MIN_PLAYERS ? now + HUNT_END_SCREEN_MS : null;
    h.lastBroadcastSec = -1;
    clearMonsterCombatHold(h, 'IDLE');
    broadcastHuntState(room);
  };

  const executeFinalElimination = (room: Room, now: number) => {
    const h = room.hunt;
    const monsterId = h.monsterId;
    const victimId = h.grabbedVictimId;
    if (!monsterId || !victimId) {
      clearMonsterCombatHold(h, 'IDLE');
      broadcastHuntState(room);
      return;
    }
    const victim = room.clients.get(victimId);
    if (!victim || !h.survivorIds.has(victimId) || h.eliminatedIds.has(victimId)) {
      clearMonsterCombatHold(h, 'IDLE');
      broadcastHuntState(room);
      return;
    }

    h.eliminatedIds.add(victim.id);
    const aliveCount = Array.from(h.survivorIds).filter(
      (id) => room.clients.has(id) && !h.eliminatedIds.has(id),
    ).length;
    const event = {
      monsterId,
      victimId: victim.id,
      victimName: victim.username,
      at: now,
      aliveCount,
    };

    // Release any objects held by captured survivor
    for (const obj of room.objects.values()) {
      if (obj.heldBy === victim.id || obj.ownerId === victim.id) {
        obj.heldBy = null;
        obj.heldHand = null;
        obj.ownerId = null;
        obj.ownerUntil = 0;
        obj.seq++;
        obj.updatedAt = now;
        broadcastRoom(room, { type: 'objectUpdated', object: obj });
      }
    }

    // Move monster to COOLDOWN after finishing the elimination
    clearMonsterCombatHold(h, 'COOLDOWN');
    h.lastAttackAt = now;
    broadcastRoom(room, { type: 'playerCaptured', event, hunt: buildHuntSnapshot(room) });

    if (aliveCount === 0) {
      setTimeout(() => {
        if (!rooms.has(room.id)) return;
        if (room.hunt.phase === 'playing') {
          const stillAlive = Array.from(room.hunt.survivorIds).filter(
            (id) => room.clients.has(id) && !room.hunt.eliminatedIds.has(id),
          ).length;
          if (stillAlive === 0) finishHuntRound(room, 'monster');
        }
      }, 2500);
    }
  };

  const beginHuntRound = (room: Room) => {
    const players = Array.from(room.clients.values());
    if (players.length < HUNT_MIN_PLAYERS) {
      resetHuntToIdle(room);
      return;
    }
    const h = room.hunt;
    // Choose EXACTLY ONE random player as the monster
    const idx = crypto.randomInt(0, players.length);
    const chosen = players[idx];
    h.phase = 'playing';
    h.monsterId = chosen.id;
    h.monsterName = chosen.username;
    h.survivorIds.clear();
    h.eliminatedIds.clear();
    for (const p of players) {
      if (p.id !== chosen.id) h.survivorIds.add(p.id);
    }
    h.countdownEndsAt = null;
    h.endedAt = null;
    h.nextRoundAt = null;
    h.winner = null;
    h.lastAttackAt = 0;
    h.roundNumber++;
    h.roundEndsAt = Date.now() + HUNT_ROUND_DURATION_SEC * 1000;
    h.lastBroadcastSec = HUNT_ROUND_DURATION_SEC;
    clearMonsterCombatHold(h, 'IDLE');
    broadcastHuntState(room);
  };

  const ensureHuntTicker = (room: Room) => {
    if (room.hunt.timer) return;
    room.hunt.timer = setInterval(() => {
      if (!rooms.has(room.id)) {
        clearRoomHuntTimer(room);
        return;
      }
      const h = room.hunt;
      const now = Date.now();

      if (h.phase === 'countdown') {
        if (room.clients.size < HUNT_MIN_PLAYERS) {
          resetHuntToIdle(room);
          return;
        }
        const rem = h.countdownEndsAt !== null ? Math.max(0, Math.ceil((h.countdownEndsAt - now) / 1000)) : 0;
        if (rem <= 0) {
          beginHuntRound(room);
          return;
        }
        if (rem !== h.lastBroadcastSec) {
          h.lastBroadcastSec = rem;
          broadcastHuntState(room);
        }
        return;
      }

      if (h.phase === 'playing') {
        const aliveSurvivors = Array.from(h.survivorIds).filter(
          (id) => room.clients.has(id) && !h.eliminatedIds.has(id),
        );
        if (!h.monsterId || !room.clients.has(h.monsterId)) {
          finishHuntRound(room, 'survivors');
          return;
        }
        if (aliveSurvivors.length === 0) {
          finishHuntRound(room, 'monster');
          return;
        }

        // Advance authoritative 6-state monster combat machine
        const monsterClient = room.clients.get(h.monsterId);
        if (
          h.monsterState === 'GRABBING' ||
          h.monsterState === 'HOLDING' ||
          h.monsterState === 'READY_TO_ATTACK' ||
          h.monsterState === 'ATTACKING'
        ) {
          const victim = h.grabbedVictimId ? room.clients.get(h.grabbedVictimId) : null;
          if (!victim || !h.survivorIds.has(victim.id) || h.eliminatedIds.has(victim.id) || !monsterClient) {
            clearMonsterCombatHold(h, 'IDLE');
            broadcastHuntState(room);
          } else {
            // Keep server-side grab anchor synced right in front of monster
            const anchor = computeGrabAnchor(room, monsterClient);
            h.grabAnchor = anchor;
            victim.state.pos.x = anchor.x;
            victim.state.pos.y = anchor.y;
            victim.state.pos.z = anchor.z;

            if (h.monsterState === 'GRABBING' && h.stateEndsAt !== null && now >= h.stateEndsAt) {
              h.monsterState = 'HOLDING';
              h.stateStartedAt = now;
              h.stateEndsAt = now + HUNT_HOLD_MS;
              h.holdReadyAt = h.stateEndsAt;
              broadcastHuntState(room);
            } else if (h.monsterState === 'HOLDING' && h.stateEndsAt !== null && now >= h.stateEndsAt) {
              h.monsterState = 'READY_TO_ATTACK';
              h.stateStartedAt = now;
              h.stateEndsAt = now + HUNT_READY_TIMEOUT_MS;
              broadcastHuntState(room);
            } else if (h.monsterState === 'READY_TO_ATTACK' && h.stateEndsAt !== null && now >= h.stateEndsAt) {
              // Anti-softlock safety release if monster never triggers final attack
              clearMonsterCombatHold(h, 'COOLDOWN');
              broadcastHuntState(room);
            } else if (h.monsterState === 'ATTACKING' && h.stateEndsAt !== null && now >= h.stateEndsAt) {
              executeFinalElimination(room, now);
            }
          }
        } else if (h.monsterState === 'COOLDOWN' && h.stateEndsAt !== null && now >= h.stateEndsAt) {
          clearMonsterCombatHold(h, 'IDLE');
          broadcastHuntState(room);
        }

        const rem = h.roundEndsAt !== null ? Math.max(0, Math.ceil((h.roundEndsAt - now) / 1000)) : 0;
        if (rem <= 0) {
          finishHuntRound(room, 'survivors');
          return;
        }
        if (rem !== h.lastBroadcastSec) {
          h.lastBroadcastSec = rem;
          broadcastHuntState(room);
        }
        return;
      }

      if (h.phase === 'ended') {
        if (room.clients.size < HUNT_MIN_PLAYERS) {
          resetHuntToIdle(room);
          return;
        }
        if (h.nextRoundAt !== null && now >= h.nextRoundAt) {
          startHuntCountdown(room);
        }
        return;
      }

      clearRoomHuntTimer(room);
    }, 50);
  };

  const startHuntCountdown = (room: Room) => {
    if (room.clients.size < HUNT_MIN_PLAYERS) {
      resetHuntToIdle(room);
      return;
    }
    const h = room.hunt;
    h.phase = 'countdown';
    h.monsterId = null;
    h.monsterName = null;
    h.survivorIds.clear();
    h.eliminatedIds.clear();
    h.countdownEndsAt = Date.now() + HUNT_COUNTDOWN_SEC * 1000;
    h.roundEndsAt = null;
    h.endedAt = null;
    h.nextRoundAt = null;
    h.winner = null;
    h.lastAttackAt = 0;
    h.lastBroadcastSec = HUNT_COUNTDOWN_SEC;
    clearMonsterCombatHold(h, 'IDLE');
    broadcastHuntState(room);
    ensureHuntTicker(room);
  };

  const leaveCurrentRoom = (client: ClientSession, notifySelf: boolean) => {
    if (!client.roomId) return;
    const room = rooms.get(client.roomId);
    client.roomId = null;
    if (!room) {
      if (notifySelf) safeSend(client.ws, { type: 'left' });
      return;
    }

    room.clients.delete(client.id);
    room.votes.delete(client.id);
    // Immediately release any shared world objects held or owned by the departing player
    const now = Date.now();
    for (const obj of room.objects.values()) {
      if (obj.heldBy === client.id || obj.ownerId === client.id) {
        obj.heldBy = null;
        obj.heldHand = null;
        obj.ownerId = null;
        obj.ownerUntil = 0;
        obj.seq++;
        obj.updatedAt = now;
        broadcastRoom(room, { type: 'objectUpdated', object: obj });
      }
    }

    if (room.clients.size === 0) {
      clearRoomVoteTimer(room);
      clearRoomHuntTimer(room);
      rooms.delete(room.id);
    } else {
      let newHostId: string | undefined;
      if (room.hostId === client.id) {
        const next = room.clients.values().next().value;
        if (next) {
          room.hostId = next.id;
          newHostId = next.id;
        }
      }
      // Cancel vote countdown if room drops below 2 players or loses majority
      const voteState = buildMapVoteState(room);
      if (
        room.voteTargetMap &&
        (room.clients.size < 2 || (voteState.counts[room.voteTargetMap] ?? 0) < voteState.votesNeeded)
      ) {
        clearRoomVoteTimer(room);
      }
      broadcastRoom(room, {
        type: 'playerLeft',
        playerId: client.id,
        username: client.username,
        newHostId,
      });
      broadcastRoom(room, { type: 'mapVoteState', vote: buildMapVoteState(room) });

      // Update Monster Hunt if someone disconnects mid-round
      const h = room.hunt;
      if (h.phase === 'countdown' && room.clients.size < HUNT_MIN_PLAYERS) {
        resetHuntToIdle(room);
      } else if (h.phase === 'playing') {
        h.survivorIds.delete(client.id);
        h.eliminatedIds.delete(client.id);
        if (h.grabbedVictimId === client.id) {
          clearMonsterCombatHold(h, 'IDLE');
        }
        if (h.monsterId === client.id) {
          finishHuntRound(room, 'survivors');
        } else {
          const aliveCount = Array.from(h.survivorIds).filter(
            (id) => room.clients.has(id) && !h.eliminatedIds.has(id),
          ).length;
          if (aliveCount === 0) finishHuntRound(room, 'monster');
          else broadcastHuntState(room);
        }
      } else if (h.phase === 'ended' && room.clients.size < HUNT_MIN_PLAYERS) {
        resetHuntToIdle(room);
      }
    }

    if (notifySelf) safeSend(client.ws, { type: 'left' });
    broadcastPublicRooms();
  };

  const switchRoomMap = (room: Room, mapId: MapId) => {
    clearRoomVoteTimer(room);
    room.activeMap = mapId;
    room.votes.clear();
    room.objects = createInitialRoomObjects(mapId);
    const objects = Array.from(room.objects.values());
    const spawns = getSpawnPointsForMap(mapId);
    const vote = buildMapVoteState(room);
    let idx = 0;
    for (const c of room.clients.values()) {
      const spawnIndex = idx % spawns.length;
      const spawnPoint = spawns[spawnIndex] ?? spawns[0];
      c.spawnIndex = spawnIndex;
      c.state.pos = { x: spawnPoint.x, y: spawnPoint.y, z: spawnPoint.z };
      c.state.yaw = spawnPoint.yaw;
      c.state.pitch = 0.04;
      c.state.timestamp = Date.now();
      safeSend(c.ws, {
        type: 'mapChanged',
        mapId,
        objects,
        spawnPoint,
        spawnIndex,
        vote,
      });
      idx++;
    }
    // Automatically kick off the 10s Monster Hunt countdown when entering Backrooms with 2+ players!
    if (mapId === 'backrooms' && room.clients.size >= HUNT_MIN_PLAYERS) {
      startHuntCountdown(room);
    } else {
      resetHuntToIdle(room);
    }
    broadcastPublicRooms();
  };

  const joinRoomInternal = (client: ClientSession, room: Room) => {
    if (room.clients.size >= MAX_PLAYERS_PER_ROOM) {
      safeSend(client.ws, { type: 'error', message: `Room is full (max ${MAX_PLAYERS_PER_ROOM} players).` });
      return;
    }

    if (client.roomId && client.roomId !== room.id) {
      leaveCurrentRoom(client, false);
    }

    const spawns = getSpawnPointsForMap(room.activeMap);
    const spawnIndex = assignSpawnIndex(room);
    const spawnPoint = spawns[spawnIndex] ?? spawns[0];
    client.spawnIndex = spawnIndex;
    room.clients.set(client.id, client);
    client.roomId = room.id;
    client.state.username = client.username;
    client.state.color = client.color;
    client.state.pos = { x: spawnPoint.x, y: spawnPoint.y, z: spawnPoint.z };
    client.state.yaw = spawnPoint.yaw;
    client.state.pitch = 0.04;
    client.state.timestamp = Date.now();

    // Late joiners during an active Monster Hunt enter as eliminated spectators watching from the office
    if (room.hunt.phase === 'playing' && room.hunt.monsterId && room.hunt.monsterId !== client.id) {
      room.hunt.survivorIds.add(client.id);
      room.hunt.eliminatedIds.add(client.id);
    }

    const players = Array.from(room.clients.values()).map((c) => buildPlayerInfo(c, room.hostId));
    const states = Array.from(room.clients.values()).map((c) => c.state);
    const objects = Array.from(room.objects.values());
    const vote = buildMapVoteState(room);
    const hunt = buildHuntSnapshot(room);

    safeSend(client.ws, {
      type: 'joined',
      snapshot: {
        room: getRoomSummary(room),
        players,
        states,
        objects,
        youId: client.id,
        spawnPoint,
        spawnIndex,
        activeMap: room.activeMap,
        vote,
        hunt,
      },
    });

    broadcastRoom(
      room,
      {
        type: 'playerJoined',
        player: buildPlayerInfo(client, room.hostId),
        state: client.state,
      },
      client.id,
    );
    broadcastRoom(room, { type: 'mapVoteState', vote });

    // If Backrooms already has 2+ players and hunt is idle, auto-start the 10s countdown!
    if (
      room.activeMap === 'backrooms' &&
      room.hunt.phase === 'idle' &&
      room.clients.size >= HUNT_MIN_PLAYERS
    ) {
      startHuntCountdown(room);
    } else {
      broadcastHuntState(room);
    }

    broadcastPublicRooms();
  };

  // --- REST API ENDPOINTS ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      players: clients.size,
      maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
      turnixConfigured: Boolean(process.env.TURNIX_API_TOKEN?.trim()),
      turnConfigured: Boolean(
        process.env.TURN_URL && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL,
      ),
    });
  });

  app.post('/api/ice-servers', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const bucket = iceRateLimit.get(ip);
    if (!bucket || now - bucket.windowStart > 60_000) {
      iceRateLimit.set(ip, { windowStart: now, count: 1 });
    } else {
      bucket.count++;
      if (bucket.count > 20) {
        res.status(429).json({
          ok: false,
          source: 'stun-fallback',
          fallback: true,
          error: 'Too many ICE credential requests. Please wait a minute.',
          iceServers: DEFAULT_ICE_SERVERS,
          expiresAt: null,
        });
        return;
      }
    }

    const forceRefresh = Boolean(
      req.body && typeof req.body === 'object' && (req.body as Record<string, unknown>).forceRefresh === true,
    );
    const config = await resolveIceConfig(forceRefresh);
    res.status(config.statusCode).json({
      ok: config.ok,
      source: config.source,
      fallback: config.fallback,
      error: config.error,
      iceServers: config.iceServers,
      expiresAt: config.expiresAt,
      upstreamStatus: config.upstreamStatus ?? null,
      upstreamBody: config.upstreamBody ?? null,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getPublicRoomSummaries(rooms) });
  });

  app.post('/api/report', (req, res) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const bucket = reportRateLimit.get(ip);
    if (!bucket || now - bucket.windowStart > 60_000) {
      reportRateLimit.set(ip, { windowStart: now, count: 1 });
    } else {
      bucket.count++;
      if (bucket.count > 10) {
        res.status(429).json({ ok: false, error: 'Too many reports submitted. Please wait a minute.' });
        return;
      }
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid report payload.' });
      return;
    }
    const reporterId = sanitizeText(body.reporterId, 40, '');
    const targetId = sanitizeText(body.targetId, 40, '');
    const roomId = sanitizeText(body.roomId, 40, '');
    const reason = sanitizeText(body.reason, 180, 'Unspecified');
    if (!reporterId || !targetId) {
      res.status(400).json({ ok: false, error: 'Missing player identifiers.' });
      return;
    }
    if (reports.length >= MAX_REPORTS) {
      reports.shift();
    }
    reports.push({
      id: crypto.randomBytes(6).toString('hex'),
      reporterId,
      targetId,
      roomId,
      reason,
      createdAt: now,
    });
    res.json({ ok: true });
  });

  // --- WEBSOCKET REAL-TIME SYNC & WEBRTC SIGNALING ---
  wss.on('connection', (ws) => {
    const playerId = crypto.randomBytes(6).toString('hex');
    const client: ClientSession = {
      id: playerId,
      ws,
      roomId: null,
      spawnIndex: 1,
      username: `Gilla-${playerId.slice(0, 4).toUpperCase()}`,
      color: '#3da828',
      voice: makeDefaultVoiceState(),
      lastStateAt: 0,
      lastObjUpdateAt: new Map(),
      msgWindowStart: Date.now(),
      msgCount: 0,
      alive: true,
      state: makeDefaultState(playerId, `Gilla-${playerId.slice(0, 4).toUpperCase()}`, '#3da828'),
    };
    clients.set(playerId, client);

    const warmIce = getWarmIceConfigSnapshot();
    safeSend(ws, {
      type: 'welcome',
      playerId,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      iceServers: warmIce ? warmIce.iceServers : DEFAULT_ICE_SERVERS,
      iceSource: warmIce ? warmIce.source : 'loading',
      iceFallback: warmIce ? warmIce.fallback : false,
      iceError: warmIce ? warmIce.error : null,
      iceExpiresAt: warmIce ? warmIce.expiresAt : null,
    });
    safeSend(ws, { type: 'rooms', rooms: getPublicRoomSummaries(rooms) });

    if (!warmIce) {
      void resolveIceConfig(false).then((resolved) => {
        if (ws.readyState === WebSocket.OPEN) {
          safeSend(ws, {
            type: 'iceConfig',
            iceServers: resolved.iceServers,
            source: resolved.source,
            fallback: resolved.fallback,
            error: resolved.error,
            expiresAt: resolved.expiresAt,
          });
        }
      });
    }

    ws.on('pong', () => {
      client.alive = true;
    });

    ws.on('message', (data) => {
      // Lightweight per-socket rate limiting (max ~120 msgs / sec)
      const now = Date.now();
      if (now - client.msgWindowStart > 1000) {
        client.msgWindowStart = now;
        client.msgCount = 0;
      }
      client.msgCount++;
      if (client.msgCount > 120) return;

      let msg: Record<string, unknown>;
      try {
        const parsed = JSON.parse(data.toString());
        if (!parsed || typeof parsed !== 'object') return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;

      if (type === 'listRooms') {
        safeSend(ws, { type: 'rooms', rooms: getPublicRoomSummaries(rooms) });
        return;
      }

      if (type === 'createRoom') {
        if (rooms.size >= MAX_ROOMS) {
          safeSend(ws, { type: 'error', message: 'Server room limit reached. Try joining a public room.' });
          return;
        }
        client.username = sanitizeText(msg.username, 18, client.username);
        client.color = sanitizeColor(msg.color);
        const roomName = sanitizeText(msg.roomName, 28, `${client.username}'s Room`);
        const isPrivate = Boolean(msg.isPrivate);
        const room: Room = {
          id: crypto.randomBytes(6).toString('hex'),
          name: roomName,
          code: generateRoomCode(rooms),
          isPrivate,
          hostId: client.id,
          activeMap: 'playground',
          votes: new Map(),
          voteTargetMap: null,
          voteCountdownEndsAt: null,
          voteTimer: null,
          hunt: createEmptyHuntState(),
          clients: new Map(),
          objects: createInitialRoomObjects('playground'),
          createdAt: now,
        };
        rooms.set(room.id, room);
        joinRoomInternal(client, room);
        return;
      }

      if (type === 'playOnline') {
        client.username = sanitizeText(msg.username, 18, client.username);
        client.color = sanitizeColor(msg.color);
        // Fill the most-populated open public room first (keeps players together in Spawn!)
        let target: Room | undefined;
        let bestCount = -1;
        for (const r of rooms.values()) {
          if (!r.isPrivate && r.clients.size < MAX_PLAYERS_PER_ROOM) {
            if (r.clients.size > bestCount) {
              bestCount = r.clients.size;
              target = r;
            }
          }
        }
        if (!target) {
          if (rooms.size >= MAX_ROOMS) {
            safeSend(ws, { type: 'error', message: 'All server rooms are currently full. Try again shortly.' });
            return;
          }
          target = {
            id: crypto.randomBytes(6).toString('hex'),
            name: 'Winter Spawn Lobby',
            code: generateRoomCode(rooms),
            isPrivate: false,
            hostId: client.id,
            activeMap: 'playground',
            votes: new Map(),
            voteTargetMap: null,
            voteCountdownEndsAt: null,
            voteTimer: null,
            hunt: createEmptyHuntState(),
            clients: new Map(),
            objects: createInitialRoomObjects('playground'),
            createdAt: now,
          };
          rooms.set(target.id, target);
        }
        joinRoomInternal(client, target);
        return;
      }

      if (type === 'joinRoom') {
        client.username = sanitizeText(msg.username, 18, client.username);
        client.color = sanitizeColor(msg.color);
        let target: Room | undefined;
        if (typeof msg.roomId === 'string') {
          target = rooms.get(msg.roomId);
        } else if (typeof msg.code === 'string') {
          const normalized = msg.code.trim().toUpperCase().slice(0, 8);
          for (const r of rooms.values()) {
            if (r.code === normalized) {
              target = r;
              break;
            }
          }
        }
        if (!target) {
          safeSend(ws, { type: 'error', message: 'Room not found. Check the room code and try again.' });
          return;
        }
        joinRoomInternal(client, target);
        return;
      }

      if (type === 'leaveRoom') {
        leaveCurrentRoom(client, true);
        return;
      }

      if (type === 'updateIdentity') {
        client.username = sanitizeText(msg.username, 18, client.username);
        client.color = sanitizeColor(msg.color);
        client.state.username = client.username;
        client.state.color = client.color;
        if (client.roomId) {
          const room = rooms.get(client.roomId);
          if (room) {
            broadcastRoom(room, {
              type: 'playerUpdated',
              player: buildPlayerInfo(client, room.hostId),
            });
          }
        }
        return;
      }

      if (type === 'voiceState') {
        const nextVoice = sanitizeVoiceState(msg.voice, client.voice);
        client.voice = nextVoice;
        client.state.voice = nextVoice;
        client.state.speaking = nextVoice.speaking;
        client.state.micMuted = nextVoice.muted;
        if (client.roomId) {
          const room = rooms.get(client.roomId);
          if (room) {
            broadcastRoom(room, {
              type: 'playerVoiceUpdated',
              playerId: client.id,
              voice: nextVoice,
            });
          }
        }
        return;
      }

      // All remaining actions require active room membership
      if (!client.roomId) return;
      const room = rooms.get(client.roomId);
      if (!room) return;

      if (type === 'startMonsterHunt') {
        if (room.clients.size < HUNT_MIN_PLAYERS) {
          safeSend(ws, {
            type: 'error',
            message: 'Se necesitan al menos 2 jugadores en la sala para iniciar Monster Hunt.',
          });
          return;
        }
        if (room.hunt.phase === 'countdown' || room.hunt.phase === 'playing') {
          safeSend(ws, {
            type: 'error',
            message: 'Ya hay una partida de Monster Hunt en curso.',
          });
          return;
        }
        if (room.activeMap !== 'backrooms') {
          switchRoomMap(room, 'backrooms');
        } else {
          startHuntCountdown(room);
        }
        return;
      }

      // STEP 1 (FIRST CLICK): Authoritative GRAB ONLY — never attacks or eliminates directly!
      if (type === 'monsterGrab') {
        const h = room.hunt;
        if (h.phase !== 'playing' || h.monsterId !== client.id) return;
        // Must be IDLE and not already holding anyone
        if (h.monsterState !== 'IDLE' || h.grabbedVictimId !== null) return;

        const mx = client.state.pos.x;
        const my = client.state.pos.y;
        const mz = client.state.pos.z;
        const fwdX = -Math.sin(client.state.yaw);
        const fwdZ = -Math.cos(client.state.yaw);

        let closestVictim: ClientSession | null = null;
        let closestDist = HUNT_GRAB_RANGE;
        for (const sId of h.survivorIds) {
          if (h.eliminatedIds.has(sId)) continue;
          const victim = room.clients.get(sId);
          if (!victim) continue;
          const vx = victim.state.pos.x;
          const vy = victim.state.pos.y;
          const vz = victim.state.pos.z;
          const dx = vx - mx;
          const dy = vy - my;
          const dz = vz - mz;
          if (Math.abs(dy) > 2.6) continue;
          const dist = Math.hypot(dx, dz);
          if (dist > closestDist) continue;
          // Forward cone check (allow point-blank grabs < 1.35m)
          if (dist > 1.35) {
            const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.001, dist);
            if (dot < 0.15) continue;
          }
          // REAL SERVER-SIDE WALL / PILLAR LINE-OF-SIGHT CHECK (cannot grab through walls!)
          if (room.activeMap === 'backrooms') {
            const clearChest = hasClearLineOfSight(
              mx,
              my + 1.15,
              mz,
              vx,
              vy + 1.15,
              vz,
              BACKROOMS_WALL_AABBS,
            );
            if (!clearChest) continue;
          }
          closestDist = dist;
          closestVictim = victim;
        }

        // If grab misses (nobody in range or behind a wall): DO NOTHING!
        if (!closestVictim) return;

        // Grab succeeded -> enter GRABBING state, hold victim, release held objects
        h.monsterState = 'GRABBING';
        h.grabbedVictimId = closestVictim.id;
        h.grabbedVictimName = closestVictim.username;
        h.grabAnchor = computeGrabAnchor(room, client);
        h.stateStartedAt = now;
        h.stateEndsAt = now + HUNT_GRABBING_MS;
        h.holdReadyAt = now + HUNT_GRABBING_MS + HUNT_HOLD_MS;

        for (const obj of room.objects.values()) {
          if (obj.heldBy === closestVictim.id || obj.ownerId === closestVictim.id) {
            obj.heldBy = null;
            obj.heldHand = null;
            obj.ownerId = null;
            obj.ownerUntil = 0;
            obj.seq++;
            obj.updatedAt = now;
            broadcastRoom(room, { type: 'objectUpdated', object: obj });
          }
        }

        broadcastHuntState(room);
        return;
      }

      // STEP 3 (SECOND CLICK): FINAL ATTACK — strictly only allowed from READY_TO_ATTACK after holding!
      if (type === 'monsterAttack') {
        const h = room.hunt;
        if (h.phase !== 'playing' || h.monsterId !== client.id) return;
        // Strict server guards: must have completed the hold timer and still be holding a living survivor
        if (h.monsterState !== 'READY_TO_ATTACK') return;
        if (!h.grabbedVictimId || !h.holdReadyAt || now < h.holdReadyAt) return;
        const victim = room.clients.get(h.grabbedVictimId);
        if (!victim || !h.survivorIds.has(victim.id) || h.eliminatedIds.has(victim.id)) {
          clearMonsterCombatHold(h, 'IDLE');
          broadcastHuntState(room);
          return;
        }

        // Enter ATTACKING state, play attack animation for everyone, then eliminate on timer completion
        h.monsterState = 'ATTACKING';
        h.stateStartedAt = now;
        h.stateEndsAt = now + HUNT_ATTACKING_MS;
        broadcastRoom(room, { type: 'monsterAttackAnim', monsterId: client.id, at: now });
        broadcastHuntState(room);
        return;
      }

      if (type === 'castMapVote') {
        if (
          room.hunt.phase === 'playing' &&
          room.hunt.eliminatedIds.has(client.id)
        ) {
          safeSend(ws, { type: 'error', message: 'No puedes votar mientras eres espectador.' });
          return;
        }
        const rawMapId = msg.mapId;
        if (rawMapId === null) {
          room.votes.delete(client.id);
        } else if (typeof rawMapId === 'string' && VOTABLE_MAP_IDS.has(rawMapId as MapId)) {
          if (room.clients.size < 2) {
            safeSend(ws, {
              type: 'error',
              message: 'Se necesitan más de 1 jugador en la sala para votar.',
            });
            safeSend(ws, { type: 'mapVoteState', vote: buildMapVoteState(room) });
            return;
          }
          const mapId = rawMapId as MapId;
          if (room.activeMap === mapId) {
            safeSend(ws, { type: 'error', message: 'Ya estás jugando en ese mapa.' });
            return;
          }
          room.votes.set(client.id, mapId);
        } else {
          safeSend(ws, { type: 'error', message: 'Mapa no disponible para votación.' });
          return;
        }

        const voteState = buildMapVoteState(room);
        let candidateWinner: MapId | null = null;
        let bestVotes = 0;
        for (const mId of VOTABLE_MAP_IDS) {
          if (mId === room.activeMap) continue;
          const cnt = voteState.counts[mId] ?? 0;
          if (cnt >= voteState.votesNeeded && cnt > bestVotes) {
            bestVotes = cnt;
            candidateWinner = mId;
          }
        }

        if (room.clients.size >= 2 && candidateWinner) {
          if (!room.voteTimer || room.voteTargetMap !== candidateWinner) {
            if (room.voteTimer) clearRoomVoteTimer(room);
            const targetMap = candidateWinner;
            room.voteTargetMap = targetMap;
            room.voteCountdownEndsAt = Date.now() + MAP_VOTE_COUNTDOWN_SEC * 1000;
            broadcastRoom(room, { type: 'mapVoteState', vote: buildMapVoteState(room) });
            room.voteTimer = setInterval(() => {
              if (!rooms.has(room.id)) {
                clearRoomVoteTimer(room);
                return;
              }
              const current = buildMapVoteState(room);
              if (room.clients.size < 2 || (current.counts[targetMap] ?? 0) < current.votesNeeded) {
                clearRoomVoteTimer(room);
                broadcastRoom(room, { type: 'mapVoteState', vote: buildMapVoteState(room) });
                return;
              }
              if (room.voteCountdownEndsAt !== null && Date.now() >= room.voteCountdownEndsAt) {
                switchRoomMap(room, targetMap);
                return;
              }
              broadcastRoom(room, { type: 'mapVoteState', vote: current });
            }, 900);
            return;
          }
        } else if (room.voteTimer) {
          clearRoomVoteTimer(room);
        }

        broadcastRoom(room, { type: 'mapVoteState', vote: buildMapVoteState(room) });
        return;
      }

      if (type === 'state') {
        // Limit transform broadcasts to ~33 Hz max per player
        if (now - client.lastStateAt < 28) return;
        client.lastStateAt = now;

        const p = msg.payload as Record<string, unknown> | undefined;
        if (!p || typeof p !== 'object') return;
        const pos = p.pos as Record<string, unknown> | undefined;
        const lh = p.leftHand as Record<string, unknown> | undefined;
        const rh = p.rightHand as Record<string, unknown> | undefined;
        if (!pos || !lh || !rh) return;

        const lhPos = lh.pos as Record<string, unknown> | undefined;
        const lhNorm = lh.normal as Record<string, unknown> | undefined;
        const rhPos = rh.pos as Record<string, unknown> | undefined;
        const rhNorm = rh.normal as Record<string, unknown> | undefined;
        if (!lhPos || !lhNorm || !rhPos || !rhNorm) return;

        const stStr = typeof p.state === 'string' && ALLOWED_STATES.has(p.state) ? p.state : 'idle';

        const isHeldVictim =
          room.hunt.phase === 'playing' &&
          room.hunt.grabbedVictimId === client.id &&
          room.hunt.grabAnchor !== null;
        const serverPos = isHeldVictim && room.hunt.grabAnchor
          ? {
              x: room.hunt.grabAnchor.x,
              y: room.hunt.grabAnchor.y,
              z: room.hunt.grabAnchor.z,
            }
          : {
              x: clampNum(pos.x, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, 0),
              y: clampNum(pos.y, ARENA_Y_MIN, ARENA_Y_MAX, 0.42),
              z: clampNum(pos.z, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, 3.2),
            };

        client.state = {
          id: client.id,
          username: client.username,
          color: client.color,
          pos: serverPos,
          yaw: clampNum(p.yaw, -Math.PI * 1000, Math.PI * 1000, 0),
          pitch: clampNum(p.pitch, -1.5, 1.5, 0),
          eyeHeight: clampNum(p.eyeHeight, 0.5, 2.2, 1.44),
          grounded: Boolean(p.grounded),
          crouched: Boolean(p.crouched),
          state: stStr,
          leftHand: {
            pos: {
              x: clampNum(lhPos.x, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, 0),
              y: clampNum(lhPos.y, ARENA_Y_MIN, ARENA_Y_MAX, 1),
              z: clampNum(lhPos.z, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, 0),
            },
            normal: {
              x: clampNum(lhNorm.x, -1, 1, 0),
              y: clampNum(lhNorm.y, -1, 1, 1),
              z: clampNum(lhNorm.z, -1, 1, 0),
            },
            touching: Boolean(lh.touching),
            active: Boolean(lh.active),
          },
          rightHand: {
            pos: {
              x: clampNum(rhPos.x, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, 0),
              y: clampNum(rhPos.y, ARENA_Y_MIN, ARENA_Y_MAX, 1),
              z: clampNum(rhPos.z, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, 0),
            },
            normal: {
              x: clampNum(rhNorm.x, -1, 1, 0),
              y: clampNum(rhNorm.y, -1, 1, 1),
              z: clampNum(rhNorm.z, -1, 1, 0),
            },
            touching: Boolean(rh.touching),
            active: Boolean(rh.active),
          },
          speaking: client.voice.speaking,
          micMuted: client.voice.muted,
          mouthLevel: clampNum(p.mouthLevel, 0, 1, 0),
          voice: client.voice,
          timestamp: now,
        };

        broadcastRoom(room, { type: 'state', state: client.state }, client.id);
        return;
      }

      if (type === 'requestObjects') {
        safeSend(ws, { type: 'objectsSnapshot', objects: Array.from(room.objects.values()) });
        return;
      }

      if (type === 'objectGrab') {
        // Role guard: Monster, held victims & eliminated spectators cannot use survivor object pickup
        if (
          room.hunt.phase === 'playing' &&
          (room.hunt.monsterId === client.id ||
            room.hunt.eliminatedIds.has(client.id) ||
            room.hunt.grabbedVictimId === client.id)
        ) {
          return;
        }
        const objId = sanitizeText(msg.objectId, 40, '');
        const hand = msg.hand === 'left' ? 'left' : 'right';
        const obj = room.objects.get(objId);
        if (!obj) return;
        // Reject if another player is actively holding it
        if (obj.heldBy && obj.heldBy !== client.id && now < obj.ownerUntil) {
          safeSend(ws, {
            type: 'objectRejected',
            objectId: obj.id,
            reason: 'Another player is holding this object.',
            object: obj,
          });
          return;
        }
        obj.heldBy = client.id;
        obj.heldHand = hand;
        obj.ownerId = client.id;
        obj.ownerUntil = now + HOLD_LEASE_MS;
        obj.sleeping = false;
        obj.seq++;
        obj.updatedAt = now;
        broadcastRoom(room, { type: 'objectUpdated', object: obj });
        return;
      }

      if (type === 'objectImpulse') {
        if (
          room.hunt.phase === 'playing' &&
          (room.hunt.monsterId === client.id ||
            room.hunt.eliminatedIds.has(client.id) ||
            room.hunt.grabbedVictimId === client.id)
        ) {
          return;
        }
        const objId = sanitizeText(msg.objectId, 40, '');
        const obj = room.objects.get(objId);
        if (!obj) return;
        if (obj.heldBy && obj.heldBy !== client.id && now < obj.ownerUntil) {
          safeSend(ws, {
            type: 'objectRejected',
            objectId: obj.id,
            reason: 'Another player is holding this object.',
            object: obj,
          });
          return;
        }
        const pos = msg.pos as Record<string, unknown> | undefined;
        const rot = msg.rot as Record<string, unknown> | undefined;
        const lv = msg.linvel as Record<string, unknown> | undefined;
        const av = msg.angvel as Record<string, unknown> | undefined;
        if (!pos || !lv || !av) return;

        obj.heldBy = null;
        obj.heldHand = null;
        obj.ownerId = client.id;
        obj.ownerUntil = now + THROW_LEASE_MS;
        obj.pos = {
          x: clampNum(pos.x, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, obj.pos.x),
          y: clampNum(pos.y, ARENA_Y_MIN, ARENA_Y_MAX, obj.pos.y),
          z: clampNum(pos.z, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, obj.pos.z),
        };
        obj.rot = normalizeQuat(rot, obj.rot);
        obj.linvel = {
          x: clampNum(lv.x, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
          y: clampNum(lv.y, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
          z: clampNum(lv.z, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
        };
        obj.angvel = {
          x: clampNum(av.x, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
          y: clampNum(av.y, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
          z: clampNum(av.z, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
        };
        obj.sleeping = false;
        obj.seq++;
        obj.updatedAt = now;
        broadcastRoom(room, { type: 'objectUpdated', object: obj });
        return;
      }

      if (type === 'objectRelease') {
        const objId = sanitizeText(msg.objectId, 40, '');
        const obj = room.objects.get(objId);
        if (!obj) return;
        if (obj.heldBy !== client.id && obj.ownerId !== client.id) return;
        const pos = msg.pos as Record<string, unknown> | undefined;
        const rot = msg.rot as Record<string, unknown> | undefined;
        const lv = msg.linvel as Record<string, unknown> | undefined;
        const av = msg.angvel as Record<string, unknown> | undefined;
        if (pos) {
          obj.pos = {
            x: clampNum(pos.x, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, obj.pos.x),
            y: clampNum(pos.y, ARENA_Y_MIN, ARENA_Y_MAX, obj.pos.y),
            z: clampNum(pos.z, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, obj.pos.z),
          };
        }
        if (rot) obj.rot = normalizeQuat(rot, obj.rot);
        if (lv) {
          obj.linvel = {
            x: clampNum(lv.x, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
            y: clampNum(lv.y, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
            z: clampNum(lv.z, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
          };
        }
        if (av) {
          obj.angvel = {
            x: clampNum(av.x, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
            y: clampNum(av.y, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
            z: clampNum(av.z, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
          };
        }
        obj.heldBy = null;
        obj.heldHand = null;
        obj.ownerId = client.id;
        obj.ownerUntil = now + THROW_LEASE_MS;
        obj.sleeping = false;
        obj.seq++;
        obj.updatedAt = now;
        broadcastRoom(room, { type: 'objectUpdated', object: obj });
        return;
      }

      if (type === 'objectUpdate') {
        const objId = sanitizeText(msg.objectId, 40, '');
        const obj = room.objects.get(objId);
        if (!obj) return;
        // Enforce single temporary physics owner authority!
        if (obj.ownerId !== client.id || now > obj.ownerUntil) return;
        // Throttle per object to max ~25 Hz
        const prevSent = client.lastObjUpdateAt.get(objId) ?? 0;
        if (now - prevSent < 36) return;
        client.lastObjUpdateAt.set(objId, now);

        const incomingSeq = typeof msg.seq === 'number' && Number.isFinite(msg.seq) ? Math.floor(msg.seq) : 0;
        if (incomingSeq <= obj.seq) return;

        const pos = msg.pos as Record<string, unknown> | undefined;
        const rot = msg.rot as Record<string, unknown> | undefined;
        const lv = msg.linvel as Record<string, unknown> | undefined;
        const av = msg.angvel as Record<string, unknown> | undefined;
        if (!pos || !lv || !av) return;

        obj.pos = {
          x: clampNum(pos.x, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, obj.pos.x),
          y: clampNum(pos.y, ARENA_Y_MIN, ARENA_Y_MAX, obj.pos.y),
          z: clampNum(pos.z, -ARENA_XZ_LIMIT, ARENA_XZ_LIMIT, obj.pos.z),
        };
        obj.rot = normalizeQuat(rot, obj.rot);
        obj.linvel = {
          x: clampNum(lv.x, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
          y: clampNum(lv.y, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
          z: clampNum(lv.z, -MAX_OBJ_LINVEL, MAX_OBJ_LINVEL, 0),
        };
        obj.angvel = {
          x: clampNum(av.x, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
          y: clampNum(av.y, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
          z: clampNum(av.z, -MAX_OBJ_ANGVEL, MAX_OBJ_ANGVEL, 0),
        };
        obj.sleeping = Boolean(msg.sleeping);
        obj.seq = incomingSeq;
        obj.updatedAt = now;
        if (obj.heldBy === client.id) {
          obj.ownerUntil = now + HOLD_LEASE_MS;
        } else if (obj.sleeping) {
          obj.ownerId = null;
          obj.ownerUntil = 0;
        }
        broadcastRoom(room, { type: 'objectUpdated', object: obj }, client.id);
        return;
      }

      if (type === 'bell') {
        const bellId = sanitizeText(msg.bellId, 32, '');
        if (!bellId) return;
        broadcastRoom(room, { type: 'bell', bellId, fromId: client.id }, client.id);
        return;
      }

      // WebRTC signaling relay (strictly validated to same-room target peer!)
      if (type === 'webrtc_offer' || type === 'webrtc_answer' || type === 'webrtc_ice') {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.clients.get(targetId);
        if (!target || target.id === client.id) return;

        if (type === 'webrtc_offer' || type === 'webrtc_answer') {
          if (!msg.sdp || typeof msg.sdp !== 'object') return;
          safeSend(target.ws, {
            type,
            fromId: client.id,
            sdp: msg.sdp,
          });
        } else {
          if (!msg.candidate || typeof msg.candidate !== 'object') return;
          safeSend(target.ws, {
            type: 'webrtc_ice',
            fromId: client.id,
            candidate: msg.candidate,
          });
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(client, false);
      clients.delete(playerId);
    });

    ws.on('error', () => {
      leaveCurrentRoom(client, false);
      clients.delete(playerId);
    });
  });

  // Periodic WebSocket heartbeat to clean up dropped sockets
  const heartbeat = setInterval(() => {
    for (const c of clients.values()) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }, 25000);
  wss.on('close', () => clearInterval(heartbeat));

  // --- VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD) ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Gilla VR multiplayer server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
