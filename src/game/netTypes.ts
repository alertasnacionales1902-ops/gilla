import type { MovementState } from './types';

export const MAX_PLAYERS_PER_ROOM = 8;

export interface SpawnPointSpec {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type MapId = 'playground' | 'backrooms';

export interface MapCatalogEntry {
  id: MapId;
  name: string;
  subtitle: string;
}

// Votable maps catalog (displayed on the physical hand-touch voting screens)
export const VOTABLE_MAPS: MapCatalogEntry[] = [
  {
    id: 'playground',
    name: 'SPAWN / PLAYGROUND',
    subtitle: 'Winter Hall · Bosque y Rampas',
  },
  {
    id: 'backrooms',
    name: 'BACKROOMS (LEVEL 0)',
    subtitle: '14 Zonas · Laberinto Completo',
  },
];

export interface MapVoteState {
  activeMap: MapId;
  counts: Record<string, number>;
  voters: Record<string, string>;
  playersInRoom: number;
  minPlayersRequired: number;
  votesNeeded: number;
  countdownSec: number | null;
  targetMap: MapId | null;
}

// 8 non-overlapping spawn points inside the MUCH LARGER Winter Spawn Hall (40m x 28m, facing -Z)
export const SPAWN_POINTS: SpawnPointSpec[] = [
  { x: -6.5, y: 0.05, z: 34.5, yaw: -0.15 },
  { x: 0.0, y: 0.05, z: 35.5, yaw: 0.0 },
  { x: 6.5, y: 0.05, z: 34.5, yaw: 0.15 },
  { x: -11.5, y: 0.05, z: 28.5, yaw: -0.32 },
  { x: 11.5, y: 0.05, z: 28.5, yaw: 0.32 },
  { x: -4.8, y: 0.05, z: 25.5, yaw: -0.1 },
  { x: 4.8, y: 0.05, z: 25.5, yaw: 0.1 },
  { x: 0.0, y: 0.05, z: 21.5, yaw: 0.0 },
];

// 8 non-overlapping spawn points inside Backrooms (1. SALA PRINCIPAL, facing -Z toward furniture pile)
export const BACKROOMS_SPAWN_POINTS: SpawnPointSpec[] = [
  { x: -3.6, y: 0.05, z: -2.0, yaw: -0.12 },
  { x: 0.0, y: 0.05, z: -1.5, yaw: 0.0 },
  { x: 3.6, y: 0.05, z: -2.0, yaw: 0.12 },
  { x: -6.2, y: 0.05, z: -4.6, yaw: -0.25 },
  { x: 6.2, y: 0.05, z: -4.6, yaw: 0.25 },
  { x: -2.4, y: 0.05, z: -5.8, yaw: -0.08 },
  { x: 2.4, y: 0.05, z: -5.8, yaw: 0.08 },
  { x: 0.0, y: 0.05, z: -7.8, yaw: 0.0 },
];

export interface QuatTuple {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface WorldObjectSpec {
  id: string;
  kind: 'ball' | 'cube';
  radius: number;
  halfHeight?: number;
  x: number;
  y: number;
  z: number;
  zone: 'spawn' | 'playground' | 'backrooms';
  colorVariant?: 'coral' | 'mint' | 'coconut' | 'blue' | 'gold';
}

// Authoritative catalog of interactive shared physics objects per room (Playground + Spawn Hall)
export const WORLD_OBJECT_SPECS: WorldObjectSpec[] = [
  // Inside the enlarged Winter Spawn Hall (immediate shared play!)
  { id: 'spawn_ball_0', kind: 'ball', radius: 0.6, x: -4.6, y: 0.9, z: 22.8, zone: 'spawn', colorVariant: 'coconut' },
  { id: 'spawn_ball_1', kind: 'ball', radius: 0.56, x: 5.8, y: 0.9, z: 21.6, zone: 'spawn', colorVariant: 'blue' },
  { id: 'spawn_cube_0', kind: 'cube', radius: 0.48, halfHeight: 0.48, x: 2.2, y: 0.75, z: 23.4, zone: 'spawn', colorVariant: 'coral' },
  { id: 'spawn_cube_1', kind: 'cube', radius: 0.48, halfHeight: 0.48, x: 3.6, y: 0.75, z: 24.4, zone: 'spawn', colorVariant: 'mint' },
  { id: 'spawn_cube_2', kind: 'cube', radius: 0.45, halfHeight: 0.45, x: 2.9, y: 1.75, z: 23.9, zone: 'spawn', colorVariant: 'gold' },
  // Central outdoor playground deck
  { id: 'ball_0', kind: 'ball', radius: 0.65, x: 2.6, y: 1.4, z: 0.4, zone: 'playground', colorVariant: 'coconut' },
  { id: 'ball_1', kind: 'ball', radius: 0.65, x: -1.4, y: 1.4, z: -2.1, zone: 'playground', colorVariant: 'coconut' },
  { id: 'ball_2', kind: 'ball', radius: 0.65, x: 4.4, y: 1.4, z: 3.2, zone: 'playground', colorVariant: 'coconut' },
  { id: 'cube_0', kind: 'cube', radius: 0.46, halfHeight: 0.46, x: 4.8, y: 1.0, z: -3.5, zone: 'playground', colorVariant: 'coral' },
  { id: 'cube_1', kind: 'cube', radius: 0.46, halfHeight: 0.46, x: 5.8, y: 1.0, z: -2.2, zone: 'playground', colorVariant: 'mint' },
  { id: 'cube_2', kind: 'cube', radius: 0.46, halfHeight: 0.46, x: 5.1, y: 2.2, z: -3.0, zone: 'playground', colorVariant: 'coral' },
];

// Shared interactive physics objects inside reconstructed Backrooms (Level 0)
export const BACKROOMS_OBJECT_SPECS: WorldObjectSpec[] = [
  // Sala Principal
  { id: 'br_ball_0', kind: 'ball', radius: 0.56, x: 5.2, y: 0.9, z: -13.1, zone: 'backrooms', colorVariant: 'coconut' },
  { id: 'br_cube_0', kind: 'cube', radius: 0.44, halfHeight: 0.44, x: 7.6, y: 0.8, z: -16.6, zone: 'backrooms', colorVariant: 'gold' },
  { id: 'br_cube_1', kind: 'cube', radius: 0.44, halfHeight: 0.44, x: -3.0, y: 0.8, z: -15.7, zone: 'backrooms', colorVariant: 'coral' },
  // Oficina
  { id: 'br_office_cube', kind: 'cube', radius: 0.42, halfHeight: 0.42, x: -36.6, y: 0.8, z: -2.1, zone: 'backrooms', colorVariant: 'mint' },
  { id: 'br_office_ball', kind: 'ball', radius: 0.5, x: -42.1, y: 0.9, z: 4.8, zone: 'backrooms', colorVariant: 'blue' },
  // Habitacion Hundida
  { id: 'br_sunken_ball', kind: 'ball', radius: 0.55, x: 40.0, y: 0.9, z: -7.6, zone: 'backrooms', colorVariant: 'coconut' },
  // Habitacion de la Television
  { id: 'br_tv_cube', kind: 'cube', radius: 0.4, halfHeight: 0.4, x: 2.1, y: 0.75, z: 48.3, zone: 'backrooms', colorVariant: 'blue' },
  // Expansion Zones (Galería de Columnas, Laberinto, Salón del Eco)
  { id: 'br_hypo_ball', kind: 'ball', radius: 0.54, x: 46.9, y: 0.9, z: -49.7, zone: 'backrooms', colorVariant: 'coconut' },
  { id: 'br_maze_cube', kind: 'cube', radius: 0.42, halfHeight: 0.42, x: -33.1, y: 0.8, z: 35.9, zone: 'backrooms', colorVariant: 'gold' },
  { id: 'br_echo_ball', kind: 'ball', radius: 0.6, x: -11.0, y: 0.95, z: 85.6, zone: 'backrooms', colorVariant: 'blue' },
  { id: 'br_echo_cube', kind: 'cube', radius: 0.46, halfHeight: 0.46, x: 6.2, y: 0.8, z: 88.3, zone: 'backrooms', colorVariant: 'coral' },
];

export function getObjectSpecsForMap(mapId: MapId): WorldObjectSpec[] {
  return mapId === 'backrooms' ? BACKROOMS_OBJECT_SPECS : WORLD_OBJECT_SPECS;
}

export function getSpawnPointsForMap(mapId: MapId): SpawnPointSpec[] {
  return mapId === 'backrooms' ? BACKROOMS_SPAWN_POINTS : SPAWN_POINTS;
}

export interface NetObjectState {
  id: string;
  kind: 'ball' | 'cube';
  pos: Vec3Tuple;
  rot: QuatTuple;
  linvel: Vec3Tuple;
  angvel: Vec3Tuple;
  heldBy: string | null;
  heldHand: 'left' | 'right' | null;
  ownerId: string | null;
  ownerUntil: number;
  seq: number;
  sleeping: boolean;
  updatedAt: number;
}

export interface GorillaColorOption {
  id: string;
  label: string;
  hex: string;
}

export const GORILLA_COLORS: GorillaColorOption[] = [
  { id: 'leaf', label: 'Leaf Green', hex: '#3da828' },
  { id: 'cobalt', label: 'Cobalt Blue', hex: '#3376d8' },
  { id: 'sunset', label: 'Sunset Orange', hex: '#e07a2c' },
  { id: 'berry', label: 'Berry Pink', hex: '#d44c8a' },
  { id: 'cyan', label: 'Sky Cyan', hex: '#2aa6b8' },
  { id: 'gold', label: 'Lemon Gold', hex: '#d9b126' },
  { id: 'plum', label: 'Plum Violet', hex: '#834ec9' },
  { id: 'slate', label: 'Charcoal', hex: '#586269' },
];

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface NetHandState {
  pos: Vec3Tuple;
  normal: Vec3Tuple;
  touching: boolean;
  active: boolean;
}

export type MicPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unavailable';

export interface PlayerVoiceState {
  permission: MicPermissionState;
  micEnabled: boolean;
  muted: boolean;
  pttEnabled: boolean;
  pttHeld: boolean;
  transmitting: boolean;
  speaking: boolean;
}

export interface PeerVoiceDiagnostics {
  peerId: string;
  connectionState: string;
  iceConnectionState: string;
  signalingState: string;
  hasRemoteAudioTrack: boolean;
  remoteTrackState: string;
  remoteTrackMuted: boolean;
  audioElPlaying: boolean;
  audioElMuted: boolean;
  inboundBytes: number;
  inboundPackets: number;
  selectedCandidateType: string;
  lastError: string | null;
}

export interface VoiceDiagnosticsSnapshot {
  permission: MicPermissionState;
  micEnabled: boolean;
  localTrackState: string;
  localTrackEnabled: boolean;
  localTrackLabel: string;
  localLevel: number;
  audioContextState: string;
  autoplayBlocked: boolean;
  globalMuted: boolean;
  pttEnabled: boolean;
  pttHeld: boolean;
  transmitting: boolean;
  speaking: boolean;
  peers: PeerVoiceDiagnostics[];
}

export type HuntPhase = 'idle' | 'countdown' | 'playing' | 'ended';
export type HuntWinner = 'monster' | 'survivors' | null;
export type HuntRole = 'none' | 'monster' | 'survivor' | 'spectator';
export type MonsterCombatState =
  | 'IDLE'
  | 'GRABBING'
  | 'HOLDING'
  | 'READY_TO_ATTACK'
  | 'ATTACKING'
  | 'COOLDOWN';

export interface MonsterHuntState {
  phase: HuntPhase;
  monsterId: string | null;
  monsterName: string | null;
  survivorIds: string[];
  eliminatedIds: string[];
  countdownEndsAt: number | null;
  roundEndsAt: number | null;
  endedAt: number | null;
  nextRoundAt: number | null;
  remainingSec: number;
  winner: HuntWinner;
  roundNumber: number;
  minPlayersRequired: number;
  attackCooldownMs: number;
  // Server-authoritative 6-state grab/hold/attack combat state machine
  monsterState: MonsterCombatState;
  grabbedVictimId: string | null;
  grabbedVictimName: string | null;
  grabAnchor: Vec3Tuple | null;
  stateStartedAt: number | null;
  stateEndsAt: number | null;
  holdDurationMs: number;
  cooldownDurationMs: number;
}

export interface CaptureEvent {
  monsterId: string;
  victimId: string;
  victimName: string;
  at: number;
  aliveCount: number;
}

export interface SecurityCameraSpec {
  id: string;
  label: string;
  zone: string;
  pos: Vec3Tuple;
  lookAt: Vec3Tuple;
  fov: number;
}

// Authoritative real Backrooms Level 0 security camera positions (scaled SX=1.38, SZ=1.38, SY=1.5)
export const BACKROOMS_SECURITY_CAMERAS: SecurityCameraSpec[] = [
  {
    id: 'cam_01',
    label: 'CAM 01',
    zone: 'Sala Principal',
    pos: { x: 18.0, y: 6.1, z: 2.0 },
    lookAt: { x: -4.0, y: 1.5, z: -16.0 },
    fov: 68,
  },
  {
    id: 'cam_02',
    label: 'CAM 02',
    zone: 'Oficina',
    pos: { x: -24.5, y: 6.0, z: -16.0 },
    lookAt: { x: -44.0, y: 1.4, z: 2.0 },
    fov: 68,
  },
  {
    id: 'cam_03',
    label: 'CAM 03',
    zone: 'Habitación del Vacío',
    pos: { x: 16.0, y: 6.2, z: -42.0 },
    lookAt: { x: -2.0, y: 1.2, z: -56.0 },
    fov: 70,
  },
  {
    id: 'cam_04',
    label: 'CAM 04',
    zone: 'Sala de la TV',
    pos: { x: -8.0, y: 5.5, z: 44.0 },
    lookAt: { x: 3.0, y: 1.4, z: 54.0 },
    fov: 66,
  },
  {
    id: 'cam_05',
    label: 'CAM 05',
    zone: 'Galería de Columnas',
    pos: { x: 30.0, y: 6.2, z: -30.0 },
    lookAt: { x: 60.0, y: 1.6, z: -58.0 },
    fov: 72,
  },
  {
    id: 'cam_06',
    label: 'CAM 06',
    zone: 'Salón del Eco',
    pos: { x: 24.0, y: 8.8, z: 72.0 },
    lookAt: { x: -18.0, y: 1.5, z: 92.0 },
    fov: 74,
  },
];

export const PLAYGROUND_SECURITY_CAMERAS: SecurityCameraSpec[] = [
  {
    id: 'cam_01',
    label: 'CAM 01',
    zone: 'Spawn Hall',
    pos: { x: 14.0, y: 5.8, z: 36.0 },
    lookAt: { x: 0, y: 1.4, z: 22.0 },
    fov: 70,
  },
  {
    id: 'cam_02',
    label: 'CAM 02',
    zone: 'Patio Central',
    pos: { x: 16.0, y: 8.0, z: 12.0 },
    lookAt: { x: 0, y: 1.4, z: -4.0 },
    fov: 72,
  },
  {
    id: 'cam_03',
    label: 'CAM 03',
    zone: 'Mirador Norte',
    pos: { x: -18.0, y: 9.0, z: -18.0 },
    lookAt: { x: 4.0, y: 1.6, z: 4.0 },
    fov: 70,
  },
  {
    id: 'cam_04',
    label: 'CAM 04',
    zone: 'Torre Este',
    pos: { x: 22.0, y: 8.5, z: -10.0 },
    lookAt: { x: -4.0, y: 1.8, z: 0.0 },
    fov: 68,
  },
];

export interface NetPlayerState {
  id: string;
  username: string;
  color: string;
  pos: Vec3Tuple;
  yaw: number;
  pitch: number;
  eyeHeight: number;
  grounded: boolean;
  crouched: boolean;
  state: MovementState;
  leftHand: NetHandState;
  rightHand: NetHandState;
  speaking: boolean;
  micMuted: boolean;
  mouthLevel?: number;
  voice?: PlayerVoiceState;
  timestamp: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  code: string;
  isPrivate: boolean;
  playerCount: number;
  maxPlayers: number;
  hostId: string;
  activeMap?: MapId;
}

export interface RoomPlayerInfo {
  id: string;
  username: string;
  color: string;
  isHost: boolean;
  speaking: boolean;
  micMuted: boolean;
  voice: PlayerVoiceState;
}

export interface RoomSnapshot {
  room: RoomSummary;
  players: RoomPlayerInfo[];
  states: NetPlayerState[];
  objects: NetObjectState[];
  youId: string;
  spawnPoint: SpawnPointSpec;
  spawnIndex: number;
  activeMap: MapId;
  vote: MapVoteState;
  hunt?: MonsterHuntState;
}

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline';

export type VoiceStatus =
  | 'off'
  | 'requesting'
  | 'ready'
  | 'denied'
  | 'unavailable';

export interface PlayerIdentity {
  username: string;
  color: string;
}

export type ClientMessage =
  | { type: 'listRooms' }
  | {
      type: 'createRoom';
      roomName: string;
      isPrivate: boolean;
      username: string;
      color: string;
    }
  | {
      type: 'joinRoom';
      roomId?: string;
      code?: string;
      username: string;
      color: string;
    }
  | {
      type: 'playOnline';
      username: string;
      color: string;
    }
  | { type: 'leaveRoom' }
  | { type: 'updateIdentity'; username: string; color: string }
  | { type: 'voiceState'; voice: Partial<PlayerVoiceState> }
  | { type: 'castMapVote'; mapId: MapId | null }
  | { type: 'startMonsterHunt' }
  | { type: 'monsterGrab' }
  | { type: 'monsterAttack' }
  | { type: 'requestObjects' }
  | { type: 'objectGrab'; objectId: string; hand: 'left' | 'right' }
  | {
      type: 'objectUpdate';
      objectId: string;
      seq: number;
      pos: Vec3Tuple;
      rot: QuatTuple;
      linvel: Vec3Tuple;
      angvel: Vec3Tuple;
      sleeping: boolean;
    }
  | {
      type: 'objectRelease';
      objectId: string;
      seq: number;
      pos: Vec3Tuple;
      rot: QuatTuple;
      linvel: Vec3Tuple;
      angvel: Vec3Tuple;
    }
  | {
      type: 'objectImpulse';
      objectId: string;
      pos: Vec3Tuple;
      rot: QuatTuple;
      linvel: Vec3Tuple;
      angvel: Vec3Tuple;
    }
  | { type: 'state'; payload: Omit<NetPlayerState, 'id' | 'username' | 'color' | 'timestamp'> }
  | { type: 'bell'; bellId: string }
  | { type: 'webrtc_offer'; targetId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc_answer'; targetId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc_ice'; targetId: string; candidate: RTCIceCandidateInit };

export type IceServerSource = 'loading' | 'turnix' | 'env-turn' | 'stun-fallback';

export interface IceConfigPayload {
  iceServers: RTCIceServer[];
  source: IceServerSource;
  fallback: boolean;
  error: string | null;
  expiresAt: number | null;
}

export type ServerMessage =
  | {
      type: 'welcome';
      playerId: string;
      maxPlayers: number;
      iceServers: RTCIceServer[];
      iceSource?: IceServerSource;
      iceFallback?: boolean;
      iceError?: string | null;
      iceExpiresAt?: number | null;
    }
  | ({ type: 'iceConfig' } & IceConfigPayload)
  | { type: 'rooms'; rooms: RoomSummary[] }
  | { type: 'joined'; snapshot: RoomSnapshot }
  | { type: 'left' }
  | { type: 'playerJoined'; player: RoomPlayerInfo; state: NetPlayerState }
  | { type: 'playerLeft'; playerId: string; username: string; newHostId?: string }
  | { type: 'playerUpdated'; player: RoomPlayerInfo }
  | { type: 'playerVoiceUpdated'; playerId: string; voice: PlayerVoiceState }
  | { type: 'mapVoteState'; vote: MapVoteState }
  | {
      type: 'mapChanged';
      mapId: MapId;
      objects: NetObjectState[];
      spawnPoint: SpawnPointSpec;
      spawnIndex: number;
      vote: MapVoteState;
    }
  | { type: 'monsterHuntState'; hunt: MonsterHuntState }
  | { type: 'monsterAttackAnim'; monsterId: string; at: number }
  | { type: 'playerCaptured'; event: CaptureEvent; hunt: MonsterHuntState }
  | { type: 'objectsSnapshot'; objects: NetObjectState[] }
  | { type: 'objectUpdated'; object: NetObjectState }
  | { type: 'objectRejected'; objectId: string; reason: string; object: NetObjectState }
  | { type: 'state'; state: NetPlayerState }
  | { type: 'bell'; bellId: string; fromId: string }
  | { type: 'webrtc_offer'; fromId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc_answer'; fromId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc_ice'; fromId: string; candidate: RTCIceCandidateInit }
  | { type: 'error'; message: string };
