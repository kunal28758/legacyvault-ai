import { Fingerprint, Lock, ShieldCheck, Sparkles } from "lucide-react";

const ORBIT_BADGES = [
  { icon: Lock, label: "AES-256-GCM", position: "top-4 left-2 sm:left-4", delay: "0s" },
  { icon: Fingerprint, label: "2FA Ready", position: "top-14 right-0 sm:right-2", delay: "1.2s" },
  {
    icon: ShieldCheck,
    label: "Row-Level RLS",
    position: "bottom-12 left-0 sm:left-2",
    delay: "2.4s",
  },
  {
    icon: Sparkles,
    label: "User-Confirmed AI",
    position: "bottom-4 right-2 sm:right-4",
    delay: "3.6s",
  },
];

/**
 * Pure CSS/SVG 3D Armored Emerald Vault emblem for Sign-In / Sign-Up pages.
 * Zero WebGL/Three.js overhead — 60/120fps compositor-threaded transforms only.
 */
export function AuthVault3D() {
  return (
    <div className="relative mx-auto flex aspect-square w-full max-w-[19rem] items-center justify-center select-none">
      {/* Deep ambient emerald + sapphire pool */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-4 rounded-full"
        style={{
          backgroundImage:
            "radial-gradient(circle, color-mix(in oklch, var(--success) 26%, transparent) 0%, color-mix(in oklch, var(--brand-blue) 18%, transparent) 46%, transparent 72%)",
        }}
      />

      {/* Orbiting dashed SVG rings */}
      <svg
        viewBox="0 0 320 320"
        aria-hidden
        className="relative size-full overflow-visible drop-shadow-[0_14px_34px_rgba(20,211,143,0.18)]"
      >
        <defs>
          <linearGradient id="lv-auth-ring-em" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--success)" />
            <stop offset="50%" stopColor="var(--brand-cyan)" />
            <stop offset="100%" stopColor="var(--brand-blue)" />
          </linearGradient>
          <radialGradient id="lv-auth-core" cx="40%" cy="32%" r="70%">
            <stop offset="0%" stopColor="color-mix(in oklch, var(--success) 38%, var(--card))" />
            <stop offset="55%" stopColor="color-mix(in oklch, var(--card) 92%, black)" />
            <stop offset="100%" stopColor="color-mix(in oklch, var(--brand-blue) 14%, black)" />
          </radialGradient>
        </defs>

        <circle
          cx="160"
          cy="160"
          r="146"
          fill="none"
          stroke="url(#lv-auth-ring-em)"
          strokeOpacity="0.32"
          strokeWidth="1.5"
          strokeDasharray="10 14"
          className="animate-spin-slow"
        />
        <circle
          cx="160"
          cy="160"
          r="118"
          fill="none"
          stroke="var(--success)"
          strokeOpacity="0.42"
          strokeWidth="1.5"
          strokeDasharray="48 18 6 18"
          className="animate-spin-slow-reverse"
        />
        <circle
          cx="160"
          cy="160"
          r="92"
          fill="none"
          stroke="var(--brand-blue)"
          strokeOpacity="0.28"
          strokeWidth="1.25"
        />

        {/* Core medallion */}
        <circle
          cx="160"
          cy="160"
          r="66"
          fill="url(#lv-auth-core)"
          stroke="url(#lv-auth-ring-em)"
          strokeWidth="2"
        />

        {/* Armored shield & emerald verified check */}
        <g transform="translate(132 131)" className="animate-shield-glow">
          <path
            d="M28 4 8 12v14c0 12.5 8.5 23.4 20 27 11.5-3.6 20-14.5 20-27V12L28 4Z"
            fill="color-mix(in oklch, var(--success) 14%, transparent)"
            stroke="url(#lv-auth-ring-em)"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="m19 28 6.5 6.5 13-13.5"
            fill="none"
            stroke="var(--success)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>

      {/* Floating glass security badges */}
      {ORBIT_BADGES.map(({ icon: Icon, label, position, delay }) => (
        <span
          key={label}
          style={{ animationDelay: delay }}
          className={`absolute ${position} inline-flex animate-subtle-float items-center gap-1.5 rounded-full border border-success/30 bg-card/85 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-[0_10px_24px_-12px_rgba(20,211,143,0.45)] backdrop-blur-md`}
        >
          <Icon className="size-3.5 text-success" aria-hidden />
          {label}
        </span>
      ))}
    </div>
  );
}
