import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Menu,
  Mic,
  MicOff,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LoadingScreen } from './components/LoadingScreen';
import { MonsterHuntHud } from './components/MonsterHuntHud';
import { MultiplayerMenu } from './components/MultiplayerMenu';
import { GillaVREngine } from './game/engine';
import { GORILLA_COLORS, type PlayerIdentity } from './game/netTypes';
import type { HudSnapshot, MovementState } from './game/types';

const STORAGE_KEY = 'gilla_vr_identity_v1';

function loadSavedIdentity(): PlayerIdentity {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerIdentity>;
      const validColor = GORILLA_COLORS.some(
        (c) => c.hex.toLowerCase() === String(parsed.color || '').toLowerCase(),
      );
      if (parsed.username && typeof parsed.username === 'string') {
        return {
          username: parsed.username.trim().slice(0, 18) || 'GillaPlayer',
          color: validColor ? String(parsed.color) : GORILLA_COLORS[0].hex,
        };
      }
    }
  } catch {
    // ignore storage error
  }
  const suffix = Math.floor(100 + Math.random() * 899);
  return { username: `Gilla-${suffix}`, color: GORILLA_COLORS[0].hex };
}

const STATE_LABELS: Record<MovementState, string> = {
  idle: 'Idle',
  pushing: 'Pushing',
  running: 'Running',
  airborne: 'Airborne',
  climbing: 'Climbing',
  wallBounce: 'Wall Bounce',
  crouching: 'Crouching',
  landing: 'Landing',
};

const INITIAL_HUD: HudSnapshot = {
  speed: 0,
  fps: 60,
  state: 'idle',
  leftActive: false,
  leftTouching: false,
  rightActive: false,
  rightTouching: false,
  crouched: false,
  pointerLocked: false,
  grounded: true,
  bellsRung: 0,
  totalBells: 4,
  muted: false,
  elevation: 0,
  ready: false,
  connectionStatus: 'disconnected',
  connectionMessage: null,
  room: null,
  publicRooms: [],
  players: [],
  youId: null,
  voiceStatus: 'off',
  voiceError: null,
  micEnabled: false,
  voiceGlobalMuted: false,
  pttEnabled: false,
  pttHeld: false,
  micTransmitting: false,
  autoplayBlocked: false,
  speaking: false,
  mutedPeerIds: [],
  blockedPeerIds: [],
  iceSource: 'loading',
  iceError: null,
  iceFallbackActive: false,
  iceLoading: false,
  voiceDiagnostics: null,
  toast: null,
  heldObjectId: null,
  nearbyObjectId: null,
  publicAutoJoining: false,
  userLeftRoom: false,
  activeMap: 'playground',
  voteState: null,
  radioEnabled: true,
  loadProgress: 12,
  loadLabel: 'Iniciando GILLA…',
  touchVoteHoverMapId: null,
  huntState: null,
  huntRole: 'none',
  huntRemainingSec: 0,
  huntCountdownSec: null,
  attackCooldownRatio: 0,
  roleReveal: null,
  captureCinematicActive: false,
  captureFadeAlpha: 0,
  spectatorMode: false,
  monitorOpen: false,
  activeCameraIndex: 0,
  cameraCount: 6,
  activeCameraLabel: 'CAM 01',
  activeCameraZone: 'Sala Principal',
  monsterVisibleOnCam: false,
  survivorsVisibleOnCam: 0,
  monsterMicLevel: 0,
  monsterMicPromptVisible: false,
  captureEvent: null,
  monsterCombatState: 'IDLE',
  monsterHoldProgress: 0,
  monsterCooldownRatio: 0,
  grabbedVictimName: null,
  isHeldByMonster: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GillaVREngine | null>(null);
  const [identity, setIdentity] = useState<PlayerIdentity>(() => loadSavedIdentity());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockOpen, setDockOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GillaVREngine(container, identity, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.code === 'Escape') {
        setMenuOpen((prev) => {
          const next = !prev;
          engine.setMenuPaused(next);
          return next;
        });
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'KeyH') setDockOpen((prev) => !prev);
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleIdentityChange = (next: PlayerIdentity) => {
    setIdentity(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
    engineRef.current?.setIdentity(next);
  };

  const openMenu = () => {
    setMenuOpen(true);
    engineRef.current?.setMenuPaused(true);
  };

  const closeMenu = () => {
    setMenuOpen(false);
    engineRef.current?.setMenuPaused(false);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#131d17] text-white">
      {/* Full-Viewport First-Person VR WebGL Mount */}
      <div
        ref={mountRef}
        className="h-full w-full cursor-crosshair"
        aria-label="Gilla VR Multiplayer Playground"
      />

      {/* Loading Scrim until Rapier3D Initializes */}
      {!hud.ready && (
        <div
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center text-sm font-medium text-white/90"
          style={{ backgroundColor: 'rgba(19, 29, 23, 0.85)' }}
        >
          Initializing physics world…
        </div>
      )}

      {/* Subtle Center Reach Reticle */}
      {!menuOpen && !hud.spectatorMode && !hud.captureCinematicActive && (
        <div
          className="pointer-events-none fixed top-1/2 left-1/2 z-10 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/40"
          style={{
            backgroundColor:
              hud.huntRole === 'monster'
                ? '#ff4a4a'
                : hud.leftTouching || hud.rightTouching
                  ? '#7bf06b'
                  : 'rgba(255, 255, 255, 0.72)',
          }}
          aria-hidden="true"
        />
      )}

      {/* Top-Left Telemetry & Room Status */}
      <header className="pointer-events-none absolute top-4 left-4 z-10">
        <div
          className="rounded-xl border border-white/12 px-4 py-2.5"
          style={{ backgroundColor: 'rgba(14, 22, 17, 0.8)' }}
        >
          <h1 className="font-display text-lg leading-tight font-bold tracking-tight text-white">
            Gilla VR
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-white/75">
            <span className="font-mono-tabular font-medium text-[#7bf06b]">
              {hud.speed.toFixed(1)} m/s
            </span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span className="font-mono-tabular">{hud.fps} FPS</span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span>{STATE_LABELS[hud.state]}</span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span className="font-mono-tabular">
              {hud.room
                ? `${hud.room.code} ${hud.room.playerCount}/${hud.room.maxPlayers}`
                : hud.publicAutoJoining
                  ? 'Joining…'
                  : 'Solo'}
            </span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span className={hud.activeMap === 'backrooms' ? 'font-medium text-[#f5eb9d]' : 'text-white/75'}>
              {hud.activeMap === 'backrooms' ? 'Backrooms' : 'Spawn'}
            </span>
          </div>
        </div>
      </header>

      {/* Top-Right Compact Actions (Audio Unlock if needed + Mic + Multiplayer Menu) */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
        {hud.autoplayBlocked && (
          <button
            type="button"
            onClick={() => engineRef.current?.unlockVoiceAudio()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e07a2c]/60 bg-[#e07a2c]/25 px-3 text-xs font-semibold text-[#ffd7b5] whitespace-nowrap hover:bg-[#e07a2c]/35"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Enable Audio
          </button>
        )}

        <button
          type="button"
          onClick={() => engineRef.current?.toggleMicrophone()}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
            hud.voiceGlobalMuted
              ? 'border-[#ef6a5b]/50 bg-[#ef6a5b]/15 text-[#ffb4ab]'
              : hud.micEnabled
                ? hud.speaking
                  ? 'border-[#7bf06b] bg-[#3db129]/28 text-[#b4ffaa]'
                  : hud.micTransmitting
                    ? 'border-[#3db129]/55 bg-[#142318]/85 text-[#8cf27e]'
                    : 'border-[#e07a2c]/45 bg-[#1b1a14]/85 text-[#ffd7a6]'
                : 'border-white/14 bg-[#0e1611]/82 text-white/80 hover:text-white'
          }`}
          title="Enable or disable microphone"
        >
          {hud.micEnabled && !hud.voiceGlobalMuted ? (
            <Mic className="h-3.5 w-3.5" />
          ) : (
            <MicOff className="h-3.5 w-3.5" />
          )}
          {hud.voiceGlobalMuted
            ? 'Muted (M)'
            : hud.micEnabled
              ? hud.speaking
                ? 'Speaking'
                : hud.micTransmitting
                  ? 'Mic Live'
                  : 'PTT (Hold V)'
              : 'Mic Off'}
        </button>

        <button
          type="button"
          onClick={openMenu}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/14 px-3.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:border-[#4cd93b]"
          style={{ backgroundColor: 'rgba(14, 22, 17, 0.84)' }}
        >
          {hud.room ? <Users className="h-3.5 w-3.5 text-[#7bf06b]" /> : <Menu className="h-3.5 w-3.5 text-[#7bf06b]" />}
          {hud.room ? 'Lobby (ESC)' : 'Play Online (ESC)'}
        </button>
      </div>

      {/* Subtle Center Grab / Throw Prompt for Shared World Objects */}
      {!menuOpen && !hud.spectatorMode && hud.huntRole !== 'monster' && (hud.heldObjectId || hud.nearbyObjectId) && (
        <div
          className="pointer-events-none fixed bottom-28 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white/95 whitespace-nowrap"
          style={{ backgroundColor: 'rgba(14, 22, 17, 0.82)' }}
        >
          {hud.heldObjectId ? 'Press E to throw shared object' : 'Press E to grab shared object'}
        </div>
      )}

      {/* Live Map Vote Countdown Banner */}
      {!menuOpen && hud.voteState?.countdownSec !== null && hud.voteState?.countdownSec !== undefined && (
        <div
          className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-[#7bf06b]/55 px-4 py-2 text-xs font-semibold text-[#b8ffad] whitespace-nowrap"
          style={{ backgroundColor: 'rgba(14, 28, 16, 0.92)' }}
        >
          Entrando a{' '}
          {hud.voteState.targetMap === 'backrooms' ? 'THE BACKROOMS (LEVEL 0)' : 'SPAWN / PLAYGROUND'}{' '}
          en {hud.voteState.countdownSec}s…
        </div>
      )}

      {/* Transient Connection / Room / Voice Toast */}
      {hud.toast && !menuOpen && (
        <div
          className="pointer-events-none absolute top-18 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-white/14 px-3.5 py-2 text-xs text-white/95 whitespace-nowrap"
          style={{ backgroundColor: 'rgba(14, 22, 17, 0.88)' }}
        >
          {hud.toast}
        </div>
      )}

      {/* Collapsible Bottom Control Bar */}
      {!hud.spectatorMode && !hud.captureCinematicActive && (
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 flex w-[min(980px,95vw)] -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((prev) => !prev)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-1 text-[11px] font-medium text-white/80 hover:text-white"
          style={{ backgroundColor: 'rgba(14, 22, 17, 0.78)' }}
        >
          {dockOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Hide Controls (H)
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Show Controls (H)
            </>
          )}
        </button>

        <div
          className="pointer-events-auto w-full transition-all duration-200"
          style={{
            transform: dockOpen ? 'translateY(0)' : 'translateY(130%)',
            opacity: dockOpen ? 1 : 0,
            pointerEvents: dockOpen ? 'auto' : 'none',
          }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/12 px-4 py-2.5"
            style={{ backgroundColor: 'rgba(14, 22, 17, 0.84)' }}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/75">
              <span className="whitespace-nowrap">
                <strong className="font-mono-tabular font-semibold text-white">Mouse</strong> Look
              </span>
              <span className="whitespace-nowrap">
                <strong className="font-mono-tabular font-semibold text-white">
                  {hud.huntRole === 'monster' ? 'LMB' : 'LMB/RMB'}
                </strong>{' '}
                {hud.huntRole === 'monster'
                  ? hud.monsterCombatState === 'READY_TO_ATTACK'
                    ? 'Attack'
                    : 'Grab'
                  : 'Hands'}
              </span>
              {hud.huntRole !== 'monster' && (
                <span className="whitespace-nowrap">
                  <strong className="font-mono-tabular font-semibold text-white">E</strong> Grab/Throw
                </span>
              )}
              <span className="whitespace-nowrap">
                <strong className="font-mono-tabular font-semibold text-white">WASD</strong> Move
              </span>
              <span className="whitespace-nowrap">
                <strong className="font-mono-tabular font-semibold text-white">Space</strong> Jump
              </span>
              <span className="whitespace-nowrap">
                <strong className="font-mono-tabular font-semibold text-white">Shift</strong> Crouch
              </span>
              <span className="whitespace-nowrap">
                <strong className="font-mono-tabular font-semibold text-white">V</strong> Talk
              </span>
              <span className="whitespace-nowrap">
                <strong className="font-mono-tabular font-semibold text-white">M</strong> Mute
              </span>
              <span className="whitespace-nowrap">
                <strong className="font-mono-tabular font-semibold text-white">ESC</strong> Menu
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="font-mono-tabular text-[11px] whitespace-nowrap">
                <span className={hud.leftTouching ? 'text-[#7bf06b]' : hud.leftActive ? 'text-white' : 'text-white/45'}>
                  L {hud.leftTouching ? 'HIT' : hud.leftActive ? 'REACH' : 'IDLE'}
                </span>
                <span className="mx-1.5 text-white/25">/</span>
                <span className={hud.rightTouching ? 'text-[#7bf06b]' : hud.rightActive ? 'text-white' : 'text-white/45'}>
                  R {hud.rightTouching ? 'HIT' : hud.rightActive ? 'REACH' : 'IDLE'}
                </span>
              </span>

              <button
                type="button"
                onClick={() => engineRef.current?.toggleVoiceGlobalMute()}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/8 text-white/85 hover:bg-white/16"
                aria-label={hud.voiceGlobalMuted ? 'Unmute voice and audio' : 'Mute voice and audio'}
                title="Mute / Unmute (M)"
              >
                {hud.voiceGlobalMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.resetPosition()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#3db129] px-3 text-xs font-semibold text-[#0b160d] whitespace-nowrap hover:bg-[#4ec938]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset (R)
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Monster Hunt Mode HUD, Role Reveals, Capture Cinematic & Live CCTV Office */}
      <MonsterHuntHud
        hud={hud}
        menuOpen={menuOpen}
        onToggleMonitor={(open) => engineRef.current?.toggleMonitor(open)}
        onSelectCamera={(idx) => engineRef.current?.selectCamera(idx)}
        onPrevCamera={() => engineRef.current?.prevCamera()}
        onNextCamera={() => engineRef.current?.nextCamera()}
        onRequestMonsterMic={() => engineRef.current?.requestMonsterMic()}
        onStartMonsterHunt={() => engineRef.current?.startMonsterHunt()}
      />

      {/* Multiplayer Lobby, Voice & Customization Overlay */}
      {menuOpen && (
        <MultiplayerMenu
          hud={hud}
          identity={identity}
          onIdentityChange={handleIdentityChange}
          onClose={closeMenu}
          onPlayOnline={() => engineRef.current?.playOnline()}
          onCreateRoom={(name, priv) => engineRef.current?.createRoom(name, priv)}
          onJoinRoomById={(id) => engineRef.current?.joinRoomById(id)}
          onJoinRoomByCode={(code) => engineRef.current?.joinRoomByCode(code)}
          onLeaveRoom={() => engineRef.current?.leaveRoom()}
          onRefreshRooms={() => engineRef.current?.refreshRooms()}
          onToggleMic={() => engineRef.current?.toggleMicrophone()}
          onToggleGlobalMute={() => engineRef.current?.toggleVoiceGlobalMute()}
          onTogglePtt={() => engineRef.current?.togglePushToTalkMode()}
          onToggleMutePeer={(id) => engineRef.current?.toggleMutePeer(id)}
          onToggleBlockPeer={(id) => engineRef.current?.toggleBlockPeer(id)}
          onReportPeer={(id, reason) => engineRef.current?.reportPeer(id, reason)}
          onRefreshIce={() => engineRef.current?.refreshIceServers(true)}
          onUseStunFallback={() => engineRef.current?.enableStunFallback()}
          onUnlockAudio={() => engineRef.current?.unlockVoiceAudio()}
          onCastMapVote={(mapId) => engineRef.current?.castMapVote(mapId)}
          onStartMonsterHunt={() => engineRef.current?.startMonsterHunt()}
        />
      )}

      {/* Animated GILLA Startup Loading Screen */}
      <LoadingScreen progress={hud.loadProgress} label={hud.loadLabel} ready={hud.ready} />
    </div>
  );
}
