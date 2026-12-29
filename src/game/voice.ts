import * as THREE from 'three';
import type {
  MicPermissionState,
  PeerVoiceDiagnostics,
  PlayerVoiceState,
  VoiceDiagnosticsSnapshot,
  VoiceStatus,
} from './netTypes';

interface PeerAudioNode {
  peerId: string;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  remoteStream: MediaStream | null;
  remoteTrack: MediaStreamTrack | null;
  source: MediaStreamAudioSourceNode | null;
  panner: PannerNode;
  gain: GainNode;
  analyser: AnalyserNode;
  freqData: Uint8Array<ArrayBuffer>;
  speaking: boolean;
  audioElPlaying: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingIce: RTCIceCandidateInit[];
  iceRestartAttempts: number;
  lastError: string | null;
  lastDistance: number;
  inboundBytes: number;
  inboundPackets: number;
  selectedCandidateType: string;
}

export interface VoiceSignalSender {
  sendOffer: (targetId: string, sdp: RTCSessionDescriptionInit) => void;
  sendAnswer: (targetId: string, sdp: RTCSessionDescriptionInit) => void;
  sendIce: (targetId: string, candidate: RTCIceCandidateInit) => void;
}

/**
 * Real-time WebRTC mesh + Web Audio 3D HRTF Spatial Proximity Voice Chat.
 *
 * Key reliability features:
 * - DOM-attached <audio autoplay playsInline> elements with autoplay detection & unlock.
 * - Automatic fallback to distance-attenuated <audio> playback when AudioContext is suspended.
 * - Polite-peer SDP negotiation (zero glare) + ICE candidate queuing for cross-Internet NAT/TURN.
 * - Automatic ICE restart on transient failures using the configured Turnix ICE servers.
 * - Authoritative voice state distinguishing permission, enabled, PTT, muted, transmitting & speaking.
 * - Never records or stores audio.
 */
export class SpatialVoiceManager {
  private audioCtx: AudioContext | null = null;
  private audioSinkEl: HTMLDivElement | null = null;
  private localStream: MediaStream | null = null;
  private localAudioTrack: MediaStreamTrack | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localFreqData: Uint8Array<ArrayBuffer> | null = null;
  private localLevel = 0;

  private peers = new Map<string, PeerAudioNode>();
  private localId = '';
  private iceServers: RTCIceServer[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];

  private status: VoiceStatus = 'off';
  private permission: MicPermissionState = 'unknown';
  private globalMuted = false;
  private pttHeld = false;
  private pushToTalkEnabled = false;
  private micEnabled = false;
  private localSpeaking = false;
  private autoplayBlocked = false;
  private lastBroadcastVoiceKey = '';

  private mutedPeers = new Set<string>();
  private blockedPeers = new Set<string>();
  private sender: VoiceSignalSender;
  private onStatusChange: (status: VoiceStatus, errorMsg?: string) => void;
  private onLocalVoiceChange: (voice: PlayerVoiceState) => void;
  private readonly _fwd = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();

  public readonly maxVoiceDistance = 28;
  public readonly refVoiceDistance = 2.5;

  constructor(
    sender: VoiceSignalSender,
    onStatusChange: (status: VoiceStatus, errorMsg?: string) => void,
    onLocalVoiceChange: (voice: PlayerVoiceState) => void,
  ) {
    this.sender = sender;
    this.onStatusChange = onStatusChange;
    this.onLocalVoiceChange = onLocalVoiceChange;
    this.ensureAudioSink();
  }

  private ensureAudioSink(): HTMLDivElement {
    if (this.audioSinkEl && document.body.contains(this.audioSinkEl)) {
      return this.audioSinkEl;
    }
    const existing = document.getElementById('gilla-voice-audio-sink') as HTMLDivElement | null;
    if (existing) {
      this.audioSinkEl = existing;
      return existing;
    }
    const sink = document.createElement('div');
    sink.id = 'gilla-voice-audio-sink';
    sink.setAttribute('aria-hidden', 'true');
    sink.style.position = 'fixed';
    sink.style.width = '0';
    sink.style.height = '0';
    sink.style.overflow = 'hidden';
    sink.style.pointerEvents = 'none';
    sink.style.opacity = '0';
    document.body.appendChild(sink);
    this.audioSinkEl = sink;
    return sink;
  }

  public setLocalId(id: string) {
    this.localId = id;
  }

  public setIceServers(servers: RTCIceServer[], restartFailedPeers = true) {
    if (!servers || servers.length === 0) return;
    this.iceServers = servers;
    for (const peer of this.peers.values()) {
      try {
        if (typeof peer.pc.setConfiguration === 'function') {
          peer.pc.setConfiguration({ iceServers: this.iceServers });
        }
        if (
          restartFailedPeers &&
          (peer.pc.iceConnectionState === 'failed' || peer.pc.iceConnectionState === 'disconnected')
        ) {
          this.restartPeerIce(peer.peerId);
        }
      } catch (err) {
        peer.lastError = err instanceof Error ? err.message : 'ICE reconfiguration error';
      }
    }
  }

  public useStunFallback() {
    this.setIceServers([
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ]);
  }

  public setMutedPeers(ids: Set<string>) {
    this.mutedPeers = new Set(ids);
    this.refreshPeerGains();
  }

  public setBlockedPeers(ids: Set<string>) {
    this.blockedPeers = new Set(ids);
    this.refreshPeerGains();
  }

  public getStatus(): VoiceStatus {
    return this.status;
  }

  public isGlobalMuted(): boolean {
    return this.globalMuted;
  }

  public isMicEnabled(): boolean {
    return this.micEnabled && Boolean(this.localAudioTrack && this.localAudioTrack.readyState === 'live');
  }

  public isPushToTalkEnabled(): boolean {
    return this.pushToTalkEnabled;
  }

  public isLocalSpeaking(): boolean {
    return this.localSpeaking;
  }

  public getLocalMicLevel(): number {
    return this.localLevel;
  }

  public isAutoplayBlocked(): boolean {
    return this.autoplayBlocked;
  }

  public isLocalTransmitting(): boolean {
    if (!this.isMicEnabled() || this.globalMuted) return false;
    return this.pushToTalkEnabled ? this.pttHeld : true;
  }

  public getLocalVoiceState(): PlayerVoiceState {
    const micEnabled = this.isMicEnabled();
    const transmitting = this.isLocalTransmitting();
    return {
      permission: this.permission,
      micEnabled,
      muted: this.globalMuted,
      pttEnabled: this.pushToTalkEnabled,
      pttHeld: this.pttHeld,
      transmitting,
      speaking: transmitting && this.localSpeaking,
    };
  }

  private emitLocalVoiceState(force = false) {
    const st = this.getLocalVoiceState();
    const key = `${st.permission}|${st.micEnabled ? 1 : 0}|${st.muted ? 1 : 0}|${st.pttEnabled ? 1 : 0}|${st.pttHeld ? 1 : 0}|${st.transmitting ? 1 : 0}|${st.speaking ? 1 : 0}`;
    if (!force && key === this.lastBroadcastVoiceKey) return;
    this.lastBroadcastVoiceKey = key;
    this.onLocalVoiceChange(st);
  }

  public forceEmitLocalVoiceState() {
    this.emitLocalVoiceState(true);
  }

  public isPeerSpeaking(peerId: string): boolean {
    const p = this.peers.get(peerId);
    return Boolean(p?.speaking);
  }

  private ensureAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new Ctx();
      this.audioCtx.onstatechange = () => {
        this.syncAudioOutputRouting();
      };
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  /** Call from any explicit user gesture (click / pointerdown / keydown) to satisfy browser autoplay rules */
  public unlockAudio() {
    const ctx = this.ensureAudioContext();
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          this.autoplayBlocked = false;
          this.syncAudioOutputRouting();
        })
        .catch(() => {});
    } else {
      this.syncAudioOutputRouting();
    }

    for (const peer of this.peers.values()) {
      if (peer.remoteStream) {
        this.tryPlayAudioElement(peer);
      }
    }
  }

  private tryPlayAudioElement(peer: PeerAudioNode) {
    const p = peer.audioEl.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        peer.audioElPlaying = true;
        this.autoplayBlocked = false;
        this.syncAudioOutputRouting();
      }).catch((err) => {
        peer.audioElPlaying = false;
        if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
          this.autoplayBlocked = true;
          peer.lastError = 'Browser blocked remote audio autoplay — click Enable Audio.';
        } else if (err instanceof Error) {
          peer.lastError = err.message;
        }
      });
    }
  }

  private syncAudioOutputRouting() {
    const ctxRunning = this.audioCtx?.state === 'running';
    for (const peer of this.peers.values()) {
      const silenced =
        this.globalMuted ||
        this.mutedPeers.has(peer.peerId) ||
        this.blockedPeers.has(peer.peerId);
      if (ctxRunning) {
        // Web Audio handles 3D HRTF spatial panning + gain; mute raw <audio> sink to prevent double audio!
        peer.audioEl.muted = true;
        peer.audioEl.volume = 1;
        peer.gain.gain.value = silenced ? 0 : 1;
      } else {
        // Autoplay fallback: play directly through the DOM <audio> element with distance volume!
        peer.audioEl.muted = silenced;
        const atten =
          peer.lastDistance >= this.maxVoiceDistance
            ? 0
            : peer.lastDistance <= this.refVoiceDistance
              ? 1
              : 1 - (peer.lastDistance - this.refVoiceDistance) / (this.maxVoiceDistance - this.refVoiceDistance);
        peer.audioEl.volume = Math.max(0, Math.min(1, atten));
      }
    }
  }

  /** Must be called from an explicit user click/gesture */
  public async enableMic(): Promise<boolean> {
    this.unlockAudio();

    if (this.isMicEnabled() && this.localStream) {
      this.globalMuted = false;
      this.updateTrackEnabledState();
      this.status = 'ready';
      this.onStatusChange('ready');
      this.emitLocalVoiceState(true);
      return true;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.permission = 'unavailable';
      this.status = 'unavailable';
      this.onStatusChange('unavailable', 'Microphone API is not available in this browser.');
      this.emitLocalVoiceState(true);
      return false;
    }

    this.status = 'requesting';
    this.onStatusChange('requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState !== 'live') {
        stream.getTracks().forEach((t) => t.stop());
        this.permission = 'unavailable';
        this.micEnabled = false;
        this.status = 'unavailable';
        this.onStatusChange('unavailable', 'Microphone track is not live. Check your audio input device.');
        this.emitLocalVoiceState(true);
        return false;
      }

      // Clean up any previous local stream/analyser
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
      }
      this.localSource?.disconnect();
      this.localAnalyser?.disconnect();

      this.localStream = stream;
      this.localAudioTrack = track;
      this.permission = 'granted';
      this.micEnabled = true;
      // Unmute explicitly when user enables their microphone so voice transmits right away
      this.globalMuted = false;

      track.onended = () => {
        if (this.localAudioTrack === track) {
          this.micEnabled = false;
          this.localAudioTrack = null;
          this.localStream = null;
          this.localSpeaking = false;
          this.localLevel = 0;
          this.status = 'off';
          this.onStatusChange('off', 'Microphone was disconnected or stopped by the browser.');
          this.emitLocalVoiceState(true);
        }
      };

      const ctx = this.ensureAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      src.connect(analyser);
      this.localSource = src;
      this.localAnalyser = analyser;
      this.localFreqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      // Apply current PTT/mute gating immediately to outgoing tracks
      this.updateTrackEnabledState();

      // Attach live track to every existing peer connection & renegotiate cleanly
      for (const peer of this.peers.values()) {
        await this.attachLocalTrackToPeer(peer, track, stream);
      }

      this.status = 'ready';
      this.onStatusChange('ready');
      this.emitLocalVoiceState(true);
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      const isNotFound = name === 'NotFoundError' || name === 'DevicesNotFoundError';
      this.permission = isNotFound ? 'unavailable' : 'denied';
      this.status = isNotFound ? 'unavailable' : 'denied';
      this.micEnabled = false;
      this.localAudioTrack = null;
      this.localStream = null;
      const msg = isNotFound
        ? 'No microphone device found. You can still hear other players.'
        : 'Microphone permission was denied or blocked by the browser. Voice playback still works.';
      this.onStatusChange(this.status, msg);
      this.emitLocalVoiceState(true);
      return false;
    }
  }

  private async attachLocalTrackToPeer(
    peer: PeerAudioNode,
    track: MediaStreamTrack,
    stream: MediaStream,
  ) {
    try {
      const transceiver = peer.pc
        .getTransceivers()
        .find((t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio');
      if (transceiver) {
        if (transceiver.direction !== 'sendrecv') {
          transceiver.direction = 'sendrecv';
        }
        await transceiver.sender.replaceTrack(track);
      } else {
        peer.pc.addTrack(track, stream);
      }
      // Explicitly trigger negotiation so remote peers switch from recvonly/inactive to receiving real RTP audio!
      await this.negotiateOffer(peer);
    } catch (err) {
      peer.lastError = err instanceof Error ? err.message : 'Failed to attach mic track';
    }
  }

  public disableMic() {
    this.micEnabled = false;
    this.localSpeaking = false;
    this.localLevel = 0;

    for (const peer of this.peers.values()) {
      const transceiver = peer.pc
        .getTransceivers()
        .find((t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio');
      if (transceiver) {
        transceiver.sender.replaceTrack(null).catch(() => {});
        if (transceiver.direction === 'sendrecv') {
          transceiver.direction = 'recvonly';
        }
        this.negotiateOffer(peer).catch(() => {});
      }
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      this.localStream = null;
    }
    this.localAudioTrack = null;
    this.localSource?.disconnect();
    this.localSource = null;
    this.localAnalyser?.disconnect();
    this.localAnalyser = null;
    this.localFreqData = null;

    this.status = 'off';
    this.onStatusChange('off');
    this.emitLocalVoiceState(true);
  }

  public setGlobalMuted(muted: boolean) {
    this.globalMuted = muted;
    this.updateTrackEnabledState();
    this.refreshPeerGains();
    this.emitLocalVoiceState(true);
  }

  public setPushToTalkEnabled(enabled: boolean) {
    this.pushToTalkEnabled = enabled;
    this.updateTrackEnabledState();
    this.emitLocalVoiceState(true);
  }

  public setPushToTalkHeld(held: boolean) {
    if (this.pttHeld === held) return;
    this.pttHeld = held;
    this.updateTrackEnabledState();
    this.emitLocalVoiceState(true);
  }

  private updateTrackEnabledState() {
    if (!this.localStream) return;
    const allow = this.isLocalTransmitting();
    this.localStream.getAudioTracks().forEach((track) => {
      track.enabled = allow;
    });
    if (!allow) {
      this.localSpeaking = false;
      this.localLevel = 0;
    }
  }

  private refreshPeerGains() {
    this.syncAudioOutputRouting();
  }

  private isPolitePeer(peerId: string): boolean {
    if (!this.localId) return true;
    return this.localId < peerId;
  }

  public async connectPeer(peerId: string, initiator: boolean) {
    if (this.peers.has(peerId)) {
      if (initiator) {
        const existing = this.peers.get(peerId)!;
        if (existing.pc.signalingState === 'stable') {
          await this.negotiateOffer(existing);
        }
      }
      return;
    }

    const ctx = this.ensureAudioContext();
    const sink = this.ensureAudioSink();
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });

    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.dataset.peerId = peerId;
    audioEl.muted = ctx.state === 'running';
    sink.appendChild(audioEl);

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'linear';
    panner.refDistance = this.refVoiceDistance;
    panner.maxDistance = this.maxVoiceDistance;
    panner.rolloffFactor = 1;

    const gain = ctx.createGain();
    const silenced =
      this.globalMuted || this.mutedPeers.has(peerId) || this.blockedPeers.has(peerId);
    gain.gain.value = silenced ? 0 : 1;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.6;

    analyser.connect(panner);
    panner.connect(gain);
    gain.connect(ctx.destination);

    const node: PeerAudioNode = {
      peerId,
      pc,
      audioEl,
      remoteStream: null,
      remoteTrack: null,
      source: null,
      panner,
      gain,
      analyser,
      freqData: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
      speaking: false,
      audioElPlaying: false,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingIce: [],
      iceRestartAttempts: 0,
      lastError: null,
      lastDistance: 3,
      inboundBytes: 0,
      inboundPackets: 0,
      selectedCandidateType: 'none',
    };
    this.peers.set(peerId, node);

    // Attach local mic track if live, otherwise open a recvonly transceiver so incoming audio still arrives!
    if (this.localStream && this.localAudioTrack && this.localAudioTrack.readyState === 'live') {
      pc.addTrack(this.localAudioTrack, this.localStream);
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sender.sendIce(peerId, e.candidate.toJSON());
      }
    };

    pc.ontrack = (e) => {
      const track = e.track;
      const stream = e.streams[0] ?? new MediaStream([track]);
      node.remoteTrack = track;
      node.remoteStream = stream;
      audioEl.srcObject = stream;

      const connectStreamToWebAudio = () => {
        try {
          if (node.source) node.source.disconnect();
          const src = ctx.createMediaStreamSource(stream);
          src.connect(analyser);
          node.source = src;
        } catch (err) {
          node.lastError = err instanceof Error ? err.message : 'Web Audio attach failed';
        }
      };

      connectStreamToWebAudio();
      this.syncAudioOutputRouting();
      this.tryPlayAudioElement(node);

      // Chrome fires ontrack before RTP media arrives (track.muted === true). Re-ensure playback on unmute!
      track.onunmute = () => {
        connectStreamToWebAudio();
        this.syncAudioOutputRouting();
        this.tryPlayAudioElement(node);
      };
      track.onended = () => {
        node.speaking = false;
        node.audioElPlaying = false;
      };
    };

    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        node.iceRestartAttempts = 0;
        node.lastError = null;
      } else if (st === 'failed') {
        node.lastError = 'ICE connection failed — attempting Turnix ICE restart.';
        this.restartPeerIce(peerId);
      } else if (st === 'disconnected') {
        node.lastError = 'ICE connection interrupted — waiting to recover.';
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        node.lastError = 'Peer connection failed — attempting recovery.';
        this.restartPeerIce(peerId);
      } else if (pc.connectionState === 'connected') {
        node.iceRestartAttempts = 0;
        node.lastError = null;
      }
    };

    if (initiator) {
      await this.negotiateOffer(node);
    }
  }

  private restartPeerIce(peerId: string) {
    const node = this.peers.get(peerId);
    if (!node) return;
    if (node.iceRestartAttempts >= 3) {
      node.lastError = 'ICE connection could not be established after retries.';
      return;
    }
    node.iceRestartAttempts++;
    const delay = 600 * node.iceRestartAttempts;
    window.setTimeout(() => {
      const current = this.peers.get(peerId);
      if (!current || current.pc.connectionState === 'closed') return;
      if (
        current.pc.iceConnectionState === 'connected' ||
        current.pc.iceConnectionState === 'completed'
      ) {
        return;
      }
      this.negotiateOffer(current, true).catch(() => {});
    }, delay);
  }

  private async negotiateOffer(node: PeerAudioNode, iceRestart = false) {
    if (node.makingOffer || node.pc.connectionState === 'closed') return;
    try {
      node.makingOffer = true;
      const offer = await node.pc.createOffer({
        offerToReceiveAudio: true,
        iceRestart,
      });
      if (node.pc.signalingState !== 'stable' && !iceRestart) {
        return;
      }
      await node.pc.setLocalDescription(offer);
      if (node.pc.localDescription) {
        this.sender.sendOffer(node.peerId, node.pc.localDescription.toJSON());
      }
    } catch (err) {
      node.lastError = err instanceof Error ? err.message : 'Offer negotiation error';
    } finally {
      node.makingOffer = false;
    }
  }

  private async flushPendingIce(node: PeerAudioNode) {
    if (!node.pc.remoteDescription || node.pendingIce.length === 0) return;
    const queued = node.pendingIce.splice(0, node.pendingIce.length);
    for (const cand of queued) {
      try {
        await node.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch (err) {
        if (!node.ignoreOffer) {
          node.lastError = err instanceof Error ? err.message : 'ICE candidate error';
        }
      }
    }
  }

  public async handleOffer(fromId: string, sdp: RTCSessionDescriptionInit) {
    if (!this.peers.has(fromId)) {
      await this.connectPeer(fromId, false);
    }
    const node = this.peers.get(fromId);
    if (!node || node.pc.connectionState === 'closed') return;

    const polite = this.isPolitePeer(fromId);
    const readyForOffer =
      !node.makingOffer &&
      (node.pc.signalingState === 'stable' || node.isSettingRemoteAnswerPending);
    const offerCollision = !readyForOffer;

    node.ignoreOffer = !polite && offerCollision;
    if (node.ignoreOffer) {
      return;
    }

    try {
      if (offerCollision && node.pc.signalingState !== 'stable') {
        await node.pc.setLocalDescription({ type: 'rollback' });
      }
      await node.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushPendingIce(node);

      // Ensure our own audio transceiver matches whether we have a live local mic track right now!
      const transceiver = node.pc
        .getTransceivers()
        .find((t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio');
      if (transceiver) {
        if (this.localStream && this.localAudioTrack && this.localAudioTrack.readyState === 'live') {
          transceiver.direction = 'sendrecv';
          await transceiver.sender.replaceTrack(this.localAudioTrack).catch(() => {});
        } else if (transceiver.direction === 'sendrecv') {
          transceiver.direction = 'recvonly';
        }
      }

      const answer = await node.pc.createAnswer();
      await node.pc.setLocalDescription(answer);
      if (node.pc.localDescription) {
        this.sender.sendAnswer(fromId, node.pc.localDescription.toJSON());
      }
    } catch (err) {
      node.lastError = err instanceof Error ? err.message : 'Offer handling error';
    }
  }

  public async handleAnswer(fromId: string, sdp: RTCSessionDescriptionInit) {
    const node = this.peers.get(fromId);
    if (!node || node.pc.connectionState === 'closed') return;
    if (node.pc.signalingState !== 'have-local-offer') return;
    try {
      node.isSettingRemoteAnswerPending = true;
      await node.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushPendingIce(node);
    } catch (err) {
      node.lastError = err instanceof Error ? err.message : 'Answer handling error';
    } finally {
      node.isSettingRemoteAnswerPending = false;
    }
  }

  public async handleIce(fromId: string, candidate: RTCIceCandidateInit) {
    if (!this.peers.has(fromId)) {
      await this.connectPeer(fromId, false);
    }
    const node = this.peers.get(fromId);
    if (!node || node.pc.connectionState === 'closed') return;

    if (!node.pc.remoteDescription || !node.pc.remoteDescription.type) {
      if (node.pendingIce.length < 64) {
        node.pendingIce.push(candidate);
      }
      return;
    }

    try {
      await node.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (err) {
      if (!node.ignoreOffer) {
        node.lastError = err instanceof Error ? err.message : 'ICE candidate error';
      }
    }
  }

  public disconnectPeer(peerId: string) {
    const node = this.peers.get(peerId);
    if (!node) return;
    this.peers.delete(peerId);
    try {
      node.source?.disconnect();
      node.panner.disconnect();
      node.analyser.disconnect();
      node.gain.disconnect();
      node.pc.close();
      node.audioEl.srcObject = null;
      node.audioEl.remove();
    } catch {
      // ignore cleanup error
    }
  }

  public disconnectAll() {
    for (const id of Array.from(this.peers.keys())) {
      this.disconnectPeer(id);
    }
  }

  /** Syncs 3D AudioListener to the VR first-person camera and updates every peer's HRTF panner */
  public updateSpatialAudio(
    camera: THREE.Camera,
    getPeerHeadPos: (peerId: string) => THREE.Vector3 | null,
  ) {
    const ctxRunning = this.audioCtx?.state === 'running';

    if (ctxRunning && this.audioCtx) {
      const listener = this.audioCtx.listener;
      const p = camera.position;
      this._fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      this._up.set(0, 1, 0).applyQuaternion(camera.quaternion);

      if (listener.positionX) {
        listener.positionX.value = p.x;
        listener.positionY.value = p.y;
        listener.positionZ.value = p.z;
        listener.forwardX.value = this._fwd.x;
        listener.forwardY.value = this._fwd.y;
        listener.forwardZ.value = this._fwd.z;
        listener.upX.value = this._up.x;
        listener.upY.value = this._up.y;
        listener.upZ.value = this._up.z;
      }

      // Update local Voice Activity Detection (VAD)
      if (this.isLocalTransmitting() && this.localAnalyser && this.localFreqData) {
        this.localAnalyser.getByteFrequencyData(this.localFreqData);
        let sum = 0;
        for (let i = 0; i < this.localFreqData.length; i++) sum += this.localFreqData[i];
        const avg = sum / this.localFreqData.length;
        this.localLevel = Math.min(1, avg / 70);
        this.localSpeaking = avg > 8;
      } else {
        this.localLevel = 0;
        this.localSpeaking = false;
      }
      this.emitLocalVoiceState(false);
    }

    // Update remote peer 3D positions, distance volume fallback & remote speaking levels
    for (const peer of this.peers.values()) {
      const hp = getPeerHeadPos(peer.peerId);
      if (hp) {
        peer.lastDistance = camera.position.distanceTo(hp);
        if (ctxRunning && peer.panner.positionX) {
          peer.panner.positionX.value = hp.x;
          peer.panner.positionY.value = hp.y;
          peer.panner.positionZ.value = hp.z;
        }
      }

      const silenced =
        this.globalMuted ||
        this.mutedPeers.has(peer.peerId) ||
        this.blockedPeers.has(peer.peerId);

      if (!ctxRunning) {
        peer.audioEl.muted = silenced;
        const atten =
          peer.lastDistance >= this.maxVoiceDistance
            ? 0
            : peer.lastDistance <= this.refVoiceDistance
              ? 1
              : 1 - (peer.lastDistance - this.refVoiceDistance) / (this.maxVoiceDistance - this.refVoiceDistance);
        peer.audioEl.volume = Math.max(0, Math.min(1, atten));
      }

      if (!ctxRunning || peer.lastDistance > this.maxVoiceDistance || silenced) {
        peer.speaking = false;
      } else {
        peer.analyser.getByteFrequencyData(peer.freqData);
        let sum = 0;
        for (let i = 0; i < peer.freqData.length; i++) sum += peer.freqData[i];
        peer.speaking = sum / peer.freqData.length > 7;
      }
    }
  }

  /** Collects real-time WebRTC & audio diagnostics (zero secrets or credentials) */
  public async getDiagnostics(): Promise<VoiceDiagnosticsSnapshot> {
    const peerDiags: PeerVoiceDiagnostics[] = [];
    for (const peer of this.peers.values()) {
      try {
        const stats = await peer.pc.getStats();
        const candidateTypes = new Map<string, string>();
        let selectedPairId: string | null = null;
        stats.forEach((report) => {
          if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
            if (typeof report.candidateType === 'string') {
              candidateTypes.set(report.id, report.candidateType);
            }
          }
          if (report.type === 'transport' && typeof report.selectedCandidatePairId === 'string') {
            selectedPairId = report.selectedCandidatePairId;
          }
          if (report.type === 'inbound-rtp' && report.kind === 'audio') {
            peer.inboundBytes = Number(report.bytesReceived || 0);
            peer.inboundPackets = Number(report.packetsReceived || 0);
          }
        });
        stats.forEach((report) => {
          if (report.type === 'candidate-pair') {
            const isSelected = report.id === selectedPairId || report.selected === true;
            if (isSelected) {
              const lt = candidateTypes.get(String(report.localCandidateId || ''));
              const rt = candidateTypes.get(String(report.remoteCandidateId || ''));
              peer.selectedCandidateType = `${lt || '?'} → ${rt || '?'}`;
            }
          }
        });
      } catch {
        // Ignore transient stats error during close
      }

      peerDiags.push({
        peerId: peer.peerId,
        connectionState: peer.pc.connectionState || 'new',
        iceConnectionState: peer.pc.iceConnectionState || 'new',
        signalingState: peer.pc.signalingState || 'stable',
        hasRemoteAudioTrack: Boolean(peer.remoteTrack),
        remoteTrackState: peer.remoteTrack?.readyState ?? 'none',
        remoteTrackMuted: Boolean(peer.remoteTrack?.muted ?? true),
        audioElPlaying: peer.audioElPlaying && !peer.audioEl.paused,
        audioElMuted: peer.audioEl.muted,
        inboundBytes: peer.inboundBytes,
        inboundPackets: peer.inboundPackets,
        selectedCandidateType: peer.selectedCandidateType,
        lastError: peer.lastError,
      });
    }

    return {
      permission: this.permission,
      micEnabled: this.isMicEnabled(),
      localTrackState: this.localAudioTrack?.readyState ?? 'none',
      localTrackEnabled: Boolean(this.localAudioTrack?.enabled),
      localTrackLabel: this.localAudioTrack?.label ? this.localAudioTrack.label.slice(0, 48) : 'None',
      localLevel: this.localLevel,
      audioContextState: this.audioCtx?.state ?? 'none',
      autoplayBlocked: this.autoplayBlocked,
      globalMuted: this.globalMuted,
      pttEnabled: this.pushToTalkEnabled,
      pttHeld: this.pttHeld,
      transmitting: this.isLocalTransmitting(),
      speaking: this.localSpeaking,
      peers: peerDiags,
    };
  }

  public dispose() {
    this.disconnectAll();
    this.disableMic();
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.audioSinkEl) {
      this.audioSinkEl.remove();
      this.audioSinkEl = null;
    }
  }
}
