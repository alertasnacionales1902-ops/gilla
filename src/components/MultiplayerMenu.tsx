import { useState } from 'react';
import {
  Check,
  Copy,
  Flag,
  LogOut,
  Mic,
  MicOff,
  RefreshCw,
  ShieldBan,
  Skull,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  GORILLA_COLORS,
  MAX_PLAYERS_PER_ROOM,
  VOTABLE_MAPS,
  type MapId,
  type PlayerIdentity,
} from '../game/netTypes';
import type { HudSnapshot } from '../game/types';

interface MultiplayerMenuProps {
  hud: HudSnapshot;
  identity: PlayerIdentity;
  onIdentityChange: (next: PlayerIdentity) => void;
  onClose: () => void;
  onPlayOnline: () => void;
  onCreateRoom: (roomName: string, isPrivate: boolean) => void;
  onJoinRoomById: (roomId: string) => void;
  onJoinRoomByCode: (code: string) => void;
  onLeaveRoom: () => void;
  onRefreshRooms: () => void;
  onToggleMic: () => void;
  onToggleGlobalMute: () => void;
  onTogglePtt: () => void;
  onToggleMutePeer: (peerId: string) => void;
  onToggleBlockPeer: (peerId: string) => void;
  onReportPeer: (peerId: string, reason: string) => void;
  onRefreshIce: () => void;
  onUseStunFallback: () => void;
  onUnlockAudio: () => void;
  onCastMapVote: (mapId: MapId | null) => void;
  onStartMonsterHunt: () => void;
}

const REPORT_REASONS = [
  'Harassment or hate speech',
  'Loud mic spam',
  'Inappropriate username',
  'Disruptive behavior',
];

export function MultiplayerMenu({
  hud,
  identity,
  onIdentityChange,
  onClose,
  onPlayOnline,
  onCreateRoom,
  onJoinRoomById,
  onJoinRoomByCode,
  onLeaveRoom,
  onRefreshRooms,
  onToggleMic,
  onToggleGlobalMute,
  onTogglePtt,
  onToggleMutePeer,
  onToggleBlockPeer,
  onReportPeer,
  onRefreshIce,
  onUseStunFallback,
  onUnlockAudio,
  onCastMapVote,
  onStartMonsterHunt,
}: MultiplayerMenuProps) {
  const [tab, setTab] = useState<'lobby' | 'maps' | 'voice' | 'customize'>('lobby');
  const [roomName, setRoomName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const connLabel =
    hud.connectionStatus === 'connected'
      ? 'Online'
      : hud.connectionStatus === 'connecting'
        ? 'Connecting…'
        : hud.connectionStatus === 'reconnecting'
          ? 'Reconnecting…'
          : hud.connectionStatus === 'offline'
            ? 'Server Offline'
            : 'Disconnected';

  const voiceLabel = hud.voiceGlobalMuted
    ? 'Muted (M)'
    : hud.voiceStatus === 'ready'
      ? hud.speaking
        ? 'Speaking'
        : hud.micTransmitting
          ? 'Mic Live'
          : hud.pttEnabled
            ? 'PTT Ready (Hold V)'
            : 'Mic Ready'
      : hud.voiceStatus === 'requesting'
        ? 'Requesting Permission…'
        : hud.voiceStatus === 'denied'
          ? 'Mic Permission Denied'
          : hud.voiceStatus === 'unavailable'
            ? 'No Microphone Found'
            : 'Mic Off';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(9, 14, 11, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Multiplayer Lobby"
    >
      <div
        className="flex max-h-[88vh] w-[min(780px,96vw)] flex-col overflow-hidden rounded-2xl border border-white/14 text-white shadow-2xl"
        style={{ backgroundColor: 'rgba(15, 24, 18, 0.96)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-white">
              Multiplayer &amp; Voice
            </h2>
            <p className="mt-0.5 text-xs text-white/65">
              <span>{connLabel}</span>
              <span aria-hidden="true" className="mx-1.5 text-white/30">·</span>
              <span>{hud.room ? `${hud.room.name} (${hud.room.playerCount}/${hud.room.maxPlayers})` : 'Solo Meadow'}</span>
              <span aria-hidden="true" className="mx-1.5 text-white/30">·</span>
              <span>{voiceLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/14 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 border-b border-white/10 px-5 py-2">
          {(
            [
              ['lobby', 'Rooms & Players'],
              ['maps', 'Votar Mapa'],
              ['voice', 'Voice Chat'],
              ['customize', 'Customize Gorilla'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tab === id
                  ? 'bg-[#3db129] text-[#0a140c]'
                  : 'text-white/70 hover:bg-white/8 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {hud.connectionStatus === 'offline' && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#e07a2c]/45 bg-[#e07a2c]/12 px-3.5 py-2.5 text-xs text-white/90">
              <span>Multiplayer server is currently offline. You can keep playing solo or retry connecting.</span>
              <button
                type="button"
                onClick={onRefreshRooms}
                className="inline-flex items-center gap-1 rounded-md bg-white/12 px-2.5 py-1 font-medium hover:bg-white/20 whitespace-nowrap"
              >
                <RefreshCw className="h-3 w-3" /> Retry
              </button>
            </div>
          )}

          {tab === 'lobby' && (
            <div className="space-y-4">
              {/* ACTIVE ROOM VIEW */}
              {hud.room ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/12 bg-white/5 px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold text-white">{hud.room.name}</div>
                      <div className="mt-0.5 text-xs text-white/65">
                        {hud.room.isPrivate ? 'Private Room' : 'Public Room'} ·{' '}
                        <span className="font-mono-tabular">
                          {hud.room.playerCount}/{hud.room.maxPlayers} players
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyCode(hud.room!.code)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3 font-mono-tabular text-xs font-semibold text-[#7bf06b] hover:bg-white/14"
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        Code: {hud.room.code}
                      </button>
                      <button
                        type="button"
                        onClick={onLeaveRoom}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ef6a5b]/40 bg-[#ef6a5b]/15 px-3 text-xs font-medium text-[#ffb4ab] hover:bg-[#ef6a5b]/25"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        {hud.room.isPrivate ? 'Leave Room' : 'Leave Public Room'}
                      </button>
                    </div>
                  </div>

                  {/* MONSTER HUNT LAUNCH CARD */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d63e3e]/45 bg-[#290b0b]/70 px-4 py-3">
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-[#ff6666]">
                        <Skull className="h-4 w-4 text-[#ff4a4a]" />
                        Monster Hunt Mode
                      </div>
                      <div className="mt-0.5 text-xs text-white/75">
                        Requiere 2+ jugadores · Backrooms Level 0 · 3 min · Oficina CCTV
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onStartMonsterHunt();
                        onClose();
                      }}
                      disabled={hud.players.length < 2}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#d93636] px-4 text-xs font-bold text-white transition-colors hover:bg-[#ee4444] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                    >
                      <Skull className="h-3.5 w-3.5" />
                      {hud.huntState?.phase === 'playing'
                        ? 'En curso…'
                        : hud.huntState?.phase === 'countdown'
                          ? `Iniciando (${hud.huntCountdownSec ?? 10}s)`
                          : 'Iniciar Monster Hunt'}
                    </button>
                  </div>

                  {/* Player List with Safety Controls */}
                  <div>
                    <div className="mb-2 flex items-center justify-between text-xs text-white/65">
                      <span className="inline-flex items-center gap-1.5 font-medium text-white/85">
                        <Users className="h-3.5 w-3.5" /> Players in Room
                      </span>
                      <span className="font-mono-tabular">Max {MAX_PLAYERS_PER_ROOM}</span>
                    </div>
                    <div className="divide-y divide-white/8 rounded-xl border border-white/10 bg-white/3">
                      {hud.players.map((p) => {
                        const isYou = p.id === hud.youId;
                        const muted = hud.mutedPeerIds.includes(p.id);
                        const blocked = hud.blockedPeerIds.includes(p.id);
                        const v = p.voice;
                        const voiceStatusText = blocked
                          ? 'Blocked'
                          : muted
                            ? 'Muted by you'
                            : v?.speaking || p.speaking
                              ? 'Speaking'
                              : v?.transmitting
                                ? 'Mic Live'
                                : v?.muted || (!v && p.micMuted)
                                  ? 'Muted'
                                  : v?.micEnabled && v?.pttEnabled
                                    ? 'PTT Ready'
                                    : v?.permission === 'denied'
                                      ? 'Mic Denied'
                                      : v?.permission === 'unavailable'
                                        ? 'No Mic'
                                        : 'Mic Off';
                        const voiceStatusClass = blocked || muted
                          ? 'text-[#ffb4ab]'
                          : voiceStatusText === 'Speaking' || voiceStatusText === 'Mic Live'
                            ? 'text-[#7bf06b]'
                            : voiceStatusText === 'PTT Ready'
                              ? 'text-[#ffd7a6]'
                              : voiceStatusText === 'Muted'
                                ? 'text-[#ef6a5b]'
                                : 'text-white/50';
                        return (
                          <div key={p.id} className="px-3.5 py-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                                  style={{ backgroundColor: p.color }}
                                />
                                <span className="truncate text-sm font-medium text-white">
                                  {p.username}
                                </span>
                                {isYou && (
                                  <span className="text-[11px] text-white/45 whitespace-nowrap">You</span>
                                )}
                                {p.isHost && (
                                  <span className="text-[11px] text-[#ffd7a6]/85 whitespace-nowrap">Host</span>
                                )}
                                <span className={`text-[11px] font-medium whitespace-nowrap ${voiceStatusClass}`}>
                                  {voiceStatusText}
                                </span>
                              </div>

                              {!isYou && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onToggleMutePeer(p.id)}
                                    className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                                      muted
                                        ? 'bg-[#e07a2c]/25 text-[#ffd0a6]'
                                        : 'bg-white/8 text-white/80 hover:bg-white/16'
                                    }`}
                                    title={muted ? 'Unmute player' : 'Mute player'}
                                  >
                                    {muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                                    {muted ? 'Unmute' : 'Mute'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onToggleBlockPeer(p.id)}
                                    className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                                      blocked
                                        ? 'bg-[#ef6a5b]/25 text-[#ffb4ab]'
                                        : 'bg-white/8 text-white/80 hover:bg-white/16'
                                    }`}
                                  >
                                    <ShieldBan className="h-3 w-3" />
                                    {blocked ? 'Unblock' : 'Block'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReportingId(reportingId === p.id ? null : p.id)}
                                    className="inline-flex h-7 items-center gap-1 rounded-md bg-white/8 px-2 text-[11px] font-medium text-white/80 hover:bg-white/16"
                                  >
                                    <Flag className="h-3 w-3" />
                                    Report
                                  </button>
                                </div>
                              )}
                            </div>

                            {reportingId === p.id && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/8 pt-2">
                                <select
                                  value={reportReason}
                                  onChange={(e) => setReportReason(e.target.value)}
                                  className="h-7 rounded-md border border-white/15 bg-[#101a13] px-2 text-xs text-white"
                                >
                                  {REPORT_REASONS.map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onReportPeer(p.id, reportReason);
                                    setReportingId(null);
                                  }}
                                  className="h-7 rounded-md bg-[#ef6a5b] px-2.5 text-xs font-semibold text-white hover:bg-[#f27c6e]"
                                >
                                  Submit Report
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setReportingId(null)}
                                  className="h-7 rounded-md px-2 text-xs text-white/60 hover:text-white"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                /* NOT IN A ROOM — QUICK PLAY, CREATE, JOIN, PUBLIC LIST */
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3db129]/35 bg-[#3db129]/12 px-4 py-3.5">
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {hud.userLeftRoom ? 'Rejoin Public Room' : 'Jump into a live lobby'}
                      </div>
                      <div className="text-xs text-white/70">
                        {hud.publicAutoJoining
                          ? 'Connecting to the most populated open public room…'
                          : `Automatically fills the most populated public room (up to ${MAX_PLAYERS_PER_ROOM} players).`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onPlayOnline}
                      className="h-9 rounded-lg bg-[#3db129] px-5 text-xs font-bold text-[#09120b] hover:bg-[#4dc937] whitespace-nowrap"
                    >
                      {hud.userLeftRoom ? 'REJOIN PUBLIC ROOM' : 'PLAY ONLINE'}
                    </button>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {/* Create Room */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onCreateRoom(roomName.trim() || `${identity.username}'s Room`, isPrivate);
                        setRoomName('');
                      }}
                      className="space-y-2.5 rounded-xl border border-white/10 bg-white/4 p-4"
                    >
                      <div className="text-xs font-semibold text-white">Create Room</div>
                      <input
                        type="text"
                        maxLength={28}
                        value={roomName}
                        onChange={(e) => setRoomName(e.target.value)}
                        placeholder="Room name (e.g. Canyon Practice)"
                        className="h-9 w-full rounded-lg border border-white/14 bg-black/30 px-3 text-xs text-white placeholder:text-white/40 focus:border-[#4cd93b] focus:outline-none"
                      />
                      <label className="flex items-center gap-2 text-xs text-white/75 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isPrivate}
                          onChange={(e) => setIsPrivate(e.target.checked)}
                          className="accent-[#3db129]"
                        />
                        Private room (invite by code only)
                      </label>
                      <button
                        type="submit"
                        className="h-8 w-full rounded-lg border border-white/15 bg-white/10 text-xs font-semibold text-white hover:bg-white/18"
                      >
                        Create Room
                      </button>
                    </form>

                    {/* Join by Code */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (joinCode.trim().length > 0) {
                          onJoinRoomByCode(joinCode.trim());
                          setJoinCode('');
                        }
                      }}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-white/10 bg-white/4 p-4"
                    >
                      <div className="space-y-2.5">
                        <div className="text-xs font-semibold text-white">Join Room by Code</div>
                        <input
                          type="text"
                          maxLength={8}
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                          placeholder="Enter 5-char code"
                          className="h-9 w-full rounded-lg border border-white/14 bg-black/30 px-3 font-mono-tabular text-xs tracking-wider text-white uppercase placeholder:text-white/40 focus:border-[#4cd93b] focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="h-8 w-full rounded-lg border border-white/15 bg-white/10 text-xs font-semibold text-white hover:bg-white/18"
                      >
                        Join Room
                      </button>
                    </form>
                  </div>

                  {/* Public Rooms Directory */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-white/85">Public Rooms</span>
                      <button
                        type="button"
                        onClick={onRefreshRooms}
                        className="inline-flex items-center gap-1 text-[11px] text-white/65 hover:text-white"
                      >
                        <RefreshCw className="h-3 w-3" /> Refresh
                      </button>
                    </div>
                    {hud.publicRooms.length === 0 ? (
                      <div className="rounded-xl border border-white/10 bg-white/3 px-4 py-5 text-center text-xs text-white/55">
                        No public rooms open yet. Click <strong className="text-white/85">PLAY ONLINE</strong> or create one above.
                      </div>
                    ) : (
                      <div className="divide-y divide-white/8 rounded-xl border border-white/10 bg-white/3">
                        {hud.publicRooms.map((r) => (
                          <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                            <div>
                              <div className="text-sm font-medium text-white">{r.name}</div>
                              <div className="font-mono-tabular text-[11px] text-white/55">
                                Code {r.code} · {r.playerCount}/{r.maxPlayers} players
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={r.playerCount >= r.maxPlayers}
                              onClick={() => onJoinRoomById(r.id)}
                              className="h-8 rounded-lg bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40"
                            >
                              {r.playerCount >= r.maxPlayers ? 'Full' : 'Join'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'maps' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-white/4 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">Votación de Mapas</div>
                    <p className="mt-0.5 text-xs text-white/65">
                      Para votar, acércate a la pantalla física del juego y tócala con la mano izquierda o derecha.
                    </p>
                  </div>
                  <div className="font-mono-tabular text-xs text-[#f5eb9d]">
                    Actual: {hud.activeMap === 'backrooms' ? 'BACKROOMS (LEVEL 0)' : 'SPAWN / PLAYGROUND'}
                  </div>
                </div>

                {!hud.room && (
                  <div className="mt-3 rounded-lg border border-[#e07a2c]/45 bg-[#e07a2c]/12 px-3 py-2 text-xs text-[#ffd7b5]">
                    Únete a una sala multijugador primero para que los votos cuenten.
                  </div>
                )}

                {hud.room && (hud.voteState?.playersInRoom ?? hud.players.length) < 2 && (
                  <div className="mt-3 rounded-lg border border-[#e0b84c]/45 bg-[#e0b84c]/12 px-3 py-2 text-xs text-[#ffe8a6]">
                    Se necesitan 2 o más jugadores en la sala para cambiar de mapa ({hud.voteState?.playersInRoom ?? hud.players.length}/2 mínimo).
                  </div>
                )}

                {hud.voteState?.countdownSec !== null && hud.voteState?.countdownSec !== undefined && (
                  <div className="mt-3 rounded-lg border border-[#7bf06b]/55 bg-[#3db129]/18 px-3.5 py-2.5 text-xs font-semibold text-[#b8ffad]">
                    Mayoría alcanzada · Entrando a{' '}
                    {hud.voteState.targetMap === 'backrooms' ? 'THE BACKROOMS (LEVEL 0)' : 'SPAWN / PLAYGROUND'}{' '}
                    en {hud.voteState.countdownSec}s…
                  </div>
                )}

                <div className="mt-4 space-y-3">
                  {VOTABLE_MAPS.map((entry) => {
                    const vote = hud.voteState;
                    const players = vote?.playersInRoom ?? hud.players.length;
                    const needed = vote?.votesNeeded ?? 2;
                    const votes = vote?.counts?.[entry.id] ?? 0;
                    const ratio = needed > 0 ? Math.min(100, Math.round((votes / needed) * 100)) : 0;
                    const myVote = hud.youId ? vote?.voters?.[hud.youId] === entry.id : false;
                    const isActive = hud.activeMap === entry.id;
                    const accent = entry.id === 'backrooms' ? '#d9c441' : '#6fd662';

                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-white/12 bg-[#161e18] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div
                              className="text-base font-bold tracking-tight"
                              style={{ color: entry.id === 'backrooms' ? '#f5eb9d' : '#a8f09c' }}
                            >
                              {entry.name}
                            </div>
                            <div className="mt-0.5 text-xs text-white/70">{entry.subtitle}</div>
                          </div>

                          <div
                            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                              isActive
                                ? 'bg-white/14 text-white'
                                : myVote
                                  ? 'border border-[#7bf06b]/60 bg-[#3db129]/22 text-[#b6ffac]'
                                  : 'bg-white/8 text-white/70'
                            }`}
                          >
                            {isActive
                              ? 'Mapa actual'
                              : myVote
                                ? 'Tu voto ✓'
                                : 'Toca la pantalla'}
                          </div>
                        </div>

                        <div className="mt-3.5">
                          <div className="mb-1 flex items-center justify-between text-[11px] text-white/70">
                            <span className="font-mono-tabular">
                              Votos: {votes} / {needed}
                            </span>
                            <span className="font-mono-tabular">{players} jugadores en sala</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/45">
                            <div
                              className="h-full transition-all duration-200"
                              style={{
                                width: `${ratio}%`,
                                backgroundColor:
                                  vote?.targetMap === entry.id && vote?.countdownSec !== null
                                    ? '#7bf06b'
                                    : accent,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Direct Monster Hunt Mode Launch */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d63e3e]/45 bg-[#260a0a]/75 p-4">
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-[#ff6666]">
                      <Skull className="h-4 w-4 text-[#ff4a4a]" />
                      GILLA: Monster Hunt
                    </div>
                    <p className="mt-0.5 text-xs text-white/70">
                      Un jugador aleatorio se convierte en el monstruo y los demás deben sobrevivir 3 minutos en Backrooms.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!hud.room || hud.players.length < 2}
                    onClick={() => {
                      onStartMonsterHunt();
                      onClose();
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#d93636] px-4 text-xs font-bold text-white transition-colors hover:bg-[#ee4444] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                  >
                    <Skull className="h-3.5 w-3.5" />
                    Iniciar Monster Hunt
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'voice' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-white/4 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Microphone &amp; Spatial Voice</div>
                    <div className="mt-0.5 text-xs text-white/65">
                      Real-time WebRTC audio routed with 3D HRTF spatial panning. Audio stops completely past 28m.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleMic}
                    className={`inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-semibold whitespace-nowrap ${
                      hud.micEnabled
                        ? 'bg-[#3db129] text-[#09120b] hover:bg-[#4ec938]'
                        : 'border border-white/18 bg-white/10 text-white hover:bg-white/18'
                    }`}
                  >
                    {hud.micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                    {hud.micEnabled ? 'Disable Microphone' : 'Enable Microphone'}
                  </button>
                </div>

                {hud.autoplayBlocked && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e07a2c]/45 bg-[#e07a2c]/15 px-3 py-2 text-xs text-[#ffd7b5]">
                    <span>Browser autoplay blocked remote voice audio. Click to allow playback.</span>
                    <button
                      type="button"
                      onClick={onUnlockAudio}
                      className="rounded-md bg-[#e07a2c] px-2.5 py-1 text-xs font-semibold text-[#110c07] hover:bg-[#ed8b3e]"
                    >
                      Enable Audio Output
                    </button>
                  </div>
                )}

                {hud.voiceError && (
                  <div className="mt-3 rounded-lg border border-[#ef6a5b]/40 bg-[#ef6a5b]/12 px-3 py-2 text-xs text-[#ffc0b8]">
                    {hud.voiceError}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={onTogglePtt}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
                      hud.pttEnabled
                        ? 'border-[#4cd93b]/45 bg-[#3db129]/18 text-[#9cf590]'
                        : 'border-white/14 bg-white/8 text-white/80'
                    }`}
                  >
                    Push-to-Talk (Hold V): {hud.pttEnabled ? 'On' : 'Off'}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleGlobalMute}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
                      hud.voiceGlobalMuted
                        ? 'border-[#ef6a5b]/45 bg-[#ef6a5b]/18 text-[#ffb4ab]'
                        : 'border-white/14 bg-white/8 text-white/80'
                    }`}
                  >
                    {hud.voiceGlobalMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    Global Mute (M): {hud.voiceGlobalMuted ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/4 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-white">ICE / TURN Relay Status</div>
                    <div className="mt-0.5 text-xs text-white/65">
                      {hud.iceLoading
                        ? 'Fetching short-lived STUN/TURN credentials from Turnix…'
                        : hud.iceSource === 'turnix'
                          ? 'Connected to Turnix STUN/TURN (credentials stay server-issued).'
                          : hud.iceSource === 'env-turn'
                            ? 'Using configured manual TURN server.'
                            : 'Using public STUN fallback for development.'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={hud.iceLoading}
                      onClick={onRefreshIce}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/16 bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/18 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${hud.iceLoading ? 'animate-spin' : ''}`} />
                      Retry Turnix
                    </button>
                    {hud.iceSource !== 'turnix' && (
                      <button
                        type="button"
                        onClick={onUseStunFallback}
                        className="inline-flex h-8 items-center rounded-lg border border-[#e07a2c]/45 bg-[#e07a2c]/15 px-3 text-xs font-medium text-[#ffd0a6] hover:bg-[#e07a2c]/25"
                      >
                        Use STUN (Dev)
                      </button>
                    )}
                  </div>
                </div>

                {hud.iceError && (
                  <div className="mt-3 rounded-lg border border-[#e07a2c]/45 bg-[#e07a2c]/12 px-3 py-2 text-xs text-[#ffd7b5]">
                    {hud.iceError}
                  </div>
                )}
              </div>

              {/* Live WebRTC & Microphone Diagnostics (zero secrets shown) */}
              {hud.voiceDiagnostics && (
                <div className="rounded-xl border border-white/10 bg-white/4 p-4 text-xs">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-white">Voice &amp; WebRTC Diagnostics</span>
                    <span className="font-mono-tabular text-[11px] text-white/55">
                      AudioCtx: {hud.voiceDiagnostics.audioContextState}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] text-white/75 sm:grid-cols-3">
                    <div>
                      Permission:{' '}
                      <strong className="font-mono-tabular text-white">{hud.voiceDiagnostics.permission}</strong>
                    </div>
                    <div>
                      Local Track:{' '}
                      <strong className="font-mono-tabular text-white">
                        {hud.voiceDiagnostics.localTrackState}
                        {hud.voiceDiagnostics.localTrackState === 'live'
                          ? hud.voiceDiagnostics.localTrackEnabled
                            ? ' (enabled)'
                            : ' (gated)'
                          : ''}
                      </strong>
                    </div>
                    <div>
                      Transmitting:{' '}
                      <strong
                        className={`font-mono-tabular ${hud.voiceDiagnostics.transmitting ? 'text-[#7bf06b]' : 'text-white/60'}`}
                      >
                        {hud.voiceDiagnostics.transmitting ? 'YES' : 'NO'}
                      </strong>
                    </div>
                  </div>

                  {/* Live Local Mic Input Meter */}
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="text-[11px] text-white/55 whitespace-nowrap">Mic Level</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/35">
                      <div
                        className="h-full transition-all duration-75"
                        style={{
                          width: `${Math.round(hud.voiceDiagnostics.localLevel * 100)}%`,
                          backgroundColor: hud.voiceDiagnostics.speaking ? '#7bf06b' : '#3db129',
                        }}
                      />
                    </div>
                  </div>

                  {hud.voiceDiagnostics.peers.length === 0 ? (
                    <div className="mt-2.5 text-[11px] text-white/50">
                      No remote peer connections active yet. Join a room with another player to inspect live WebRTC audio stats.
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2 border-t border-white/8 pt-2.5">
                      {hud.voiceDiagnostics.peers.map((peer) => {
                        const info = hud.players.find((p) => p.id === peer.peerId);
                        return (
                          <div
                            key={peer.peerId}
                            className="rounded-lg border border-white/8 bg-black/25 px-3 py-2 text-[11px]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-medium text-white">
                                {info?.username ?? peer.peerId.slice(0, 6)}
                              </span>
                              <span className="font-mono-tabular text-white/60">
                                PC: {peer.connectionState} · ICE: {peer.iceConnectionState} · Sig: {peer.signalingState}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono-tabular text-white/70">
                              <span>
                                Remote Track:{' '}
                                {peer.hasRemoteAudioTrack
                                  ? `${peer.remoteTrackState}${peer.remoteTrackMuted ? ' (muted)' : ''}`
                                  : 'none'}
                              </span>
                              <span>Audio Playing: {peer.audioElPlaying ? 'yes' : 'no'}</span>
                              <span>Rx: {peer.inboundPackets} pkts / {peer.inboundBytes} B</span>
                              <span>Path: {peer.selectedCandidateType}</span>
                            </div>
                            {peer.lastError && (
                              <div className="mt-1 text-[#ffb4ab]">{peer.lastError}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-white/3 p-4 text-xs leading-relaxed text-white/65">
                <div className="font-semibold text-white/85">Privacy &amp; Architecture</div>
                <p className="mt-1">
                  Voice conversations flow peer-to-peer over WebRTC (relayed via Turnix TURN when needed) and are never recorded or stored on any server. Your Turnix API token stays exclusively on the backend.
                </p>
                <p className="mt-2">
                  The room mesh supports up to {MAX_PLAYERS_PER_ROOM} players per room with low latency. To enable Turnix TURN credentials, set <span className="font-mono-tabular text-white/80">TURNIX_API_TOKEN</span> in server Secrets. For much larger rooms, upgrade to a WebRTC SFU such as LiveKit or mediasoup.
                </p>
              </div>
            </div>
          )}

          {tab === 'customize' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-white/4 p-4">
                <label className="block text-xs font-semibold text-white">
                  Username
                  <input
                    type="text"
                    maxLength={18}
                    value={identity.username}
                    onChange={(e) =>
                      onIdentityChange({
                        ...identity,
                        username: e.target.value.slice(0, 18),
                      })
                    }
                    className="mt-1.5 h-9 w-full max-w-xs rounded-lg border border-white/15 bg-black/30 px-3 text-sm text-white focus:border-[#4cd93b] focus:outline-none"
                  />
                </label>

                <div className="mt-5">
                  <div className="mb-2 text-xs font-semibold text-white">Gorilla Fur Color</div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {GORILLA_COLORS.map((col) => {
                      const active = identity.color.toLowerCase() === col.hex.toLowerCase();
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => onIdentityChange({ ...identity, color: col.hex })}
                          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#7bf06b] bg-white/12 text-white'
                              : 'border-white/10 bg-white/4 text-white/75 hover:bg-white/8'
                          }`}
                        >
                          <span
                            className="h-4 w-4 shrink-0 rounded-full border border-white/25"
                            style={{ backgroundColor: col.hex }}
                          />
                          <span className="truncate">{col.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-xs text-white/55">
                    Updates your first-person arms, your Mirror reflection, and how other players see you immediately. Saved automatically between sessions.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
