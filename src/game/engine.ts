import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { buildBackroomsMap } from './backroomsMap';
import { GillaVRRig } from './gilla';
import { buildPlaygroundMap, type PlaygroundMap } from './map';
import { MicLevelMonitor } from './micLevelMonitor';
import {
  createMonsterTextures,
  MonsterAvatar,
  MonsterFirstPersonArms,
  type MonsterTextureSet,
} from './monsterRig';
import { MultiplayerClient } from './multiplayer';
import {
  BACKROOMS_SECURITY_CAMERAS,
  PLAYGROUND_SECURITY_CAMERAS,
  type CaptureEvent,
  type ConnectionStatus,
  type HuntRole,
  type IceConfigPayload,
  type IceServerSource,
  type MapId,
  type MapVoteState,
  type MonsterCombatState,
  type MonsterHuntState,
  type NetObjectState,
  type NetPlayerState,
  type PlayerIdentity,
  type RoomPlayerInfo,
  type RoomSummary,
  type SecurityCameraSpec,
  type SpawnPointSpec,
  type VoiceDiagnosticsSnapshot,
  type VoiceStatus,
} from './netTypes';
import { VRGorillaPhysics } from './physics';
import { RemoteGorilla } from './remotePlayer';
import { SecurityOfficeScene } from './securityOffice';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type { HudSnapshot, PhysicsEvents } from './types';
import { SpatialVoiceManager } from './voice';

interface DustParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class GillaVREngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;

  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly mirrorCamera: THREE.PerspectiveCamera;
  private readonly mirrorTarget: THREE.WebGLRenderTarget;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;

  private readonly textures: ProceduralTextureSet;
  private map: PlaygroundMap;
  private activeMap: MapId = 'playground';
  private voteState: MapVoteState | null = null;
  private readonly gilla: GillaVRRig;
  private readonly sound = new SoundEngine();
  private physics: VRGorillaPhysics | null = null;

  // Multiplayer & Real-Time WebRTC Spatial Voice
  private readonly mp: MultiplayerClient;
  private readonly voice: SpatialVoiceManager;
  private readonly remoteGorillas = new Map<string, RemoteGorilla>();
  private connectionStatus: ConnectionStatus = 'disconnected';
  private connectionMessage: string | null = null;
  private currentRoom: RoomSummary | null = null;
  private publicRooms: RoomSummary[] = [];
  private roomPlayers: RoomPlayerInfo[] = [];
  private youId: string | null = null;
  private voiceStatus: VoiceStatus = 'off';
  private voiceError: string | null = null;
  private mutedPeerIds = new Set<string>();
  private blockedPeerIds = new Set<string>();
  private iceSource: IceServerSource = 'loading';
  private iceError: string | null = null;
  private iceFallbackActive = false;
  private iceLoading = false;
  private voiceDiagnostics: VoiceDiagnosticsSnapshot | null = null;
  private diagTimer = 0;
  private identity: PlayerIdentity = { username: 'Gilla', color: '#3da828' };
  private menuPaused = false;
  private toast: string | null = null;
  private toastTimer = 0;
  private stateSendTimer = 0;
  private userLeftRoom = false;
  private publicAutoJoining = false;
  private pendingObjectsSnapshot: NetObjectState[] | null = null;
  private pendingSpawnPoint: SpawnPointSpec | null = null;
  private pendingYouId: string | null = null;

  private readonly dustPool: DustParticle[] = [];
  private readonly dustGeo: THREE.IcosahedronGeometry;
  private readonly dustMat: THREE.MeshBasicMaterial;
  private readonly sparkMat: THREE.MeshBasicMaterial;

  // Input state
  private readonly keys = new Set<string>();
  private jumpQueued = false;
  private leftMouseHeld = false;
  private rightMouseHeld = false;
  private pointerLocked = false;
  private yaw = 0;
  private pitch = 0.04;
  private pendingYawDelta = 0;
  private pendingPitchDelta = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private hasMousePos = false;

  // Mirror camera scratch vectors
  private readonly _mirrorCamPos = new THREE.Vector3();
  private readonly _mirrorTargetPos = new THREE.Vector3();
  private readonly _camToMirror = new THREE.Vector3();
  private readonly _camLook = new THREE.Vector3();
  private readonly _camFwd = new THREE.Vector3();

  // Loop state
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private ready = false;
  private lastTime = 0;
  private elapsed = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private hudTimer = 0;
  private bellsRung = 0;
  private curRoll = 0;
  private curBob = 0;
  private mirrorFrameToggle = 0;
  private loadProgress = 20;
  private loadLabel = 'Preparando mundo…';
  private voteTouchCooldown = 0;
  private radioTouchCooldown = 0;
  private touchVoteHoverMapId: MapId | null = null;
  private readonly _touchTmp = new THREE.Vector3();
  private readonly _camRight = new THREE.Vector3();

  // Monster Hunt, exact 3D Monster rig, Mic Expression Analyser & FNAF Security Office
  private readonly monsterTex: MonsterTextureSet;
  private readonly monsterAvatar: MonsterAvatar;
  private readonly monsterFpArms: MonsterFirstPersonArms;
  private readonly micMonitor = new MicLevelMonitor();
  private readonly cctvCamera: THREE.PerspectiveCamera;
  private readonly cctvTarget: THREE.WebGLRenderTarget;
  private readonly securityOffice: SecurityOfficeScene;
  private readonly _frustum = new THREE.Frustum();
  private readonly _projScreenMat = new THREE.Matrix4();
  private readonly _monsterTmp = new THREE.Vector3();
  private readonly _monsterHeadTmp = new THREE.Vector3();
  private huntState: MonsterHuntState | null = null;
  private lastHuntRoundNumber = 0;
  private lastHuntPhase: string = 'idle';
  private lastMonsterCombatState: MonsterCombatState = 'IDLE';
  private roleReveal: 'monster' | 'survivor' | null = null;
  private roleRevealTimer = 0;
  private attackCooldownTimer = 0;
  private readonly attackCooldownSec = 1.2;
  private captureCinematicTimer = 0;
  private readonly captureCinematicDur = 2.6;
  private captureFadeAlpha = 0;
  private captureEvent: CaptureEvent | null = null;
  private spectatorMode = false;
  private monitorOpen = false;
  private activeCameraIndex = 0;
  private monsterVisibleOnCam = false;
  private survivorsVisibleOnCam = 0;
  private monsterMicLevel = 0;
  private monsterMicPromptVisible = false;
  private cctvFrameToggle = 0;

  constructor(
    container: HTMLElement,
    initialIdentity: PlayerIdentity,
    onHudUpdate: (snapshot: HudSnapshot) => void,
  ) {
    this.container = container;
    this.identity = initialIdentity;
    this.onHudUpdate = onHudUpdate;

    // Detect software WebGL strictly via GPU renderer string
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      Math.max(1, container.clientHeight || window.innerHeight),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcde6d4);
    this.scene.fog = new THREE.FogExp2(0xd5ebd8, 0.0068);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Wide VR-like First-Person Eye Camera (88 deg base FOV)
    const aspect =
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(88, aspect, 0.06, 360);
    this.camera.layers.set(0);

    // Real-time planar Mirror Camera (Layer 0 world + Layer 1 complete Gilla body)
    this.mirrorCamera = new THREE.PerspectiveCamera(58, 4.2 / 3.2, 0.2, 240);
    this.mirrorCamera.layers.enable(0);
    this.mirrorCamera.layers.enable(1);
    const rtSize = this.isSoftwareGl ? 256 : 512;
    this.mirrorTarget = new THREE.WebGLRenderTarget(rtSize, rtSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });

    // 3-point outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xa8d8ff, 0x5d7a42, 0.94);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xfff1d4, 2.15);
    this.sunLight.position.set(28, 42, 26);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 115;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight(0x9ac8f2, 0.55);
    rim.position.set(-22, 16, -28);
    this.scene.add(rim);

    // Textures, Map, Mirror binding, and Dual-Layer Gilla Rig
    this.textures = createProceduralTextures(this.renderer);
    this.map = buildPlaygroundMap(this.textures);
    if (this.map.mirror) {
      this.map.mirror.material.map = this.mirrorTarget.texture;
    }
    this.scene.add(this.map.group);

    this.gilla = new GillaVRRig(this.textures);
    this.gilla.setFurColor(initialIdentity.color);
    this.scene.add(this.gilla.fpGroup);
    this.scene.add(this.gilla.mirrorGroup);
    this.scene.add(this.gilla.shadowMesh);

    // Exact 3D Monster rig (hidden until Monster Hunt selects a monster)
    this.monsterTex = createMonsterTextures(this.renderer);
    this.monsterAvatar = new MonsterAvatar(
      'monster',
      this.monsterTex,
      this.textures.contactShadow,
      new THREE.Vector3(0, 0, -4),
      0,
    );
    this.monsterAvatar.root.visible = false;
    this.scene.add(this.monsterAvatar.root);

    this.monsterFpArms = new MonsterFirstPersonArms(this.monsterTex);
    this.scene.add(this.monsterFpArms.group);

    // Real-time Backrooms CCTV camera & FNAF-inspired Security Office
    this.cctvCamera = new THREE.PerspectiveCamera(68, 16 / 10, 0.15, 260);
    this.cctvCamera.layers.set(0);
    this.cctvTarget = new THREE.WebGLRenderTarget(
      this.isSoftwareGl ? 320 : 640,
      this.isSoftwareGl ? 200 : 400,
      { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true },
    );
    this.securityOffice = new SecurityOfficeScene(aspect, this.cctvTarget.texture);

    // Pooled dust & spark particles
    this.dustGeo = new THREE.IcosahedronGeometry(0.14, 0);
    this.dustMat = new THREE.MeshBasicMaterial({ color: 0xe6e0c8, transparent: true, opacity: 0.72 });
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffdc64, transparent: true, opacity: 0.92 });
    for (let i = 0; i < 42; i++) {
      const m = new THREE.Mesh(this.dustGeo, this.dustMat);
      m.visible = false;
      this.scene.add(m);
      this.dustPool.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.38 });
    }

    // Initialize Real WebRTC Spatial Voice Manager
    this.voice = new SpatialVoiceManager(
      {
        sendOffer: (targetId, sdp) => this.mp.send({ type: 'webrtc_offer', targetId, sdp }),
        sendAnswer: (targetId, sdp) => this.mp.send({ type: 'webrtc_answer', targetId, sdp }),
        sendIce: (targetId, candidate) => this.mp.send({ type: 'webrtc_ice', targetId, candidate }),
      },
      (status, err) => {
        this.voiceStatus = status;
        this.voiceError = err ?? null;
        if (err) this.showToast(err, 4.5);
        this.pushHud();
      },
      (localVoice) => {
        // Immediately sync authoritative local voice state with everyone in the room
        this.mp.sendVoiceState(localVoice);
        if (this.youId) {
          this.roomPlayers = this.roomPlayers.map((p) =>
            p.id === this.youId
              ? { ...p, speaking: localVoice.speaking, micMuted: localVoice.muted, voice: localVoice }
              : p,
          );
        }
        this.pushHud();
      },
    );

    // Initialize Real WebSocket Multiplayer Client
    this.mp = new MultiplayerClient({
      onStatusChange: (status, msg) => {
        this.connectionStatus = status;
        this.connectionMessage = msg ?? null;
        if (msg) this.showToast(msg, 4.0);
        this.pushHud();
      },
      onWelcome: (playerId, iceConfig) => {
        this.youId = playerId;
        this.voice.setLocalId(playerId);
        this.applyIceConfig(iceConfig, false);
        // Automatically join the most populated open public room (fill-first up to 8 players)
        if (!this.userLeftRoom && !this.currentRoom) {
          this.publicAutoJoining = true;
          this.mp.playOnline(this.identity);
        }
        this.pushHud();
      },
      onIceConfig: (iceConfig) => {
        this.applyIceConfig(iceConfig, true);
        this.pushHud();
      },
      onRooms: (rooms) => {
        this.publicRooms = rooms;
        this.pushHud();
      },
      onJoined: (snapshot) => {
        this.clearRemotePlayers();
        this.currentRoom = snapshot.room;
        this.roomPlayers = snapshot.players;
        this.youId = snapshot.youId;
        this.voteState = snapshot.vote ?? null;
        if (snapshot.hunt) this.applyHuntState(snapshot.hunt);
        this.publicAutoJoining = false;
        this.userLeftRoom = false;
        this.voice.setLocalId(snapshot.youId);
        // Switch map immediately if joining a room that already moved to Backrooms!
        if (snapshot.activeMap && snapshot.activeMap !== this.activeMap && this.ready) {
          this.switchMap(snapshot.activeMap, snapshot.spawnPoint, snapshot.objects, snapshot.youId);
        } else if (this.physics) {
          this.physics.setSpawnPoint(snapshot.spawnPoint, snapshot.spawnPoint.yaw, true);
          this.yaw = snapshot.spawnPoint.yaw;
          this.pitch = 0.04;
          this.physics.applyObjectsSnapshot(snapshot.objects, snapshot.youId);
        } else {
          this.pendingSpawnPoint = snapshot.spawnPoint;
          this.pendingObjectsSnapshot = snapshot.objects;
          this.pendingYouId = snapshot.youId;
          if (snapshot.activeMap && snapshot.activeMap !== this.activeMap) {
            this.activeMap = snapshot.activeMap;
          }
        }
        if (this.voteState) {
          this.map.voteScreens?.forEach((vs) =>
            vs.update(this.voteState, this.activeMap, this.youId, this.touchVoteHoverMapId),
          );
        }
        // Immediately publish our authoritative local voice state upon entering room
        this.voice.forceEmitLocalVoiceState();
        for (const st of snapshot.states) {
          if (st.id === snapshot.youId) continue;
          this.spawnRemotePlayer(st);
          // Connect politely with existing peers (higher ID initiates)
          if (snapshot.youId > st.id) {
            this.voice.connectPeer(st.id, true).catch(() => {});
          }
        }
        this.showToast(`Joined ${snapshot.room.name} (${snapshot.room.code})`, 3.2);
        this.pushHud();
      },
      onLeft: () => {
        this.clearRemotePlayers();
        this.physics?.clearLocalOwnershipOnDisconnect();
        this.currentRoom = null;
        this.roomPlayers = [];
        this.voteState = null;
        this.resetHuntClientState();
        this.publicAutoJoining = false;
        const emptyVote: MapVoteState = {
          activeMap: this.activeMap,
          counts: { playground: 0, backrooms: 0 },
          voters: {},
          playersInRoom: 1,
          minPlayersRequired: 2,
          votesNeeded: 2,
          countdownSec: null,
          targetMap: null,
        };
        this.map.voteScreens?.forEach((vs) =>
          vs.update(emptyVote, this.activeMap, this.youId, this.touchVoteHoverMapId),
        );
        if (this.activeMap !== 'playground' && this.ready) {
          this.switchMap('playground');
        }
        this.showToast('Left multiplayer room.', 2.5);
        this.pushHud();
      },
      onPlayerJoined: (player, state) => {
        if (!this.roomPlayers.some((p) => p.id === player.id)) {
          this.roomPlayers = [...this.roomPlayers, player];
        }
        if (this.currentRoom) {
          this.currentRoom = { ...this.currentRoom, playerCount: this.roomPlayers.length };
        }
        if (player.id !== this.youId) {
          this.spawnRemotePlayer(state);
          // Higher player ID deterministically initiates; polite-peer rules still guard any race
          if (this.youId && this.youId > player.id) {
            this.voice.connectPeer(player.id, true).catch(() => {});
          }
          this.showToast(`${player.username} joined the room.`, 2.8);
        }
        this.pushHud();
      },
      onPlayerLeft: (playerId, username, newHostId) => {
        this.removeRemotePlayer(playerId);
        this.roomPlayers = this.roomPlayers
          .filter((p) => p.id !== playerId)
          .map((p) => (newHostId ? { ...p, isHost: p.id === newHostId } : p));
        if (this.currentRoom) {
          this.currentRoom = {
            ...this.currentRoom,
            playerCount: this.roomPlayers.length,
            hostId: newHostId ?? this.currentRoom.hostId,
          };
        }
        this.showToast(`${username} disconnected.`, 2.8);
        this.pushHud();
      },
      onPlayerUpdated: (player) => {
        this.roomPlayers = this.roomPlayers.map((p) => (p.id === player.id ? player : p));
        const remote = this.remoteGorillas.get(player.id);
        if (remote) remote.updateIdentity(player.username, player.color);
        this.pushHud();
      },
      onPlayerVoiceUpdated: (playerId, voice) => {
        this.roomPlayers = this.roomPlayers.map((p) =>
          p.id === playerId
            ? { ...p, speaking: voice.speaking, micMuted: voice.muted, voice }
            : p,
        );
        const remote = this.remoteGorillas.get(playerId);
        if (remote) {
          remote.setVoiceState(voice.speaking, voice.transmitting, voice.micEnabled, voice.muted);
        }
        this.pushHud();
      },
      onMapVoteState: (vote) => {
        this.voteState = vote;
        this.map.voteScreens?.forEach((vs) =>
          vs.update(vote, this.activeMap, this.youId, this.touchVoteHoverMapId),
        );
        this.pushHud();
      },
      onMapChanged: ({ mapId, objects, spawnPoint, vote }) => {
        this.voteState = vote;
        if (this.currentRoom) {
          this.currentRoom = { ...this.currentRoom, activeMap: mapId };
        }
        if (this.ready) {
          this.switchMap(mapId, spawnPoint, objects, this.youId);
        } else {
          this.activeMap = mapId;
          this.pendingSpawnPoint = spawnPoint;
          this.pendingObjectsSnapshot = objects;
          this.pendingYouId = this.youId;
        }
        this.showToast(
          mapId === 'backrooms' ? 'Entrando a LOS BACKROOMS (Under the Base)…' : 'Volviendo al Spawn Hall…',
          4.2,
        );
        this.pushHud();
      },
      onMonsterHuntState: (hunt) => {
        this.applyHuntState(hunt);
      },
      onMonsterAttackAnim: (monsterId) => {
        if (monsterId !== this.youId) {
          this.monsterAvatar.triggerAttack();
          this.sound.playMonsterAttack();
        }
      },
      onPlayerCaptured: (event, hunt) => {
        this.captureEvent = event;
        this.monsterAvatar.triggerAttack();
        this.applyHuntState(hunt);
        if (event.victimId === this.youId) {
          // Trigger dramatic first-person grab cinematic -> dark transition -> FNAF Security Office!
          this.leftMouseHeld = false;
          this.rightMouseHeld = false;
          this.captureCinematicTimer = this.captureCinematicDur;
          this.captureFadeAlpha = 0;
          this.sound.playCaptureSting();
          if (document.pointerLockElement === this.renderer.domElement) {
            document.exitPointerLock?.();
          }
        } else {
          this.sound.playCaptureSting();
          this.showToast(`${event.victimName} fue atrapado por el monstruo`, 3.6);
        }
        this.pushHud();
      },
      onObjectsSnapshot: (objects) => {
        if (this.physics) {
          this.physics.applyObjectsSnapshot(objects, this.youId);
        } else {
          this.pendingObjectsSnapshot = objects;
          this.pendingYouId = this.youId;
        }
      },
      onObjectUpdated: (object) => {
        this.physics?.applyRemoteObjectUpdate(object, this.youId, false);
      },
      onObjectRejected: (_objectId, reason, object) => {
        this.physics?.applyRemoteObjectUpdate(object, this.youId, true);
        if (reason) this.showToast(reason, 2.2);
      },
      onRemoteState: (state) => {
        if (state.id === this.youId) return;
        let remote = this.remoteGorillas.get(state.id);
        if (!remote) {
          remote = this.spawnRemotePlayer(state);
        } else {
          remote.applyNetworkState(state);
        }
      },
      onBell: (bellId) => {
        const bell = this.map.bells.find((b) => b.id === bellId);
        if (bell && bell.cooldown <= 0) {
          bell.cooldown = 0.7;
          bell.ringTimer = 1.9;
          bell.activated = true;
          this.bellsRung = this.map.bells.filter((b) => b.activated).length;
          this.sound.playBell(0);
          this.spawnBurst(bell.position.x, bell.position.y, bell.position.z, 12, true, 4.0);
        }
      },
      onSignalOffer: (fromId, sdp) => {
        this.voice.handleOffer(fromId, sdp).catch(() => {});
      },
      onSignalAnswer: (fromId, sdp) => {
        this.voice.handleAnswer(fromId, sdp).catch(() => {});
      },
      onSignalIce: (fromId, candidate) => {
        this.voice.handleIce(fromId, candidate).catch(() => {});
      },
      onError: (message) => {
        this.showToast(message, 4.0);
        // If a previous room became full or vanished during reconnect, find another open public room
        if (!this.userLeftRoom && !this.currentRoom && /full|not found/i.test(message)) {
          this.publicAutoJoining = true;
          this.mp.playOnline(this.identity);
        }
      },
    });

    this.bindEvents();
    this.initRapier();
    // Connect quietly to multiplayer lobby server right away so public room list stays live!
    this.mp.connect(this.identity);
  }

  private buildPhysicsForCurrentMap(): VRGorillaPhysics {
    const physics = new VRGorillaPhysics(this.map.colliders, this.map.dynamicProps, {
      hasBaseGroundPlane: this.activeMap !== 'backrooms',
      fallRespawnY: this.map.fallRespawnY,
      maxRadius: this.activeMap === 'backrooms' ? 190 : 130,
    });
    physics.setObjectSync({
      isConnected: () => Boolean(this.currentRoom) && this.connectionStatus === 'connected',
      getYouId: () => this.youId,
      getRemoteHandWorldPos: (playerId, hand, out) => {
        const remote = this.remoteGorillas.get(playerId);
        if (!remote) return false;
        remote.getHandWorldPos(hand, out);
        return true;
      },
      onObjectGrab: (objectId, hand) => {
        this.mp.sendObjectGrab(objectId, hand);
      },
      onObjectUpdate: (objectId, seq, pos, rot, linvel, angvel, sleeping) => {
        this.mp.sendObjectUpdate(objectId, seq, pos, rot, linvel, angvel, sleeping);
      },
      onObjectRelease: (objectId, seq, pos, rot, linvel, angvel) => {
        this.mp.sendObjectRelease(objectId, seq, pos, rot, linvel, angvel);
      },
      onObjectImpulse: (objectId, pos, rot, linvel, angvel) => {
        this.mp.sendObjectImpulse(objectId, pos, rot, linvel, angvel);
      },
    });
    return physics;
  }

  private applyMapEnvironment() {
    this.scene.background = new THREE.Color(this.map.bgColor);
    this.scene.fog = new THREE.FogExp2(this.map.fogColor, this.map.fogDensity);
    this.hemiLight.color.setHex(this.map.hemiSky);
    this.hemiLight.groundColor.setHex(this.map.hemiGround);
    this.hemiLight.intensity = this.map.hemiIntensity;
    this.sunLight.intensity = this.map.sunIntensity;
    this.sunLight.castShadow = !this.isSoftwareGl && this.activeMap !== 'backrooms';
    if (this.map.mirror) {
      this.map.mirror.material.map = this.mirrorTarget.texture;
    }
  }

  private switchMap(
    mapId: MapId,
    spawnPoint?: SpawnPointSpec,
    objects?: NetObjectState[],
    youId?: string | null,
  ) {
    this.scene.remove(this.map.group);
    this.map.dispose();
    this.physics?.dispose();

    this.activeMap = mapId;
    this.bellsRung = 0;
    this.map =
      mapId === 'backrooms'
        ? buildBackroomsMap(this.textures)
        : buildPlaygroundMap(this.textures);
    this.scene.add(this.map.group);
    this.applyMapEnvironment();

    if (this.voteState) {
      this.map.voteScreens?.forEach((vs) =>
        vs.update(this.voteState, this.activeMap, this.youId, this.touchVoteHoverMapId),
      );
    }

    this.physics = this.buildPhysicsForCurrentMap();
    if (spawnPoint) {
      this.physics.setSpawnPoint(spawnPoint, spawnPoint.yaw, true);
      this.yaw = spawnPoint.yaw;
      this.pitch = 0.04;
    } else if (mapId === 'backrooms') {
      const sp = { x: 0, y: 0.05, z: -1.5, yaw: 0 };
      this.physics.setSpawnPoint(sp, sp.yaw, true);
      this.yaw = sp.yaw;
      this.pitch = 0.04;
    }
    if (objects) {
      this.physics.applyObjectsSnapshot(objects, youId ?? this.youId);
    }
    this.pushHud();
  }

  private async initRapier() {
    try {
      this.loadProgress = 38;
      this.loadLabel = 'Inicializando físicas 3D…';
      this.pushHud();
      await RAPIER.init();
      if (this.disposed) return;
      this.loadProgress = 64;
      this.loadLabel = 'Construyendo escenario…';
      this.pushHud();
      if (this.activeMap === 'backrooms') {
        this.scene.remove(this.map.group);
        this.map.dispose();
        this.map = buildBackroomsMap(this.textures);
        this.scene.add(this.map.group);
        this.applyMapEnvironment();
      }
      this.physics = this.buildPhysicsForCurrentMap();
      if (this.pendingSpawnPoint) {
        this.physics.setSpawnPoint(this.pendingSpawnPoint, this.pendingSpawnPoint.yaw, true);
        this.yaw = this.pendingSpawnPoint.yaw;
        this.pitch = 0.04;
        this.pendingSpawnPoint = null;
      }
      if (this.pendingObjectsSnapshot) {
        this.physics.applyObjectsSnapshot(this.pendingObjectsSnapshot, this.pendingYouId);
        this.pendingObjectsSnapshot = null;
        this.pendingYouId = null;
      }
      this.loadProgress = 88;
      this.loadLabel = 'Compilando gráficos…';
      this.pushHud();
      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }
      this.ready = true;
      this.loadProgress = 100;
      this.loadLabel = '¡Listo!';
      this.lastTime = performance.now();
      this.pushHud();
      this.tick();
    } catch (err) {
      console.error('Failed to initialize Rapier3D:', err);
      this.showToast('Physics engine failed to start.', 5);
    }
  }

  private showToast(message: string, duration = 3.0) {
    this.toast = message;
    this.toastTimer = duration;
    this.pushHud();
  }

  private spawnRemotePlayer(state: NetPlayerState): RemoteGorilla {
    const existing = this.remoteGorillas.get(state.id);
    if (existing) return existing;
    const remote = new RemoteGorilla(state, this.textures);
    this.remoteGorillas.set(state.id, remote);
    this.scene.add(remote.root);
    return remote;
  }

  private removeRemotePlayer(playerId: string) {
    this.voice.disconnectPeer(playerId);
    const remote = this.remoteGorillas.get(playerId);
    if (!remote) return;
    this.scene.remove(remote.root);
    remote.dispose();
    this.remoteGorillas.delete(playerId);
  }

  private clearRemotePlayers() {
    this.voice.disconnectAll();
    for (const r of this.remoteGorillas.values()) {
      this.scene.remove(r.root);
      r.dispose();
    }
    this.remoteGorillas.clear();
  }

  // --- PUBLIC ACTIONS CALLED BY UI ---
  public setMenuPaused(paused: boolean) {
    this.menuPaused = paused;
    if (paused) {
      this.leftMouseHeld = false;
      this.rightMouseHeld = false;
      this.voice.setPushToTalkHeld(false);
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
  }

  public setIdentity(identity: PlayerIdentity) {
    this.identity = identity;
    this.gilla.setFurColor(identity.color);
    this.mp.updateIdentity(identity);
    this.pushHud();
  }

  public playOnline() {
    this.sound.unlock();
    this.userLeftRoom = false;
    this.publicAutoJoining = true;
    this.mp.playOnline(this.identity);
    this.pushHud();
  }

  public createRoom(roomName: string, isPrivate: boolean) {
    this.sound.unlock();
    this.userLeftRoom = false;
    this.mp.createRoom(roomName, isPrivate, this.identity);
  }

  public joinRoomById(roomId: string) {
    this.sound.unlock();
    this.userLeftRoom = false;
    this.mp.joinRoomById(roomId, this.identity);
  }

  public joinRoomByCode(code: string) {
    this.sound.unlock();
    this.userLeftRoom = false;
    this.mp.joinRoomByCode(code, this.identity);
  }

  public leaveRoom() {
    this.userLeftRoom = true;
    this.publicAutoJoining = false;
    this.physics?.clearLocalOwnershipOnDisconnect();
    this.mp.leaveRoom();
    this.pushHud();
  }

  public castMapVote(mapId: MapId | null) {
    this.sound.unlock();
    if (!this.currentRoom) {
      this.showToast('Únete a una sala multijugador primero para votar.', 3.2);
      return;
    }
    this.mp.castMapVote(mapId);
  }

  public startMonsterHunt() {
    this.sound.unlock();
    if (!this.currentRoom) {
      this.showToast('Únete a una sala multijugador primero para iniciar Monster Hunt.', 3.4);
      return;
    }
    this.mp.startMonsterHunt();
  }

  public async requestMonsterMic() {
    this.sound.unlock();
    const ok = await this.micMonitor.requestPermission();
    this.monsterMicPromptVisible = !ok;
    if (ok) {
      this.showToast('Micrófono activo para expresiones del monstruo.', 2.6);
    } else {
      this.showToast('Sin permiso de micrófono: el monstruo seguirá funcionando normalmente.', 3.4);
    }
    this.pushHud();
  }

  public toggleMonitor(open?: boolean) {
    if (!this.spectatorMode) return;
    this.sound.unlock();
    const next = open !== undefined ? open : !this.monitorOpen;
    if (next !== this.monitorOpen) {
      this.monitorOpen = next;
      this.sound.playCameraSwitch();
      this.pushHud();
    }
  }

  public selectCamera(index: number) {
    const cams = this.getActiveCameras();
    if (cams.length === 0) return;
    const clamped = ((index % cams.length) + cams.length) % cams.length;
    if (clamped !== this.activeCameraIndex) {
      this.activeCameraIndex = clamped;
      this.sound.playCameraSwitch();
      this.pushHud();
    }
  }

  public nextCamera() {
    this.selectCamera(this.activeCameraIndex + 1);
  }

  public prevCamera() {
    this.selectCamera(this.activeCameraIndex - 1);
  }

  private getActiveCameras(): SecurityCameraSpec[] {
    return this.activeMap === 'backrooms' ? BACKROOMS_SECURITY_CAMERAS : PLAYGROUND_SECURITY_CAMERAS;
  }

  private getLocalHuntRole(): HuntRole {
    if (!this.huntState || !this.youId) return 'none';
    if (this.huntState.phase !== 'playing') return 'none';
    if (this.huntState.monsterId === this.youId) return 'monster';
    if (this.huntState.eliminatedIds.includes(this.youId)) return 'spectator';
    if (this.huntState.survivorIds.includes(this.youId)) return 'survivor';
    return 'none';
  }

  private resetHuntClientState() {
    this.huntState = null;
    this.lastHuntRoundNumber = 0;
    this.lastHuntPhase = 'idle';
    this.lastMonsterCombatState = 'IDLE';
    this.roleReveal = null;
    this.roleRevealTimer = 0;
    this.attackCooldownTimer = 0;
    this.captureCinematicTimer = 0;
    this.captureFadeAlpha = 0;
    this.captureEvent = null;
    this.spectatorMode = false;
    this.monitorOpen = false;
    this.monsterMicLevel = 0;
    this.monsterMicPromptVisible = false;
    this.monsterAvatar.root.visible = false;
    this.monsterFpArms.group.visible = false;
    this.gilla.fpGroup.visible = true;
    this.micMonitor.stop();
  }

  private applyHuntState(hunt: MonsterHuntState) {
    const prevPhase = this.lastHuntPhase;
    const prevRound = this.lastHuntRoundNumber;
    const prevCombat = this.lastMonsterCombatState;
    this.huntState = hunt;
    this.lastHuntPhase = hunt.phase;
    this.lastHuntRoundNumber = hunt.roundNumber;
    this.lastMonsterCombatState = hunt.monsterState ?? 'IDLE';

    // Play distinct grab sound when monster catches a survivor
    if (
      hunt.phase === 'playing' &&
      prevPhase === 'playing' &&
      prevCombat !== 'GRABBING' &&
      hunt.monsterState === 'GRABBING'
    ) {
      this.sound.playMonsterGrab();
      if (hunt.grabbedVictimId === this.youId) {
        this.leftMouseHeld = false;
        this.rightMouseHeld = false;
        this.showToast('¡El monstruo te ha agarrado!', 2.2);
      }
    }

    // New round just started -> show horror role reveal card & sound!
    if (
      hunt.phase === 'playing' &&
      (prevPhase !== 'playing' || prevRound !== hunt.roundNumber) &&
      this.youId
    ) {
      this.spectatorMode = false;
      this.monitorOpen = false;
      this.captureCinematicTimer = 0;
      this.captureFadeAlpha = 0;
      this.captureEvent = null;
      this.attackCooldownTimer = 0;

      if (hunt.monsterId === this.youId) {
        this.roleReveal = 'monster';
        this.roleRevealTimer = 4.2;
        this.sound.playMonsterReveal();
        // Gently attempt mic volume permission for facial expressions (falls back seamlessly if denied)
        if (!this.voice.isMicEnabled() && this.micMonitor.getStatus() === 'idle') {
          void this.micMonitor.requestPermission().then((ok) => {
            this.monsterMicPromptVisible = !ok;
            this.pushHud();
          });
        } else {
          this.monsterMicPromptVisible = false;
        }
      } else if (hunt.eliminatedIds.includes(this.youId)) {
        // Late joiner enters directly as eliminated spectator in Security Office
        this.spectatorMode = true;
        this.roleReveal = null;
        this.roleRevealTimer = 0;
      } else {
        this.roleReveal = 'survivor';
        this.roleRevealTimer = 4.2;
        this.monsterMicPromptVisible = false;
        this.micMonitor.stop();
        this.sound.playSurvivorReveal();
      }
    }

    // Round ended or reset -> exit spectator mode cleanly & stop expression mic monitor
    if (hunt.phase === 'idle' || hunt.phase === 'countdown') {
      this.spectatorMode = false;
      this.monitorOpen = false;
      this.captureCinematicTimer = 0;
      this.captureFadeAlpha = 0;
      this.captureEvent = null;
      this.roleReveal = null;
      this.roleRevealTimer = 0;
      this.monsterMicPromptVisible = false;
      this.micMonitor.stop();
    } else if (hunt.phase === 'ended') {
      this.monitorOpen = false;
      this.monsterMicPromptVisible = false;
      this.micMonitor.stop();
    }

    this.pushHud();
  }

  private getMonsterCombatState(): MonsterCombatState {
    if (!this.huntState || this.huntState.phase !== 'playing') return 'IDLE';
    return this.huntState.monsterState ?? 'IDLE';
  }

  private getMonsterHoldProgress(): number {
    const h = this.huntState;
    if (!h || h.phase !== 'playing') return 0;
    const st = h.monsterState;
    if (st === 'READY_TO_ATTACK' || st === 'ATTACKING') return 1;
    if (st !== 'HOLDING' || h.stateStartedAt === null || h.stateEndsAt === null) return 0;
    const span = Math.max(1, h.stateEndsAt - h.stateStartedAt);
    return Math.max(0, Math.min(1, (Date.now() - h.stateStartedAt) / span));
  }

  private getMonsterCooldownRatio(): number {
    const h = this.huntState;
    if (!h || h.phase !== 'playing' || h.monsterState !== 'COOLDOWN') return 0;
    if (h.stateStartedAt === null || h.stateEndsAt === null) return 0;
    const span = Math.max(1, h.stateEndsAt - h.stateStartedAt);
    return Math.max(0, Math.min(1, (h.stateEndsAt - Date.now()) / span));
  }

  private isLocalHeldByMonster(): boolean {
    if (!this.huntState || !this.youId || this.huntState.phase !== 'playing') return false;
    const st = this.huntState.monsterState;
    if (st !== 'GRABBING' && st !== 'HOLDING' && st !== 'READY_TO_ATTACK' && st !== 'ATTACKING') {
      return false;
    }
    return this.huntState.grabbedVictimId === this.youId;
  }

  private handleMonsterPrimaryClick() {
    if (this.getLocalHuntRole() !== 'monster') return;
    const st = this.getMonsterCombatState();
    if (st === 'IDLE') {
      // STEP 1 (FIRST CLICK): ALWAYS attempt grab ONLY — never attack directly!
      // If nobody is in range or behind a wall, server does nothing.
      this.mp.sendMonsterGrab();
      return;
    }
    if (st === 'READY_TO_ATTACK') {
      // STEP 3 (SECOND CLICK): Execute final attack ONLY after completing the hold timer!
      this.monsterFpArms.triggerAttack();
      this.monsterAvatar.triggerAttack();
      this.sound.playMonsterAttack();
      this.mp.sendMonsterAttack();
      return;
    }
    // In GRABBING, HOLDING, ATTACKING, or COOLDOWN: ignore early clicks strictly
  }

  public refreshRooms() {
    if (this.connectionStatus === 'offline' || this.connectionStatus === 'disconnected') {
      this.mp.retryConnect();
    } else {
      this.mp.listRooms();
    }
  }

  private applyIceConfig(cfg: IceConfigPayload, notifyOnFallback: boolean) {
    this.iceSource = cfg.source;
    this.iceError = cfg.error;
    this.iceFallbackActive = cfg.fallback;
    this.iceLoading = cfg.source === 'loading';
    if (cfg.iceServers && cfg.iceServers.length > 0) {
      this.voice.setIceServers(cfg.iceServers);
    }
    if (notifyOnFallback && cfg.error) {
      this.showToast(cfg.error, 4.8);
    }
  }

  public async refreshIceServers(forceRefresh = true) {
    this.iceLoading = true;
    this.pushHud();
    try {
      const res = await fetch('/api/ice-servers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceRefresh }),
      });
      const data = (await res.json()) as Partial<IceConfigPayload> & { ok?: boolean };
      const next: IceConfigPayload = {
        iceServers: Array.isArray(data.iceServers) ? data.iceServers : [],
        source: data.source ?? 'stun-fallback',
        fallback: Boolean(data.fallback ?? !res.ok),
        error: typeof data.error === 'string' ? data.error : !res.ok ? `ICE server request failed (HTTP ${res.status}).` : null,
        expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : null,
      };
      this.applyIceConfig(next, false);
      if (res.ok && next.source === 'turnix') {
        this.showToast('Turnix STUN/TURN credentials updated.', 3.0);
      } else if (next.error) {
        this.showToast(next.error, 4.8);
      }
    } catch {
      this.iceSource = 'stun-fallback';
      this.iceFallbackActive = true;
      this.iceError = 'Could not reach backend /api/ice-servers endpoint. Using STUN fallback for development.';
      this.voice.useStunFallback();
      this.showToast(this.iceError, 4.8);
    } finally {
      this.iceLoading = false;
      this.pushHud();
    }
  }

  public enableStunFallback() {
    this.voice.useStunFallback();
    this.iceFallbackActive = true;
    this.showToast('Using public STUN fallback for WebRTC development.', 3.2);
    this.pushHud();
  }

  public async toggleMicrophone() {
    this.sound.unlock();
    this.voice.unlockAudio();
    if (this.voice.isMicEnabled()) {
      this.voice.disableMic();
    } else {
      await this.voice.enableMic();
    }
    this.pushHud();
  }

  public unlockVoiceAudio() {
    this.sound.unlock();
    this.voice.unlockAudio();
    this.showToast('Voice audio playback enabled.', 2.0);
    this.pushHud();
  }

  public toggleVoiceGlobalMute() {
    const next = !this.voice.isGlobalMuted();
    this.voice.setGlobalMuted(next);
    this.sound.setMuted(next);
    this.showToast(next ? 'Voice & audio muted.' : 'Voice & audio unmuted.', 2.0);
    this.pushHud();
  }

  public togglePushToTalkMode() {
    const next = !this.voice.isPushToTalkEnabled();
    this.voice.setPushToTalkEnabled(next);
    this.showToast(next ? 'Push-to-Talk enabled (hold V).' : 'Open mic enabled.', 2.2);
    this.pushHud();
  }

  public toggleMutePeer(peerId: string) {
    const next = new Set(this.mutedPeerIds);
    if (next.has(peerId)) next.delete(peerId);
    else next.add(peerId);
    this.mutedPeerIds = next;
    this.voice.setMutedPeers(next);
    this.pushHud();
  }

  public toggleBlockPeer(peerId: string) {
    const next = new Set(this.blockedPeerIds);
    if (next.has(peerId)) next.delete(peerId);
    else next.add(peerId);
    this.blockedPeerIds = next;
    this.voice.setBlockedPeers(next);
    const remote = this.remoteGorillas.get(peerId);
    if (remote) remote.root.visible = !next.has(peerId);
    this.pushHud();
  }

  public async reportPeer(targetId: string, reason: string) {
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reporterId: this.youId ?? 'local',
          targetId,
          roomId: this.currentRoom?.id ?? '',
          reason,
        }),
      });
      if (res.ok) {
        this.showToast('Report submitted. Thank you for keeping the lobby safe.', 3.2);
      } else {
        this.showToast('Could not submit report right now.', 3.0);
      }
    } catch {
      this.showToast('Server unavailable — report could not be sent.', 3.0);
    }
  }

  public resetPosition() {
    this.sound.unlock();
    if (!this.physics) return;
    this.physics.reset();
    this.yaw = this.physics.spawnYaw;
    this.pitch = 0.04;
    this.spawnBurst(this.physics.bodyPos.x, this.physics.bodyPos.y + 0.8, this.physics.bodyPos.z, 10, true);
    this.pushHud();
  }

  public requestPointerLock() {
    if (this.menuPaused) return;
    this.sound.unlock();
    if (!this.pointerLocked && this.renderer.domElement.requestPointerLock) {
      try {
        const p = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        // Fallback mouse look still works
      }
    }
  }

  private spawnBurst(x: number, y: number, z: number, count: number, golden = false, spread = 2.8) {
    let spawned = 0;
    for (let i = 0; i < this.dustPool.length && spawned < count; i++) {
      const p = this.dustPool[i];
      if (p.life > 0) continue;
      p.mesh.visible = true;
      p.mesh.material = golden ? this.sparkMat : this.dustMat;
      p.mesh.position.set(x + (Math.random() - 0.5) * 0.25, y, z + (Math.random() - 0.5) * 0.25);
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.0 + Math.random() * spread;
      p.vel.set(Math.cos(ang) * spd, 1.0 + Math.random() * (golden ? 4.0 : 2.0), Math.sin(ang) * spd);
      p.maxLife = golden ? 0.55 : 0.34;
      p.life = p.maxLife;
      p.mesh.scale.setScalar(0.55 + Math.random() * 0.65);
      spawned++;
    }
  }

  private readonly physicsEvents: PhysicsEvents = {
    onHandSlap: (side, surface, intensity, pos) => {
      this.sound.playHandSlap(surface, intensity, side === 'left' ? -0.68 : 0.68);
      this.spawnBurst(pos.x, pos.y, pos.z, 5, false, 2.2);
    },
    onWallBounce: (side, pos) => {
      this.sound.playWallBounce(side === 'left' ? -0.75 : 0.75);
      this.spawnBurst(pos.x, pos.y, pos.z, 9, false, 3.0);
    },
    onJump: (withHandBoost) => {
      this.sound.playJump(withHandBoost);
    },
    onLand: (surface, impact) => {
      this.sound.playLand(surface, impact);
      if (this.physics) {
        this.spawnBurst(
          this.physics.bodyPos.x,
          this.physics.bodyPos.y + 0.08,
          this.physics.bodyPos.z,
          Math.min(10, Math.floor(impact * 0.7) + 3),
          false,
          2.6,
        );
      }
    },
    onBouncePad: (_id, pos) => {
      this.sound.playBounce();
      this.spawnBurst(pos.x, pos.y + 0.25, pos.z, 12, true, 3.8);
    },
    onBellHit: (bell) => {
      this.bellsRung = this.map.bells.filter((b) => b.activated).length;
      this.sound.playBell(0);
      this.spawnBurst(bell.position.x, bell.position.y, bell.position.z, 16, true, 4.6);
      if (this.currentRoom) {
        this.mp.send({ type: 'bell', bellId: bell.id });
      }
    },
  };

  private renderMirrorReflection() {
    if (!this.physics || !this.map.mirror) return;
    const dist = this.camera.position.distanceTo(this.map.mirror.center);
    if (dist > 34) return;
    this.mirrorFrameToggle++;
    if (this.isSoftwareGl && this.mirrorFrameToggle % 3 !== 0) return;

    const m = this.map.mirror;
    this._camToMirror.copy(this.camera.position).sub(m.center);
    const signedDist = this._camToMirror.dot(m.normal);
    if (signedDist <= 0.1) return;

    this._mirrorCamPos.copy(this.camera.position).addScaledVector(m.normal, -2 * signedDist);
    this.mirrorCamera.position.copy(this._mirrorCamPos);
    this._mirrorTargetPos.copy(this.camera.position);
    this._mirrorTargetPos.y -= 0.28;
    this.mirrorCamera.lookAt(this._mirrorTargetPos);

    m.frameGroup.visible = false;
    this.gilla.fpGroup.visible = false;
    this.gilla.mirrorGroup.visible = true;

    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.mirrorTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, this.mirrorCamera);
    this.renderer.setRenderTarget(prevTarget);

    m.frameGroup.visible = true;
    this.gilla.fpGroup.visible = true;
    this.gilla.mirrorGroup.visible = false;
  }

  private updateCamera(dt: number) {
    if (!this.physics) return;
    const hSpeed = Math.hypot(this.physics.velocity.x, this.physics.velocity.z);
    const targetFov = THREE.MathUtils.clamp(88 + Math.max(0, hSpeed - 6) * 0.9, 88, 100);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
    this.camera.updateProjectionMatrix();

    const strafeRoll =
      (!this.menuPaused && this.keys.has('KeyA') ? 0.025 : 0) +
      (!this.menuPaused && this.keys.has('KeyD') ? -0.025 : 0) +
      (this.physics.leftHand.pinned ? 0.022 : 0) +
      (this.physics.rightHand.pinned ? -0.022 : 0);
    this.curRoll = THREE.MathUtils.damp(this.curRoll, strafeRoll, 9, dt);

    const bobTarget =
      this.physics.grounded && hSpeed > 1.2
        ? Math.sin(this.physics.activeBodySwing * 2) * Math.min(0.06, hSpeed * 0.0055)
        : Math.sin(this.elapsed * 2.1) * 0.014;
    this.curBob = THREE.MathUtils.damp(this.curBob, bobTarget, 12, dt);

    const eyeY = this.physics.bodyPos.y + this.physics.eyeHeight - this.physics.headDip + this.curBob;
    this.camera.position.set(this.physics.bodyPos.x, eyeY, this.physics.bodyPos.z);

    const cosP = Math.cos(this.pitch);
    this._camFwd.set(-Math.sin(this.yaw) * cosP, -Math.sin(this.pitch), -Math.cos(this.yaw) * cosP);
    this._camLook.copy(this.camera.position).add(this._camFwd);
    this.camera.lookAt(this._camLook);
    this.camera.rotateZ(this.curRoll);
  }

  private updateParticles(dt: number) {
    for (let i = 0; i < this.dustPool.length; i++) {
      const p = this.dustPool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 7.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar((p.life / p.maxLife) * 1.1);
    }
  }

  private pushHud() {
    this.onHudUpdate({
      speed: this.physics ? Math.hypot(this.physics.velocity.x, this.physics.velocity.z) : 0,
      fps: this.currentFps,
      state: this.physics?.state ?? 'idle',
      leftActive: this.physics?.leftHand.active ?? false,
      leftTouching: this.physics?.leftHand.touching ?? false,
      rightActive: this.physics?.rightHand.active ?? false,
      rightTouching: this.physics?.rightHand.touching ?? false,
      crouched: !this.menuPaused && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')),
      pointerLocked: this.pointerLocked,
      grounded: this.physics?.grounded ?? true,
      bellsRung: this.bellsRung,
      totalBells: this.map.bells.length,
      muted: this.sound.isMuted(),
      elevation: Math.max(0, this.physics?.bodyPos.y ?? 0),
      ready: this.ready,
      connectionStatus: this.connectionStatus,
      connectionMessage: this.connectionMessage,
      room: this.currentRoom,
      publicRooms: this.publicRooms,
      players: this.roomPlayers,
      youId: this.youId,
      voiceStatus: this.voiceStatus,
      voiceError: this.voiceError,
      micEnabled: this.voice.isMicEnabled(),
      voiceGlobalMuted: this.voice.isGlobalMuted(),
      pttEnabled: this.voice.isPushToTalkEnabled(),
      pttHeld: this.keys.has('KeyV'),
      micTransmitting: this.voice.isLocalTransmitting(),
      autoplayBlocked: this.voice.isAutoplayBlocked(),
      speaking: this.voice.isLocalSpeaking(),
      mutedPeerIds: Array.from(this.mutedPeerIds),
      blockedPeerIds: Array.from(this.blockedPeerIds),
      iceSource: this.iceSource,
      iceError: this.iceError,
      iceFallbackActive: this.iceFallbackActive,
      iceLoading: this.iceLoading,
      voiceDiagnostics: this.voiceDiagnostics,
      toast: this.toast,
      heldObjectId: this.physics?.getHeldObjectId() ?? null,
      nearbyObjectId: this.physics?.getNearbyObjectId() ?? null,
      publicAutoJoining: this.publicAutoJoining,
      userLeftRoom: this.userLeftRoom,
      activeMap: this.activeMap,
      voteState: this.voteState,
      radioEnabled: this.sound.isRadioEnabled(),
      loadProgress: this.loadProgress,
      loadLabel: this.loadLabel,
      touchVoteHoverMapId: this.touchVoteHoverMapId,
      huntState: this.huntState,
      huntRole: this.getLocalHuntRole(),
      huntRemainingSec:
        this.huntState?.phase === 'playing' && this.huntState.roundEndsAt !== null
          ? Math.max(0, Math.ceil((this.huntState.roundEndsAt - Date.now()) / 1000))
          : (this.huntState?.remainingSec ?? 0),
      huntCountdownSec:
        this.huntState?.phase === 'countdown' && this.huntState.countdownEndsAt !== null
          ? Math.max(0, Math.ceil((this.huntState.countdownEndsAt - Date.now()) / 1000))
          : null,
      attackCooldownRatio: this.getMonsterCooldownRatio(),
      roleReveal: this.roleReveal,
      captureCinematicActive: this.captureCinematicTimer > 0,
      captureFadeAlpha: this.captureFadeAlpha,
      spectatorMode: this.spectatorMode,
      monitorOpen: this.monitorOpen,
      activeCameraIndex: this.activeCameraIndex,
      cameraCount: this.getActiveCameras().length,
      activeCameraLabel: this.getActiveCameras()[this.activeCameraIndex]?.label ?? 'CAM 01',
      activeCameraZone: this.getActiveCameras()[this.activeCameraIndex]?.zone ?? 'Backrooms',
      monsterVisibleOnCam: this.monsterVisibleOnCam,
      survivorsVisibleOnCam: this.survivorsVisibleOnCam,
      monsterMicLevel: this.monsterMicLevel,
      monsterMicPromptVisible: this.monsterMicPromptVisible,
      captureEvent: this.captureEvent,
      monsterCombatState: this.getMonsterCombatState(),
      monsterHoldProgress: this.getMonsterHoldProgress(),
      monsterCooldownRatio: this.getMonsterCooldownRatio(),
      grabbedVictimName: this.huntState?.grabbedVictimName ?? null,
      isHeldByMonster: this.isLocalHeldByMonster(),
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private readonly tick = () => {
    if (this.disposed || this.contextLost || !this.physics) return;
    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += rawDt;

    if (this.toastTimer > 0) {
      this.toastTimer -= rawDt;
      if (this.toastTimer <= 0) {
        this.toast = null;
      }
    }

    if (this.roleRevealTimer > 0) {
      this.roleRevealTimer -= rawDt;
      if (this.roleRevealTimer <= 0) {
        this.roleReveal = null;
      }
    }

    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - rawDt);
    }

    // Read local microphone volume solely to drive Monster facial expressions (never recorded!)
    const role = this.getLocalHuntRole();
    if (role === 'monster') {
      const fromVoice = this.voice.isMicEnabled() ? this.voice.getLocalMicLevel() : 0;
      const fromMonitor = this.micMonitor.getStatus() === 'granted' ? this.micMonitor.getLevel() : 0;
      this.monsterMicLevel = Math.max(fromVoice, fromMonitor);
    } else {
      this.monsterMicLevel = 0;
    }

    // Capture cinematic countdown -> auto-enter FNAF Security Office Spectator Mode!
    const inCinematic = this.captureCinematicTimer > 0;
    if (inCinematic) {
      this.captureCinematicTimer = Math.max(0, this.captureCinematicTimer - rawDt);
      const progress = 1 - this.captureCinematicTimer / this.captureCinematicDur;
      this.captureFadeAlpha = progress > 0.65 ? Math.min(1, (progress - 0.65) / 0.35) : 0;
      if (this.captureCinematicTimer <= 0) {
        this.spectatorMode = true;
        this.monitorOpen = false;
        this.captureFadeAlpha = 0;
        this.pushHud();
      }
    }

    const isHeld = this.isLocalHeldByMonster();
    const combatState = this.getMonsterCombatState();
    const holdProgress = this.getMonsterHoldProgress();
    const frozen = this.menuPaused || this.spectatorMode || inCinematic || isHeld;

    if (!frozen) {
      if (this.keys.has('ArrowLeft')) this.yaw += 2.2 * rawDt;
      if (this.keys.has('ArrowRight')) this.yaw -= 2.2 * rawDt;
      if (this.keys.has('ArrowUp')) this.pitch = Math.max(-1.18, this.pitch - 1.6 * rawDt);
      if (this.keys.has('ArrowDown')) this.pitch = Math.min(1.22, this.pitch + 1.6 * rawDt);
    }

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.4) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.map.update(rawDt, this.elapsed);

    if (isHeld && !this.spectatorMode && !inCinematic) {
      // Pin held survivor in front of the monster — cannot walk away normally!
      const anchor = this.huntState?.grabAnchor;
      const mId = this.huntState?.monsterId;
      const mRemote = mId ? this.remoteGorillas.get(mId) : undefined;
      if (mRemote) {
        const mt = mRemote.getTransform();
        const fwdX = -Math.sin(mt.yaw);
        const fwdZ = -Math.cos(mt.yaw);
        const ax = anchor ? anchor.x : mt.x + fwdX * 1.48;
        const ay = anchor ? anchor.y : mt.y;
        const az = anchor ? anchor.z : mt.z + fwdZ * 1.48;
        const faceMonsterYaw = Math.atan2(ax - mt.x, az - mt.z);
        this.physics.pinToWorldPosition(ax, ay, az, faceMonsterYaw);
        this.yaw = faceMonsterYaw;
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0.08, Math.min(1, rawDt * 8));
      } else if (anchor) {
        this.physics.pinToWorldPosition(anchor.x, anchor.y, anchor.z, this.yaw);
      }
    } else if (!this.spectatorMode && !inCinematic) {
      this.physics.step(
        rawDt,
        {
          forward: !frozen && this.keys.has('KeyW'),
          backward: !frozen && this.keys.has('KeyS'),
          left: !frozen && this.keys.has('KeyA'),
          right: !frozen && this.keys.has('KeyD'),
          jumpHeld: !frozen && this.keys.has('Space'),
          jumpPressed: !frozen && this.jumpQueued,
          crouch: !frozen && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')),
          leftHandHeld: !frozen && role !== 'monster' && this.leftMouseHeld,
          rightHandHeld: !frozen && role !== 'monster' && this.rightMouseHeld,
          yaw: this.yaw,
          pitch: this.pitch,
          yawDelta: frozen ? 0 : this.pendingYawDelta,
          pitchDelta: frozen ? 0 : this.pendingPitchDelta,
        },
        this.map.bouncePads,
        this.map.bells,
        this.physicsEvents,
      );
    }
    this.jumpQueued = false;
    this.pendingYawDelta = 0;
    this.pendingPitchDelta = 0;

    // Swap first-person hands cleanly between normal Gorilla arms and exact Monster clawed arms
    const showMonsterFp = role === 'monster' && !this.spectatorMode && !inCinematic;
    this.gilla.fpGroup.visible = !showMonsterFp && !this.spectatorMode;
    this.gilla.shadowMesh.visible = !showMonsterFp && !this.spectatorMode;
    this.gilla.update(rawDt, this.physics, this.yaw, this.pitch);
    const localSpeed = Math.hypot(this.physics.velocity.x, this.physics.velocity.z);
    this.monsterFpArms.update(rawDt, this.camera, localSpeed, showMonsterFp, combatState, holdProgress);

    // Hand-touch map voting screen & Spawn radio interactions
    if (this.voteTouchCooldown > 0) this.voteTouchCooldown = Math.max(0, this.voteTouchCooldown - rawDt);
    if (this.radioTouchCooldown > 0) this.radioTouchCooldown = Math.max(0, this.radioTouchCooldown - rawDt);

    let newHoverMap: MapId | null = null;
    const hands = [this.physics.leftHand, this.physics.rightHand];
    const screens = this.map.voteScreens ?? [];
    for (const screen of screens) {
      for (const hand of hands) {
        this._touchTmp.copy(hand.worldPos).sub(screen.center);
        const distNormal = this._touchTmp.dot(screen.normal);
        if (distNormal < -0.22 || distNormal > 0.65) continue;
        const xLocal = this._touchTmp.dot(screen.right);
        const yLocal = this._touchTmp.dot(screen.up);
        const u = 0.5 + xLocal / screen.width;
        const v = 0.5 - yLocal / screen.height;
        for (const card of screen.cards) {
          if (u >= card.minU && u <= card.maxU && v >= card.minV && v <= card.maxV) {
            newHoverMap = card.mapId;
            const touching =
              distNormal <= 0.34 || ((hand.active || hand.touching) && distNormal <= 0.48);
            if (touching && this.voteTouchCooldown <= 0 && !this.menuPaused) {
              this.voteTouchCooldown = 0.72;
              this.sound.unlock();
              const pan = hand.side === 'left' ? -0.45 : 0.45;
              this.sound.playVoteTap(pan);
              this.spawnBurst(hand.worldPos.x, hand.worldPos.y, hand.worldPos.z, 8, true, 2.8);
              if (card.mapId === this.activeMap) {
                this.showToast('Ya estás en este mapa.', 2.0);
              } else {
                const alreadyVoted = this.youId && this.voteState?.voters?.[this.youId] === card.mapId;
                this.castMapVote(alreadyVoted ? null : card.mapId);
              }
            }
          }
        }
      }
      screen.update(this.voteState, this.activeMap, this.youId, newHoverMap);
    }
    this.touchVoteHoverMapId = newHoverMap;

    // Hand-touch vintage Spawn Radio boombox toggle
    if (this.map.radioPos) {
      const rp = this.map.radioPos;
      for (const hand of hands) {
        const d = hand.worldPos.distanceTo(rp);
        if (
          d < 0.92 &&
          (d < 0.62 || hand.active || hand.touching) &&
          this.radioTouchCooldown <= 0 &&
          !this.menuPaused
        ) {
          this.radioTouchCooldown = 0.75;
          this.sound.unlock();
          const on = this.sound.toggleRadio();
          this.sound.playRadioToggle(on, hand.side === 'left' ? -0.3 : 0.3);
          this.spawnBurst(rp.x, rp.y + 0.25, rp.z, 8, true, 2.6);
          this.showToast(on ? 'Radio encendida' : 'Radio apagada', 2.0);
          this.pushHud();
        }
      }
    }

    // Update speaker pulse animation & 3D spatial radio / Backrooms fluorescent hum
    this.map.updateRadio?.(rawDt, this.elapsed, this.sound.isRadioEnabled() && !this.sound.isMuted());
    this._camRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.sound.updateSpatialAmbience(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      this._camRight.x,
      this._camRight.z,
      this.map.radioPos ? this.map.radioPos.x : null,
      this.map.radioPos ? this.map.radioPos.y : null,
      this.map.radioPos ? this.map.radioPos.z : null,
      this.activeMap,
    );

    // Update remote gorilla avatars & authoritative exact 3D MonsterAvatar!
    const huntPlaying = this.huntState?.phase === 'playing';
    const monsterId = huntPlaying ? this.huntState?.monsterId ?? null : null;
    const eliminatedSet = new Set(this.huntState?.eliminatedIds ?? []);

    for (const remote of this.remoteGorillas.values()) {
      const peerVoice = this.voice.isPeerSpeaking(remote.id);
      remote.update(rawDt, peerVoice);
      const isHidden =
        this.blockedPeerIds.has(remote.id) ||
        (huntPlaying && (remote.id === monsterId || eliminatedSet.has(remote.id)));
      remote.root.visible = !isHidden;
    }

    if (monsterId) {
      if (monsterId === this.youId) {
        // Drive MonsterAvatar from local transform so CCTV & mirror show the exact monster body!
        this.monsterAvatar.setTargetTransform(
          this.physics.bodyPos.x,
          this.physics.bodyPos.y,
          this.physics.bodyPos.z,
          this.yaw,
          this.pitch,
          this.monsterMicLevel,
        );
        // Hide third-person monster mesh from local first-person camera so it doesn't clip your eyes
        this.monsterAvatar.root.visible = false;
      } else {
        const monsterRemote = this.remoteGorillas.get(monsterId);
        if (monsterRemote) {
          const mt = monsterRemote.getTransform();
          this.monsterAvatar.setTargetTransform(mt.x, mt.y, mt.z, mt.yaw, mt.pitch, mt.mouthLevel);
          this.monsterAvatar.root.visible = !this.blockedPeerIds.has(monsterId);
        } else {
          this.monsterAvatar.root.visible = false;
        }
      }
      this.monsterAvatar.setCombatState(combatState, holdProgress);
      this.monsterAvatar.update(rawDt);
    } else {
      this.monsterAvatar.root.visible = false;
    }

    // Update 3D spatial proximity audio listener & peer panners
    this.voice.updateSpatialAudio(this.camera, (peerId) => {
      const r = this.remoteGorillas.get(peerId);
      return r ? r.headWorldPos : null;
    });

    // Broadcast local gorilla transform & hand poses at ~20 Hz when inside a room
    if (this.currentRoom) {
      this.stateSendTimer += rawDt;
      if (this.stateSendTimer >= 0.05) {
        this.stateSendTimer = 0;
        this.mp.send({
          type: 'state',
          payload: {
            pos: { x: this.physics.bodyPos.x, y: this.physics.bodyPos.y, z: this.physics.bodyPos.z },
            yaw: this.yaw,
            pitch: this.pitch,
            eyeHeight: this.physics.eyeHeight,
            grounded: this.physics.grounded,
            crouched: !this.menuPaused && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')),
            state: this.physics.state,
            leftHand: {
              pos: {
                x: this.physics.leftHand.worldPos.x,
                y: this.physics.leftHand.worldPos.y,
                z: this.physics.leftHand.worldPos.z,
              },
              normal: {
                x: this.physics.leftHand.contactNormal.x,
                y: this.physics.leftHand.contactNormal.y,
                z: this.physics.leftHand.contactNormal.z,
              },
              touching: this.physics.leftHand.touching,
              active: this.physics.leftHand.active,
            },
            rightHand: {
              pos: {
                x: this.physics.rightHand.worldPos.x,
                y: this.physics.rightHand.worldPos.y,
                z: this.physics.rightHand.worldPos.z,
              },
              normal: {
                x: this.physics.rightHand.contactNormal.x,
                y: this.physics.rightHand.contactNormal.y,
                z: this.physics.rightHand.contactNormal.z,
              },
              touching: this.physics.rightHand.touching,
              active: this.physics.rightHand.active,
            },
            speaking: this.voice.isLocalSpeaking(),
            micMuted: this.voice.isGlobalMuted(),
            mouthLevel: this.getLocalHuntRole() === 'monster' ? this.monsterMicLevel : 0,
            voice: this.voice.getLocalVoiceState(),
          },
        });
      }
    }

    // Poll real WebRTC & audio diagnostics every ~0.55s while lobby menu is open
    if (this.menuPaused) {
      this.diagTimer += rawDt;
      if (this.diagTimer >= 0.55) {
        this.diagTimer = 0;
        void this.voice.getDiagnostics().then((snap) => {
          this.voiceDiagnostics = snap;
          if (!this.disposed) this.pushHud();
        });
      }
    }

    this.sunLight.position.set(
      this.physics.bodyPos.x + 28,
      this.physics.bodyPos.y + 42,
      this.physics.bodyPos.z + 26,
    );
    this.sunLight.target.position.copy(this.physics.bodyPos);
    this.sunLight.target.updateMatrixWorld();

    this.updateCamera(rawDt);
    this.updateParticles(rawDt);

    // Subtle tense struggle shake while held in the Monster's claws
    if (isHeld && this.monsterAvatar.root.visible && !inCinematic) {
      this.monsterAvatar.getHeadWorldPos(this._monsterHeadTmp);
      const amp = 0.025 + holdProgress * 0.045;
      this.camera.position.x += (Math.random() - 0.5) * amp;
      this.camera.position.y += (Math.random() - 0.5) * amp;
      this.camera.lookAt(this._monsterHeadTmp);
    }

    // Capture cinematic override: lock camera onto the Monster's face & claws with subtle shake!
    if (inCinematic && this.monsterAvatar.root.visible) {
      this.monsterAvatar.getCurrentPos(this._monsterTmp);
      this.monsterAvatar.getHeadWorldPos(this._monsterHeadTmp);
      const t = 1 - this.captureCinematicTimer / this.captureCinematicDur;
      const shake = (1 - t) * 0.14 + 0.04;
      const dx = this.camera.position.x - this._monsterTmp.x;
      const dz = this.camera.position.z - this._monsterTmp.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      const zoomDist = THREE.MathUtils.lerp(2.4, 1.05, Math.min(1, t * 1.4));
      this.camera.position.set(
        this._monsterTmp.x + (dx / dist) * zoomDist + (Math.random() - 0.5) * shake,
        this._monsterHeadTmp.y - 0.18 + (Math.random() - 0.5) * shake,
        this._monsterTmp.z + (dz / dist) * zoomDist + (Math.random() - 0.5) * shake,
      );
      this.camera.lookAt(this._monsterHeadTmp);
    }

    if (this.spectatorMode) {
      // Update real Backrooms CCTV camera & frustum detection
      const cams = this.getActiveCameras();
      const camSpec = cams[this.activeCameraIndex] ?? cams[0];
      if (camSpec) {
        this.cctvCamera.position.set(camSpec.pos.x, camSpec.pos.y, camSpec.pos.z);
        this.cctvCamera.fov = camSpec.fov;
        this.cctvCamera.lookAt(camSpec.lookAt.x, camSpec.lookAt.y, camSpec.lookAt.z);
        this.cctvCamera.updateProjectionMatrix();
        this.cctvCamera.updateMatrixWorld();

        this._projScreenMat.multiplyMatrices(
          this.cctvCamera.projectionMatrix,
          this.cctvCamera.matrixWorldInverse,
        );
        this._frustum.setFromProjectionMatrix(this._projScreenMat);

        // Real server-synced presence detection inside the active camera's frustum!
        this.monsterVisibleOnCam = false;
        if (this.monsterAvatar.root.visible) {
          this.monsterAvatar.getHeadWorldPos(this._monsterHeadTmp);
          if (
            this._frustum.containsPoint(this._monsterHeadTmp) &&
            this.cctvCamera.position.distanceTo(this._monsterHeadTmp) < 62
          ) {
            this.monsterVisibleOnCam = true;
          }
        }
        let sCount = 0;
        for (const r of this.remoteGorillas.values()) {
          if (!r.root.visible) continue;
          if (
            this._frustum.containsPoint(r.headWorldPos) &&
            this.cctvCamera.position.distanceTo(r.headWorldPos) < 62
          ) {
            sCount++;
          }
        }
        this.survivorsVisibleOnCam = sCount;
      }

      this.securityOffice.update(rawDt, this.elapsed);

      if (this.monitorOpen) {
        // Full-screen razor-sharp live real-time Backrooms surveillance feed!
        this.renderer.render(this.scene, this.cctvCamera);
      } else {
        // Render live CCTV feed into desk CRT monitor texture (throttled lightly on software GL)
        this.cctvFrameToggle++;
        if (!this.isSoftwareGl || this.cctvFrameToggle % 2 === 0) {
          const prev = this.renderer.getRenderTarget();
          this.renderer.setRenderTarget(this.cctvTarget);
          this.renderer.clear();
          this.renderer.render(this.scene, this.cctvCamera);
          this.renderer.setRenderTarget(prev);
        }
        this.renderer.render(this.securityOffice.scene, this.securityOffice.camera);
      }
    } else {
      this.renderMirrorReflection();
      this.renderer.render(this.scene, this.camera);
    }

    this.hudTimer += rawDt;
    if (this.hudTimer >= 0.085) {
      this.hudTimer = 0;
      this.pushHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  // --- INPUT HANDLERS ---
  private readonly handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.securityOffice.setAspect(w / h);
    this.renderer.setSize(w, h);
  };

  private readonly handleKeyDown = (e: KeyboardEvent) => {
    // Allow typing inside lobby text inputs cleanly!
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    this.sound.unlock();
    this.voice.unlockAudio();

    if (!this.keys.has(e.code)) {
      if (e.code === 'Space' && !this.menuPaused && !this.spectatorMode && !this.isLocalHeldByMonster()) {
        this.jumpQueued = true;
      }
      if (e.code === 'KeyE' && !this.menuPaused && !this.spectatorMode && !this.isLocalHeldByMonster() && this.physics) {
        // Role guard: Monster cannot grab/throw survivor shared objects
        if (this.getLocalHuntRole() === 'monster') return;
        const grabbedOrThrown = this.physics.toggleGrab(this.yaw, this.pitch);
        if (grabbedOrThrown) {
          this.sound.playHandSlap('wood', 0.45, 0.35);
          this.pushHud();
        }
      }
      if (e.code === 'Tab' && this.spectatorMode) {
        e.preventDefault();
        this.toggleMonitor();
      }
      if (e.code === 'ArrowRight' && this.spectatorMode) this.nextCamera();
      if (e.code === 'ArrowLeft' && this.spectatorMode) this.prevCamera();
      if (e.code === 'KeyR' && !this.menuPaused && !this.spectatorMode && !this.isLocalHeldByMonster()) {
        this.resetPosition();
      }
      if (e.code === 'KeyM') this.toggleVoiceGlobalMute();
      if (e.code === 'KeyV') this.voice.setPushToTalkHeld(true);
    }
    this.keys.add(e.code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'KeyV') this.voice.setPushToTalkHeld(false);
    this.keys.delete(e.code);
  };

  private readonly handleMouseMove = (e: MouseEvent) => {
    if (this.menuPaused) return;
    if (this.spectatorMode) {
      if (!this.monitorOpen && this.hasMousePos) {
        const dx = (e.clientX - this.lastMouseX) * 0.0022;
        const dy = (e.clientY - this.lastMouseY) * 0.0018;
        this.securityOffice.setLookOffset(dx, dy);
      }
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.hasMousePos = true;
      return;
    }
    const sens = 0.0029;
    if (this.pointerLocked) {
      const dx = e.movementX * sens;
      const dy = e.movementY * sens;
      this.yaw -= dx;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy, -1.18, 1.24);
      this.pendingYawDelta += dx;
      this.pendingPitchDelta += dy;
    } else if (this.hasMousePos) {
      const dx = (e.clientX - this.lastMouseX) * 0.0042;
      const dy = (e.clientY - this.lastMouseY) * 0.0038;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.yaw -= dx;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy, -1.18, 1.24);
      this.pendingYawDelta += dx;
      this.pendingPitchDelta += dy;
    } else {
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.hasMousePos = true;
    }
  };

  private readonly handleMouseDown = (e: MouseEvent) => {
    if (this.menuPaused || this.spectatorMode || this.captureCinematicTimer > 0) return;
    if (e.target !== this.renderer.domElement) return;
    this.sound.unlock();
    this.voice.unlockAudio();
    if (e.button === 0) {
      if (this.getLocalHuntRole() === 'monster') {
        this.handleMonsterPrimaryClick();
        this.requestPointerLock();
      } else if (!this.isLocalHeldByMonster()) {
        this.leftMouseHeld = true;
        this.requestPointerLock();
      }
    } else if (e.button === 2) {
      if (this.getLocalHuntRole() !== 'monster' && !this.isLocalHeldByMonster()) {
        this.rightMouseHeld = true;
      }
    }
  };

  private readonly handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.leftMouseHeld = false;
    else if (e.button === 2) this.rightMouseHeld = false;
  };

  private readonly handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private readonly handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.pushHud();
  };

  private readonly handleBlur = () => {
    this.keys.clear();
    this.leftMouseHeld = false;
    this.rightMouseHeld = false;
    this.voice.setPushToTalkHeld(false);
    this.hasMousePos = false;
  };

  private readonly handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private readonly handleContextRestored = () => {
    this.contextLost = false;
    this.lastTime = performance.now();
    this.tick();
  };

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    const el = this.renderer.domElement;
    el.addEventListener('mousedown', this.handleMouseDown);
    el.addEventListener('contextmenu', this.handleContextMenu);
    el.addEventListener('webglcontextlost', this.handleContextLost);
    el.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    const el = this.renderer.domElement;
    el.removeEventListener('mousedown', this.handleMouseDown);
    el.removeEventListener('contextmenu', this.handleContextMenu);
    el.removeEventListener('webglcontextlost', this.handleContextLost);
    el.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearRemotePlayers();
    this.micMonitor.stop();
    this.mp.dispose();
    this.voice.dispose();
    this.dustGeo.dispose();
    this.dustMat.dispose();
    this.sparkMat.dispose();
    this.mirrorTarget.dispose();
    this.cctvTarget.dispose();
    this.securityOffice.dispose();
    this.monsterAvatar.dispose();
    this.monsterFpArms.dispose();
    this.monsterTex.dispose();
    this.gilla.dispose();
    this.map.dispose();
    this.textures.dispose();
    this.sound.dispose();
    this.physics?.dispose();
    this.renderer.dispose();
    if (el.parentNode) el.parentNode.removeChild(el);
  }
}
