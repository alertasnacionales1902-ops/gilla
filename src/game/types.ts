import type * as THREE from 'three';
import type {
  CaptureEvent,
  ConnectionStatus,
  HuntRole,
  IceServerSource,
  MapId,
  MapVoteState,
  MonsterHuntState,
  RoomPlayerInfo,
  RoomSummary,
  VoiceDiagnosticsSnapshot,
  VoiceStatus,
} from './netTypes';

export type HandSide = 'left' | 'right';

export type MovementState =
  | 'idle'
  | 'pushing'
  | 'running'
  | 'airborne'
  | 'climbing'
  | 'wallBounce'
  | 'crouching'
  | 'landing';

export type SurfaceType = 'grass' | 'wood' | 'stone' | 'bark' | 'bounce' | 'metal';

export interface BoxColliderDef {
  kind: 'box';
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  surface: SurfaceType;
  climbable?: boolean;
}

export interface CylinderColliderDef {
  kind: 'cylinder';
  id: string;
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  surface: SurfaceType;
  climbable?: boolean;
}

export interface RampColliderDef {
  kind: 'ramp';
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  topY: number;
  dir: '+x' | '-x' | '+z' | '-z';
  surface: SurfaceType;
}

export type MapColliderDef = BoxColliderDef | CylinderColliderDef | RampColliderDef;

export interface BouncePad {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  impulseY: number;
  impulseForward?: number;
  mesh?: THREE.Object3D;
  squash: number;
}

export interface BellProp {
  id: string;
  label: string;
  position: THREE.Vector3;
  radius: number;
  cooldown: number;
  activated: boolean;
  ringTimer: number;
  mesh: THREE.Object3D;
}

export interface DynamicPropDef {
  id: string;
  kind: 'ball' | 'cube';
  radius: number;
  halfHeight?: number;
  mesh: THREE.Mesh;
  spawnPos: THREE.Vector3;
}

export interface HandState {
  side: HandSide;
  active: boolean; // LMB or RMB held
  touching: boolean; // Physically colliding with a surface
  pinned: boolean; // Locked onto surface contact point while pushing
  worldPos: THREE.Vector3; // Rendered/simulated hand center
  pinPos: THREE.Vector3; // Exact surface anchor while pinned
  contactNormal: THREE.Vector3;
  surface: SurfaceType;
  extend: number; // 0 (retracted rest) -> 1 (fully extended reach)
  slapTimer: number;
  pushCooldown: number;
  grabbingDynamic: boolean;
  swingPhase: number;
}

export interface PhysicsEvents {
  onHandSlap?: (
    side: HandSide,
    surface: SurfaceType,
    intensity: number,
    worldPos: THREE.Vector3,
    normal: THREE.Vector3,
  ) => void;
  onJump?: (withHandBoost: boolean) => void;
  onLand?: (surface: SurfaceType, impactSpeed: number) => void;
  onWallBounce?: (side: HandSide, worldPos: THREE.Vector3, normal: THREE.Vector3) => void;
  onBouncePad?: (padId: string, worldPos: THREE.Vector3) => void;
  onBellHit?: (bell: BellProp) => void;
}

export interface HudSnapshot {
  speed: number;
  fps: number;
  state: MovementState;
  leftActive: boolean;
  leftTouching: boolean;
  rightActive: boolean;
  rightTouching: boolean;
  crouched: boolean;
  pointerLocked: boolean;
  grounded: boolean;
  bellsRung: number;
  totalBells: number;
  muted: boolean;
  elevation: number;
  ready: boolean;
  // Multiplayer & Voice state
  connectionStatus: ConnectionStatus;
  connectionMessage: string | null;
  room: RoomSummary | null;
  publicRooms: RoomSummary[];
  players: RoomPlayerInfo[];
  youId: string | null;
  voiceStatus: VoiceStatus;
  voiceError: string | null;
  micEnabled: boolean;
  voiceGlobalMuted: boolean;
  pttEnabled: boolean;
  pttHeld: boolean;
  micTransmitting: boolean;
  autoplayBlocked: boolean;
  speaking: boolean;
  mutedPeerIds: string[];
  blockedPeerIds: string[];
  iceSource: IceServerSource;
  iceError: string | null;
  iceFallbackActive: boolean;
  iceLoading: boolean;
  voiceDiagnostics: VoiceDiagnosticsSnapshot | null;
  toast: string | null;
  heldObjectId: string | null;
  nearbyObjectId: string | null;
  publicAutoJoining: boolean;
  userLeftRoom: boolean;
  activeMap: MapId;
  voteState: MapVoteState | null;
  radioEnabled: boolean;
  loadProgress: number;
  loadLabel: string;
  touchVoteHoverMapId: MapId | null;
  // Monster Hunt & FNAF Security Office Spectator
  huntState: MonsterHuntState | null;
  huntRole: HuntRole;
  huntRemainingSec: number;
  huntCountdownSec: number | null;
  attackCooldownRatio: number; // 0 = ready, 1 = just attacked
  roleReveal: 'monster' | 'survivor' | null;
  captureCinematicActive: boolean;
  captureFadeAlpha: number;
  spectatorMode: boolean;
  monitorOpen: boolean;
  activeCameraIndex: number;
  cameraCount: number;
  activeCameraLabel: string;
  activeCameraZone: string;
  monsterVisibleOnCam: boolean;
  survivorsVisibleOnCam: number;
  monsterMicLevel: number;
  monsterMicPromptVisible: boolean;
  captureEvent: CaptureEvent | null;
  monsterCombatState: import('./netTypes').MonsterCombatState;
  monsterHoldProgress: number; // 0..1 during HOLDING preparation countdown
  monsterCooldownRatio: number; // 0 = ready, 1 = just entered cooldown
  grabbedVictimName: string | null;
  isHeldByMonster: boolean;
}
