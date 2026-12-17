import React, { useId } from 'react';

interface NexusLogoProps {
  size?: number;
  className?: string;
  showWordmark?: boolean;
  subtitle?: string;
  wordmarkClassName?: string;
}

export const NexusLogo: React.FC<NexusLogoProps> = ({
  size = 28,
  className = '',
  showWordmark = false,
  subtitle,
  wordmarkClassName = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `nxBg-${uid}`;
  const accentId = `nxAccent-${uid}`;
  const shieldId = `nxShield-${uid}`;

  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${showWordmark ? '' : className}`}
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F1B33" />
          <stop offset="100%" stopColor="#070D1A" />
        </linearGradient>
        <linearGradient id={accentId} x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="48%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#7C3AED" />
        </linearGradient>
        <linearGradient id={shieldId} x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.22" />
        </linearGradient>
      </defs>
      <rect
        x="2.5"
        y="2.5"
        width="59"
        height="59"
        rx="13.5"
        fill={`url(#${bgId})`}
        stroke={`url(#${accentId})`}
        strokeWidth="2.5"
      />
      <path
        d="M32 11.25L49 19.5V33.5C49 43.25 41.5 50.75 32 53.25C22.5 50.75 15 43.25 15 33.5V19.5L32 11.25Z"
        fill={`url(#${shieldId})`}
        stroke={`url(#${accentId})`}
        strokeWidth="2.75"
        strokeLinejoin="round"
      />
      <path
        d="M24 40.75V23.25L40 40.75V23.25"
        stroke="#FFFFFF"
        strokeWidth="4.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="23.25" r="2.5" fill="#38BDF8" />
      <circle cx="40" cy="40.75" r="2.5" fill="#A78BFA" />
    </svg>
  );

  if (!showWordmark) {
    return mark;
  }

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      {mark}
      <div className="min-w-0">
        <div
          className={`font-display text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate ${wordmarkClassName}`}
        >
          NEXUS AI GATEWAY
        </div>
        {subtitle ? (
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
            {subtitle}
          </div>
        ) : null}
      </div>
    </div>
  );
};
