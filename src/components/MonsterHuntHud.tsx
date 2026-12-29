import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Mic,
  Monitor,
  MonitorOff,
  Skull,
  Users,
} from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface MonsterHuntHudProps {
  hud: HudSnapshot;
  menuOpen: boolean;
  onToggleMonitor: (open?: boolean) => void;
  onSelectCamera: (index: number) => void;
  onPrevCamera: () => void;
  onNextCamera: () => void;
  onRequestMonsterMic: () => void;
  onStartMonsterHunt: () => void;
}

function formatTimer(totalSec: number): string {
  const clamped = Math.max(0, Math.ceil(totalSec));
  const min = Math.floor(clamped / 60);
  const sec = clamped % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function MonsterHuntHud({
  hud,
  menuOpen,
  onToggleMonitor,
  onSelectCamera,
  onPrevCamera,
  onNextCamera,
  onRequestMonsterMic,
  onStartMonsterHunt,
}: MonsterHuntHudProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hunt = hud.huntState;
  const isEnded = hunt?.phase === 'ended';

  // Keep end-screen next-round countdown crisp
  useEffect(() => {
    if (!isEnded || !hunt?.nextRoundAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [isEnded, hunt?.nextRoundAt]);

  if (!hunt) return null;

  const isCountdown = hunt.phase === 'countdown';
  const isPlaying = hunt.phase === 'playing';
  const aliveSurvivors = hunt.survivorIds.filter((id) => !hunt.eliminatedIds.includes(id)).length;
  const totalSurvivors = hunt.survivorIds.length;
  const combatState = hud.monsterCombatState;
  const holdPct = Math.round(Math.max(0, Math.min(1, hud.monsterHoldProgress)) * 100);
  const cooldownChargePct = Math.round(
    (1 - Math.max(0, Math.min(1, hud.monsterCooldownRatio))) * 100,
  );
  const monsterLabel =
    combatState === 'READY_TO_ATTACK'
      ? '¡Click Izq: ATACAR!'
      : combatState === 'HOLDING'
        ? `Preparando ataque (${hud.grabbedVictimName ?? 'Jugador'})…`
        : combatState === 'GRABBING'
          ? 'Agarrando…'
          : combatState === 'ATTACKING'
            ? 'Atacando…'
            : combatState === 'COOLDOWN'
              ? 'Recuperando…'
              : 'Click Izq: AGARRAR';
  const monsterBarPct =
    combatState === 'HOLDING'
      ? holdPct
      : combatState === 'READY_TO_ATTACK' || combatState === 'ATTACKING'
        ? 100
        : combatState === 'COOLDOWN'
          ? cooldownChargePct
          : combatState === 'GRABBING'
            ? 25
            : 100;
  const monsterBarColor =
    combatState === 'READY_TO_ATTACK' || combatState === 'ATTACKING'
      ? '#ff3333'
      : combatState === 'HOLDING'
        ? '#ff9d2e'
        : combatState === 'GRABBING'
          ? '#ffd166'
          : combatState === 'COOLDOWN'
            ? '#8c3333'
            : '#d9534f';
  const nextRoundSec =
    hunt.nextRoundAt !== null ? Math.max(0, Math.ceil((hunt.nextRoundAt - nowMs) / 1000)) : null;

  const winnerIsMonster = hunt.winner === 'monster';
  const playerWon =
    (winnerIsMonster && hud.huntRole === 'monster') ||
    (!winnerIsMonster && (hud.huntRole === 'survivor' || hud.huntRole === 'spectator'));

  const showCaptureToast =
    !menuOpen &&
    !hud.captureCinematicActive &&
    hud.captureEvent &&
    Date.now() - hud.captureEvent.at < 3500;

  return (
    <>
      {/* TOP-CENTER COUNTDOWN BANNER (10s before role selection) */}
      {!menuOpen && isCountdown && hud.huntCountdownSec !== null && (
        <div
          className="pointer-events-none fixed top-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center rounded-xl border border-[#cf3a3a]/60 px-5 py-2.5 shadow-xl"
          style={{ backgroundColor: 'rgba(18, 8, 8, 0.9)' }}
        >
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-[#ff9898] uppercase">
            <Skull className="h-3.5 w-3.5 text-[#ff5252]" />
            Monster Hunt
          </div>
          <div className="mt-0.5 font-mono-tabular text-lg font-bold text-white">
            Comienza en {hud.huntCountdownSec}s
          </div>
        </div>
      )}

      {/* TOP-CENTER ACTIVE ROUND TIMER & STATUS */}
      {!menuOpen && isPlaying && !hud.monitorOpen && (
        <div
          className="pointer-events-none fixed top-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3.5 rounded-xl border px-4 py-2 shadow-xl"
          style={{
            backgroundColor:
              hud.huntRole === 'monster' ? 'rgba(28, 8, 8, 0.88)' : 'rgba(10, 16, 26, 0.88)',
            borderColor:
              hud.huntRole === 'monster'
                ? 'rgba(220, 56, 56, 0.55)'
                : hud.huntRole === 'spectator'
                  ? 'rgba(180, 190, 200, 0.35)'
                  : 'rgba(72, 148, 255, 0.5)',
          }}
        >
          <div
            className="text-[11px] font-bold tracking-wider uppercase whitespace-nowrap"
            style={{
              color:
                hud.huntRole === 'monster'
                  ? '#ff5a5a'
                  : hud.huntRole === 'spectator'
                    ? '#cfd6de'
                    : '#6db3ff',
            }}
          >
            {hud.huntRole === 'monster'
              ? 'MONSTRUO'
              : hud.huntRole === 'spectator'
                ? 'ESPECTADOR'
                : 'SUPERVIVIENTE'}
          </div>

          <span className="h-4 w-px bg-white/15" aria-hidden="true" />

          <div className="font-mono-tabular text-xl leading-none font-bold tracking-tight text-white">
            {formatTimer(hud.huntRemainingSec)}
          </div>

          <span className="h-4 w-px bg-white/15" aria-hidden="true" />

          <div className="flex items-center gap-1.5 font-mono-tabular text-xs font-medium text-white/85 whitespace-nowrap">
            <Users className="h-3.5 w-3.5 text-[#8cc2ff]" />
            <span>
              {aliveSurvivors}/{totalSurvivors}
            </span>
          </div>
        </div>
      )}

      {/* MONSTER ATTACK COOLDOWN & LOCAL MIC PROMPT */}
      {!menuOpen && isPlaying && hud.huntRole === 'monster' && !hud.captureCinematicActive && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
          {hud.monsterMicPromptVisible && (
            <button
              type="button"
              onClick={onRequestMonsterMic}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-[#ff5a5a]/55 px-3 py-1.5 text-xs font-semibold text-[#ffd1d1] transition-colors hover:bg-[#5c1616]"
              style={{ backgroundColor: 'rgba(38, 10, 10, 0.92)' }}
            >
              <Mic className="h-3.5 w-3.5 text-[#ff5a5a]" />
              Activar micrófono (expresión facial)
            </button>
          )}

          <div
            className="flex items-center gap-3 rounded-lg border px-3.5 py-2"
            style={{
              backgroundColor:
                combatState === 'READY_TO_ATTACK' ? 'rgba(48, 8, 8, 0.94)' : 'rgba(20, 7, 7, 0.86)',
              borderColor:
                combatState === 'READY_TO_ATTACK'
                  ? 'rgba(255, 68, 68, 0.85)'
                  : combatState === 'HOLDING'
                    ? 'rgba(255, 166, 62, 0.65)'
                    : 'rgba(214, 69, 69, 0.45)',
            }}
          >
            <span
              className="text-[11px] font-semibold whitespace-nowrap"
              style={{
                color:
                  combatState === 'READY_TO_ATTACK'
                    ? '#ff5c5c'
                    : combatState === 'HOLDING'
                      ? '#ffd08a'
                      : '#ff9b9b',
              }}
            >
              {monsterLabel}
            </span>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-black/55">
              <div
                className="h-full transition-all duration-75"
                style={{
                  width: `${monsterBarPct}%`,
                  backgroundColor: monsterBarColor,
                }}
              />
            </div>
            {!hud.monsterMicPromptVisible && (
              <div className="flex items-center gap-1.5 border-l border-white/12 pl-2.5">
                <Mic className="h-3 w-3 text-white/60" />
                <div className="h-1.5 w-10 overflow-hidden rounded-full bg-black/55">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.round(Math.min(1, hud.monsterMicLevel) * 100)}%`,
                      backgroundColor: '#ff7b7b',
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CAPTURE KILL FEED TOAST */}
      {showCaptureToast && hud.captureEvent && (
        <div
          className="pointer-events-none fixed top-20 left-1/2 z-20 -translate-x-1/2 rounded-lg border border-[#d94141]/55 px-4 py-1.5 text-xs font-semibold text-[#ffc2c2] whitespace-nowrap"
          style={{ backgroundColor: 'rgba(30, 8, 8, 0.92)' }}
        >
          {hud.captureEvent.victimName} ha sido eliminado · Quedan {hud.captureEvent.aliveCount}{' '}
          supervivientes
        </div>
      )}

      {/* ROLE REVEAL MODAL (ERES EL MONSTRUO / ERES SUPERVIVIENTE) */}
      {hud.roleReveal === 'monster' && (
        <div
          className="pointer-events-none fixed inset-0 z-40 hunt-overlay-fade"
          style={{ backgroundColor: 'rgba(14, 2, 2, 0.56)' }}
        >
          <div
            className="hunt-reveal-in fixed top-1/2 left-1/2 w-[min(520px,92vw)] rounded-2xl border-2 border-[#e03838]/75 px-7 py-8 text-center shadow-2xl"
            style={{ backgroundColor: 'rgba(20, 6, 6, 0.9)' }}
          >
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#ff3b3b] sm:text-4xl">
              ERES EL MONSTRUO
            </h2>
            <p className="mt-3 text-sm font-medium text-white/90 sm:text-base">
              Mata a todos los jugadores para ganar.
            </p>
          </div>
        </div>
      )}

      {hud.roleReveal === 'survivor' && (
        <div
          className="pointer-events-none fixed inset-0 z-40 hunt-overlay-fade"
          style={{ backgroundColor: 'rgba(3, 10, 22, 0.52)' }}
        >
          <div
            className="hunt-reveal-in fixed top-1/2 left-1/2 w-[min(540px,92vw)] rounded-2xl border-2 border-[#3b8dff]/75 px-7 py-8 text-center shadow-2xl"
            style={{ backgroundColor: 'rgba(6, 15, 30, 0.9)' }}
          >
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-[#4da3ff] sm:text-4xl">
              ERES SUPERVIVIENTE
            </h2>
            <p className="mt-3 text-sm font-medium text-white/90 sm:text-base">
              Sobrevive durante 3 minutos sin que el monstruo te atrape.
            </p>
          </div>
        </div>
      )}

      {/* HELD BY MONSTER TENSION VIGNETTE (before final strike) */}
      {!menuOpen && hud.isHeldByMonster && !hud.captureCinematicActive && !hud.spectatorMode && (
        <div className="pointer-events-none fixed inset-0 z-30">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, rgba(0,0,0,0) 36%, rgba(110, 12, 12, 0.48) 84%, rgba(24, 0, 0, 0.82) 100%)',
            }}
          />
          <div className="fixed bottom-16 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-center">
            <div
              className="rounded-lg border border-[#ff4d4d]/65 px-5 py-2"
              style={{ backgroundColor: 'rgba(28, 6, 6, 0.9)' }}
            >
              <div className="font-display text-lg font-extrabold tracking-wide text-[#ff5a5a]">
                ¡TE TIENE AGARRADO!
              </div>
              <div className="mt-1 h-1.5 w-48 overflow-hidden rounded-full bg-black/60">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${holdPct}%`,
                    backgroundColor: combatState === 'READY_TO_ATTACK' ? '#ff2d2d' : '#ff9d2e',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FIRST-PERSON CAPTURE CINEMATIC VIGNETTE & FADE */}
      {hud.captureCinematicActive && (
        <div className="pointer-events-none fixed inset-0 z-40">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, rgba(0,0,0,0) 28%, rgba(120, 10, 10, 0.62) 78%, rgba(5, 0, 0, 0.92) 100%)',
            }}
          />
          <div
            className="absolute inset-0 bg-black"
            style={{ opacity: Math.max(0, Math.min(1, hud.captureFadeAlpha)) }}
          />
          <div className="fixed bottom-16 left-1/2 -translate-x-1/2 text-center">
            <div className="font-display text-2xl font-extrabold tracking-wide text-[#ff4a4a] sm:text-3xl">
              ¡TE HA ATRAPADO!
            </div>
            <div className="mt-1 text-xs font-medium text-white/80">
              Entrando a la Oficina de Vigilancia…
            </div>
          </div>
        </div>
      )}

      {/* FNAF SECURITY OFFICE — MONITOR CLOSED HUD */}
      {!menuOpen && hud.spectatorMode && !hud.monitorOpen && !hud.captureCinematicActive && (
        <>
          <div
            className="pointer-events-none fixed top-20 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white/90 whitespace-nowrap"
            style={{ backgroundColor: 'rgba(12, 15, 20, 0.88)' }}
          >
            <Eye className="h-3.5 w-3.5 text-[#8cc2ff]" />
            <span>Oficina de Vigilancia · Modo Espectador</span>
          </div>

          <div className="fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3">
            <button
              type="button"
              onClick={() => onToggleMonitor(true)}
              className="inline-flex h-11 items-center gap-2 rounded-xl border-2 border-[#4da3ff]/70 px-5 text-sm font-bold text-white shadow-xl transition-colors hover:bg-[#163152]"
              style={{ backgroundColor: 'rgba(10, 22, 38, 0.94)' }}
            >
              <Monitor className="h-4 w-4 text-[#6db3ff]" />
              Abrir Monitor (TAB)
            </button>
          </div>
        </>
      )}

      {/* LIVE CCTV SURVEILLANCE MONITOR OVERLAY (REAL 3D BACKROOMS CAMERA FEED) */}
      {!menuOpen && hud.spectatorMode && hud.monitorOpen && (
        <div className="pointer-events-none fixed inset-0 z-20">
          {/* Subtle CRT Scanlines & Edge Vignette */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.16) 0px, rgba(0, 0, 0, 0.16) 1px, transparent 1px, transparent 3px)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              boxShadow: 'inset 0 0 90px rgba(0, 0, 0, 0.78)',
              border: '3px solid rgba(110, 145, 175, 0.35)',
            }}
          />

          {/* Top CCTV Bar */}
          <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex items-center gap-3 rounded-lg border border-white/20 px-3.5 py-2"
              style={{ backgroundColor: 'rgba(8, 12, 16, 0.88)' }}
            >
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-bold text-[#ff4d4d]">
                <span className="h-2 w-2 rounded-full bg-[#ff4d4d]" aria-hidden="true" />
                REC
              </span>
              <span className="h-4 w-px bg-white/20" aria-hidden="true" />
              <span className="font-mono-tabular text-sm font-bold text-white">
                {hud.activeCameraLabel}
              </span>
              <span className="text-xs text-white/75">{hud.activeCameraZone}</span>
            </div>

            <div className="flex items-center gap-2">
              {isPlaying && (
                <div
                  className="rounded-lg border border-white/20 px-3 py-1.5 font-mono-tabular text-sm font-bold text-white"
                  style={{ backgroundColor: 'rgba(8, 12, 16, 0.88)' }}
                >
                  {formatTimer(hud.huntRemainingSec)}
                </div>
              )}
              <div
                className="flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 font-mono-tabular text-xs text-white/90"
                style={{ backgroundColor: 'rgba(8, 12, 16, 0.88)' }}
              >
                <Users className="h-3.5 w-3.5 text-[#7cc0ff]" />
                En cámara: {hud.survivorsVisibleOnCam} · Vivos: {aliveSurvivors}/{totalSurvivors}
              </div>
            </div>
          </div>

          {/* REAL FRUSTUM MONSTER DETECTION ALERT */}
          {hud.monsterVisibleOnCam && (
            <div
              className="fixed top-20 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-lg border-2 border-[#ff3d3d] px-4 py-1.5 text-sm font-extrabold tracking-wide text-[#ff5c5c] shadow-lg"
              style={{ backgroundColor: 'rgba(32, 4, 4, 0.92)' }}
            >
              <AlertTriangle className="h-4 w-4 text-[#ff4d4d]" />
              ¡MONSTRUO DETECTADO!
            </div>
          )}

          {/* Bottom Camera Switcher Controls */}
          <div className="pointer-events-auto fixed bottom-5 left-1/2 flex w-[min(900px,96vw)] -translate-x-1/2 flex-col items-center gap-2.5">
            <div
              className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/20 px-3 py-2"
              style={{ backgroundColor: 'rgba(8, 12, 16, 0.92)' }}
            >
              <button
                type="button"
                onClick={onPrevCamera}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/8 text-white hover:bg-white/18"
                aria-label="Cámara anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {Array.from({ length: hud.cameraCount }, (_, idx) => {
                const active = idx === hud.activeCameraIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectCamera(idx)}
                    className={`h-8 rounded-lg border px-3 font-mono-tabular text-xs font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[#6db3ff] bg-[#1e4a7a] text-white'
                        : 'border-white/15 bg-white/6 text-white/75 hover:bg-white/14 hover:text-white'
                    }`}
                  >
                    CAM {String(idx + 1).padStart(2, '0')}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={onNextCamera}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/8 text-white hover:bg-white/18"
                aria-label="Siguiente cámara"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <span className="mx-1 h-5 w-px bg-white/15" aria-hidden="true" />

              <button
                type="button"
                onClick={() => onToggleMonitor(false)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ff7070]/50 bg-[#401414] px-3 text-xs font-semibold text-[#ffd1d1] hover:bg-[#571c1c] whitespace-nowrap"
              >
                <MonitorOff className="h-3.5 w-3.5" />
                Cerrar Monitor (TAB)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT ROUND RESULT OVERLAY */}
      {isEnded && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center p-4 hunt-overlay-fade"
          style={{ backgroundColor: 'rgba(8, 10, 14, 0.72)' }}
        >
          <div
            className="w-[min(500px,92vw)] rounded-2xl border-2 px-7 py-7 text-center shadow-2xl"
            style={{
              backgroundColor: winnerIsMonster ? 'rgba(26, 8, 8, 0.95)' : 'rgba(8, 18, 32, 0.95)',
              borderColor: winnerIsMonster ? 'rgba(229, 62, 62, 0.75)' : 'rgba(72, 155, 255, 0.75)',
            }}
          >
            <div
              className="text-xs font-bold tracking-widest uppercase"
              style={{ color: playerWon ? '#7bf06b' : '#ff7b7b' }}
            >
              {playerWon ? 'VICTORIA' : 'DERROTA'}
            </div>

            <h2
              className="mt-2 font-display text-3xl font-extrabold tracking-tight"
              style={{ color: winnerIsMonster ? '#ff4a4a' : '#58abff' }}
            >
              {winnerIsMonster ? '¡GANA EL MONSTRUO!' : '¡GANAN LOS SUPERVIVIENTES!'}
            </h2>

            <p className="mt-2.5 text-sm text-white/80">
              {winnerIsMonster
                ? `${hunt.monsterName ?? 'El monstruo'} eliminó a todos los supervivientes.`
                : `Sobrevivieron ${aliveSurvivors} de ${totalSurvivors} jugadores al final de los 3 minutos.`}
            </p>

            <div className="mt-5 flex flex-col items-center gap-3">
              {nextRoundSec !== null && (
                <div className="font-mono-tabular text-xs font-medium text-white/75">
                  Preparando la siguiente ronda en {nextRoundSec}s…
                </div>
              )}

              <button
                type="button"
                onClick={onStartMonsterHunt}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/18"
              >
                <Skull className="h-3.5 w-3.5 text-[#ff5a5a]" />
                Reiniciar ronda ahora
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
