import { useEffect, useState } from 'react';

interface LoadingScreenProps {
  progress: number;
  label: string;
  ready: boolean;
}

/**
 * Startup loading screen featuring the leaf-green GILLA gorilla character
 * side-by-side with the bold GILLA title and a smooth loading progress bar.
 */
export function LoadingScreen({ progress, label, ready }: LoadingScreenProps) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [unmounted, setUnmounted] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setMinElapsed(true), 1250);
    return () => window.clearTimeout(t);
  }, []);

  const done = ready && minElapsed && progress >= 99;

  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setUnmounted(true), 520);
    return () => window.clearTimeout(t);
  }, [done]);

  if (unmounted) return null;

  const pct = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#101812] text-white transition-opacity duration-500 ${
        done ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      aria-live="polite"
    >
      <style>{`
        @keyframes gilla-arm-l {
          0%, 100% { transform: rotate(-10deg) translateY(0px); }
          50% { transform: rotate(16deg) translateY(-6px); }
        }
        @keyframes gilla-arm-r {
          0%, 100% { transform: rotate(12deg) translateY(-4px); }
          50% { transform: rotate(-14deg) translateY(2px); }
        }
        @keyframes gilla-bob {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
        @keyframes gilla-blink {
          0%, 44%, 48%, 100% { transform: scaleY(1); }
          46% { transform: scaleY(0.1); }
        }
        .gilla-bob {
          animation: gilla-bob 2.2s ease-in-out infinite;
        }
        .gilla-arm-l {
          transform-origin: 58px 118px;
          animation: gilla-arm-l 1.7s ease-in-out infinite;
        }
        .gilla-arm-r {
          transform-origin: 142px 118px;
          animation: gilla-arm-r 1.7s ease-in-out infinite;
        }
        .gilla-eye {
          transform-origin: center 79px;
          animation: gilla-blink 3.8s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .gilla-bob, .gilla-arm-l, .gilla-arm-r, .gilla-eye {
            animation: none !important;
          }
        }
      `}</style>

      <div className="flex flex-col items-center gap-8 px-6 sm:flex-row sm:gap-12">
        {/* Animated GILLA Monkey (leaf-green #3da828 fur, grey face/chest #b6bec4) */}
        <div className="gilla-bob relative flex h-56 w-56 items-center justify-center sm:h-64 sm:w-64">
          <svg
            viewBox="0 0 200 220"
            className="h-full w-full drop-shadow-[0_18px_28px_rgba(0,0,0,0.45)]"
            role="img"
            aria-label="Mono GILLA"
          >
            {/* Subtle ground shadow */}
            <ellipse cx="100" cy="204" rx="54" ry="10" fill="rgba(0,0,0,0.38)" />

            {/* Left Gorilla Arm (behind torso slight offset) */}
            <g className="gilla-arm-l">
              <path
                d="M58 112 C28 116 18 148 24 182 C27 195 45 196 52 184 C58 172 56 144 68 130 Z"
                fill="#359522"
                stroke="#1f5913"
                strokeWidth="4"
                strokeLinejoin="round"
              />
              {/* Knuckle hand */}
              <ellipse cx="38" cy="186" rx="16" ry="12" fill="#2d801c" stroke="#1f5913" strokeWidth="3.5" />
            </g>

            {/* Right Gorilla Arm */}
            <g className="gilla-arm-r">
              <path
                d="M142 112 C172 116 182 148 176 182 C173 195 155 196 148 184 C142 172 144 144 132 130 Z"
                fill="#359522"
                stroke="#1f5913"
                strokeWidth="4"
                strokeLinejoin="round"
              />
              <ellipse cx="162" cy="186" rx="16" ry="12" fill="#2d801c" stroke="#1f5913" strokeWidth="3.5" />
            </g>

            {/* Torso */}
            <path
              d="M56 112 C56 96 144 96 144 112 L150 176 C150 192 50 192 50 176 Z"
              fill="#3da828"
              stroke="#1f5913"
              strokeWidth="4.5"
              strokeLinejoin="round"
            />
            {/* Grey chest patch */}
            <ellipse cx="100" cy="148" rx="34" ry="30" fill="#b6bec4" />

            {/* Ears */}
            <circle cx="52" cy="78" r="16" fill="#3da828" stroke="#1f5913" strokeWidth="4" />
            <circle cx="52" cy="78" r="9" fill="#9ea7ae" />
            <circle cx="148" cy="78" r="16" fill="#3da828" stroke="#1f5913" strokeWidth="4" />
            <circle cx="148" cy="78" r="9" fill="#9ea7ae" />

            {/* Head */}
            <ellipse cx="100" cy="78" rx="48" ry="44" fill="#3da828" stroke="#1f5913" strokeWidth="4.5" />
            {/* Fur tuft on top */}
            <path
              d="M84 36 L94 22 L103 34 L112 24 L118 37"
              fill="#3da828"
              stroke="#1f5913"
              strokeWidth="3.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* Grey expressive face mask */}
            <path
              d="M66 74 C66 56 134 56 134 74 C138 98 124 112 100 112 C76 112 62 98 66 74 Z"
              fill="#b6bec4"
            />

            {/* Blinking Expressive Eyes */}
            <g className="gilla-eye">
              <circle cx="84" cy="78" r="9" fill="#ffffff" stroke="#1d2226" strokeWidth="2.5" />
              <circle cx="85" cy="79" r="4.5" fill="#111518" />
              <circle cx="86.5" cy="77" r="1.5" fill="#ffffff" />

              <circle cx="116" cy="78" r="9" fill="#ffffff" stroke="#1d2226" strokeWidth="2.5" />
              <circle cx="115" cy="79" r="4.5" fill="#111518" />
              <circle cx="113.5" cy="77" r="1.5" fill="#ffffff" />
            </g>

            {/* Nostrils & friendly smirk */}
            <circle cx="94" cy="92" r="2.2" fill="#4f565c" />
            <circle cx="106" cy="92" r="2.2" fill="#4f565c" />
            <path
              d="M88 100 Q100 108 112 100"
              fill="none"
              stroke="#33393e"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Side-by-side GILLA Title & Loading Bar */}
        <div className="flex w-full max-w-xs flex-col items-center text-center sm:w-80 sm:items-start sm:text-left">
          <h1
            className="text-6xl font-bold tracking-[0.06em] text-white sm:text-7xl"
            style={{ fontFamily: "'Outfit', sans-serif" }}
          >
            GILLA
          </h1>
          <p className="mt-1 text-sm font-medium tracking-[0.14em] text-[#7bf06b] uppercase">
            {label || 'Cargando…'}
          </p>

          {/* Smooth progress bar */}
          <div className="mt-6 h-3.5 w-full overflow-hidden rounded-full border border-white/15 bg-[#1b271e]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#3da828] to-[#7bf06b] transition-[width] duration-200 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>

          <div
            className="mt-2.5 flex w-full items-center justify-between text-xs text-white/60"
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            <span>CARGANDO</span>
            <span className="text-[#a8f09c]">{pct}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
