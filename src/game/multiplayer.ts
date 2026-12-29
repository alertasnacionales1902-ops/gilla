import type {
  CaptureEvent,
  ClientMessage,
  ConnectionStatus,
  IceConfigPayload,
  MapId,
  MapVoteState,
  MonsterHuntState,
  NetObjectState,
  NetPlayerState,
  PlayerIdentity,
  PlayerVoiceState,
  QuatTuple,
  RoomPlayerInfo,
  RoomSnapshot,
  RoomSummary,
  ServerMessage,
  SpawnPointSpec,
  Vec3Tuple,
} from './netTypes';

export interface MultiplayerCallbacks {
  onStatusChange: (status: ConnectionStatus, message?: string) => void;
  onWelcome: (playerId: string, iceConfig: IceConfigPayload) => void;
  onIceConfig: (iceConfig: IceConfigPayload) => void;
  onRooms: (rooms: RoomSummary[]) => void;
  onJoined: (snapshot: RoomSnapshot) => void;
  onLeft: () => void;
  onPlayerJoined: (player: RoomPlayerInfo, state: NetPlayerState) => void;
  onPlayerLeft: (playerId: string, username: string, newHostId?: string) => void;
  onPlayerUpdated: (player: RoomPlayerInfo) => void;
  onPlayerVoiceUpdated: (playerId: string, voice: PlayerVoiceState) => void;
  onMapVoteState: (vote: MapVoteState) => void;
  onMapChanged: (payload: {
    mapId: MapId;
    objects: NetObjectState[];
    spawnPoint: SpawnPointSpec;
    spawnIndex: number;
    vote: MapVoteState;
  }) => void;
  onMonsterHuntState: (hunt: MonsterHuntState) => void;
  onMonsterAttackAnim: (monsterId: string, at: number) => void;
  onPlayerCaptured: (event: CaptureEvent, hunt: MonsterHuntState) => void;
  onObjectsSnapshot: (objects: NetObjectState[]) => void;
  onObjectUpdated: (object: NetObjectState) => void;
  onObjectRejected: (objectId: string, reason: string, object: NetObjectState) => void;
  onRemoteState: (state: NetPlayerState) => void;
  onBell: (bellId: string, fromId: string) => void;
  onSignalOffer: (fromId: string, sdp: RTCSessionDescriptionInit) => void;
  onSignalAnswer: (fromId: string, sdp: RTCSessionDescriptionInit) => void;
  onSignalIce: (fromId: string, candidate: RTCIceCandidateInit) => void;
  onError: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = 'disconnected';
  private callbacks: MultiplayerCallbacks;
  private disposed = false;
  private reconnectTimer = 0;
  private reconnectAttempts = 0;
  private lastRoomCode: string | null = null;
  private lastIdentity: PlayerIdentity = { username: 'Gilla', color: '#3da828' };

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public connect(identity: PlayerIdentity) {
    this.lastIdentity = identity;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.setStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.reconnectAttempts = 0;
        this.setStatus('connected');
        this.send({ type: 'listRooms' });
        // Automatically re-enter previous room after reconnect
        if (this.lastRoomCode) {
          this.send({
            type: 'joinRoom',
            code: this.lastRoomCode,
            username: this.lastIdentity.username,
            color: this.lastIdentity.color,
          });
        }
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }
        this.handleMessage(msg);
      };

      ws.onerror = () => {
        if (this.status === 'connecting') {
          this.setStatus('offline', 'Multiplayer server is unavailable.');
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (this.disposed) return;
        this.reconnectAttempts++;
        if (this.reconnectAttempts <= 5) {
          this.setStatus('reconnecting', 'Connection lost — reconnecting…');
          const delay = Math.min(8000, 1200 * Math.pow(1.6, this.reconnectAttempts - 1));
          this.reconnectTimer = window.setTimeout(() => {
            this.connect(this.lastIdentity);
          }, delay);
        } else {
          this.setStatus('offline', 'Multiplayer server is offline. You can keep playing solo.');
        }
      };
    } catch {
      this.setStatus('offline', 'Unable to connect to multiplayer server.');
    }
  }

  public retryConnect() {
    this.reconnectAttempts = 0;
    window.clearTimeout(this.reconnectTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connect(this.lastIdentity);
  }

  private setStatus(next: ConnectionStatus, message?: string) {
    this.status = next;
    this.callbacks.onStatusChange(next, message);
  }

  private handleMessage(msg: ServerMessage) {
    switch (msg.type) {
      case 'welcome':
        this.callbacks.onWelcome(msg.playerId, {
          iceServers: msg.iceServers,
          source: msg.iceSource ?? 'loading',
          fallback: Boolean(msg.iceFallback),
          error: msg.iceError ?? null,
          expiresAt: msg.iceExpiresAt ?? null,
        });
        break;
      case 'iceConfig':
        this.callbacks.onIceConfig({
          iceServers: msg.iceServers,
          source: msg.source,
          fallback: msg.fallback,
          error: msg.error,
          expiresAt: msg.expiresAt,
        });
        break;
      case 'rooms':
        this.callbacks.onRooms(msg.rooms);
        break;
      case 'joined':
        this.lastRoomCode = msg.snapshot.room.code;
        this.callbacks.onJoined(msg.snapshot);
        break;
      case 'left':
        this.lastRoomCode = null;
        this.callbacks.onLeft();
        break;
      case 'playerJoined':
        this.callbacks.onPlayerJoined(msg.player, msg.state);
        break;
      case 'playerLeft':
        this.callbacks.onPlayerLeft(msg.playerId, msg.username, msg.newHostId);
        break;
      case 'playerUpdated':
        this.callbacks.onPlayerUpdated(msg.player);
        break;
      case 'playerVoiceUpdated':
        this.callbacks.onPlayerVoiceUpdated(msg.playerId, msg.voice);
        break;
      case 'mapVoteState':
        this.callbacks.onMapVoteState(msg.vote);
        break;
      case 'mapChanged':
        this.callbacks.onMapChanged({
          mapId: msg.mapId,
          objects: msg.objects,
          spawnPoint: msg.spawnPoint,
          spawnIndex: msg.spawnIndex,
          vote: msg.vote,
        });
        break;
      case 'monsterHuntState':
        this.callbacks.onMonsterHuntState(msg.hunt);
        break;
      case 'monsterAttackAnim':
        this.callbacks.onMonsterAttackAnim(msg.monsterId, msg.at);
        break;
      case 'playerCaptured':
        this.callbacks.onPlayerCaptured(msg.event, msg.hunt);
        break;
      case 'objectsSnapshot':
        this.callbacks.onObjectsSnapshot(msg.objects);
        break;
      case 'objectUpdated':
        this.callbacks.onObjectUpdated(msg.object);
        break;
      case 'objectRejected':
        this.callbacks.onObjectRejected(msg.objectId, msg.reason, msg.object);
        break;
      case 'state':
        this.callbacks.onRemoteState(msg.state);
        break;
      case 'bell':
        this.callbacks.onBell(msg.bellId, msg.fromId);
        break;
      case 'webrtc_offer':
        this.callbacks.onSignalOffer(msg.fromId, msg.sdp);
        break;
      case 'webrtc_answer':
        this.callbacks.onSignalAnswer(msg.fromId, msg.sdp);
        break;
      case 'webrtc_ice':
        this.callbacks.onSignalIce(msg.fromId, msg.candidate);
        break;
      case 'error':
        this.callbacks.onError(msg.message);
        break;
    }
  }

  public send(msg: ClientMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public listRooms() {
    this.send({ type: 'listRooms' });
  }

  public playOnline(identity: PlayerIdentity) {
    this.lastIdentity = identity;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.connect(identity);
    }
    this.send({ type: 'playOnline', username: identity.username, color: identity.color });
  }

  public createRoom(roomName: string, isPrivate: boolean, identity: PlayerIdentity) {
    this.lastIdentity = identity;
    this.send({
      type: 'createRoom',
      roomName,
      isPrivate,
      username: identity.username,
      color: identity.color,
    });
  }

  public joinRoomById(roomId: string, identity: PlayerIdentity) {
    this.lastIdentity = identity;
    this.send({ type: 'joinRoom', roomId, username: identity.username, color: identity.color });
  }

  public joinRoomByCode(code: string, identity: PlayerIdentity) {
    this.lastIdentity = identity;
    this.send({ type: 'joinRoom', code: code.trim().toUpperCase(), username: identity.username, color: identity.color });
  }

  public leaveRoom() {
    this.lastRoomCode = null;
    this.send({ type: 'leaveRoom' });
  }

  public updateIdentity(identity: PlayerIdentity) {
    this.lastIdentity = identity;
    this.send({ type: 'updateIdentity', username: identity.username, color: identity.color });
  }

  public sendVoiceState(voice: Partial<PlayerVoiceState>) {
    this.send({ type: 'voiceState', voice });
  }

  public castMapVote(mapId: MapId | null) {
    this.send({ type: 'castMapVote', mapId });
  }

  public startMonsterHunt() {
    this.send({ type: 'startMonsterHunt' });
  }

  public sendMonsterGrab() {
    this.send({ type: 'monsterGrab' });
  }

  public sendMonsterAttack() {
    this.send({ type: 'monsterAttack' });
  }

  public requestObjects() {
    this.send({ type: 'requestObjects' });
  }

  public sendObjectGrab(objectId: string, hand: 'left' | 'right') {
    this.send({ type: 'objectGrab', objectId, hand });
  }

  public sendObjectUpdate(
    objectId: string,
    seq: number,
    pos: Vec3Tuple,
    rot: QuatTuple,
    linvel: Vec3Tuple,
    angvel: Vec3Tuple,
    sleeping: boolean,
  ) {
    this.send({
      type: 'objectUpdate',
      objectId,
      seq,
      pos,
      rot,
      linvel,
      angvel,
      sleeping,
    });
  }

  public sendObjectRelease(
    objectId: string,
    seq: number,
    pos: Vec3Tuple,
    rot: QuatTuple,
    linvel: Vec3Tuple,
    angvel: Vec3Tuple,
  ) {
    this.send({
      type: 'objectRelease',
      objectId,
      seq,
      pos,
      rot,
      linvel,
      angvel,
    });
  }

  public sendObjectImpulse(
    objectId: string,
    pos: Vec3Tuple,
    rot: QuatTuple,
    linvel: Vec3Tuple,
    angvel: Vec3Tuple,
  ) {
    this.send({
      type: 'objectImpulse',
      objectId,
      pos,
      rot,
      linvel,
      angvel,
    });
  }

  public dispose() {
    this.disposed = true;
    window.clearTimeout(this.reconnectTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
