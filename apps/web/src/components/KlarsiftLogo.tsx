import { useId } from "react";

interface KlarsiftLogoProps {
  size?: number;
  className?: string;
}

/**
 * Bespoke Klarsift brand mark:
 * A geometric "K" formed by a precision spine, an incoming alert-sift vector (sky),
 * and a verified reachable-signal beam (emerald) meeting at a focal node.
 */
export function KlarsiftLogo({ size = 32, className }: KlarsiftLogoProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `ks-bg-${uid}`;
  const spineId = `ks-spine-${uid}`;
  const beamId = `ks-beam-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#090d16" />
        </linearGradient>
        <linearGradient id={spineId} x1="10" y1="7" x2="10" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
        <linearGradient id={beamId} x1="13" y1="16" x2="23" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>

      {/* Rounded tile with subtle sky rim */}
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="8.25" fill={`url(#${bgId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="8.25"
        stroke="#38bdf8"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />

      {/* Subtle filtered-out noise dots (upper-right) */}
      <circle cx="23.5" cy="9.5" r="1.15" fill="#64748b" fillOpacity="0.75" />
      <circle cx="19.5" cy="8.5" r="0.95" fill="#64748b" fillOpacity="0.5" />

      {/* Left precision spine of "K" */}
      <path
        d="M10.25 8.25V23.75"
        stroke={`url(#${spineId})`}
        strokeWidth="3.1"
        strokeLinecap="round"
      />

      {/* Upper sift diagonal (incoming alerts narrowing into the focal node) */}
      <path
        d="M22.25 10.25L14.25 16"
        stroke="#7dd3fc"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Lower verified beam (emerald verified signal) */}
      <path
        d="M14.25 16L22.5 23.5"
        stroke={`url(#${beamId})`}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Focal verification node */}
      <circle cx="14.25" cy="16" r="2.25" fill="#34d399" />
    </svg>
  );
}
