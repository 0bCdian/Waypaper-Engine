import type { SVGProps } from "react";

const OUTLINE = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

const SOLID = { viewBox: "0 0 20 20", fill: "currentColor" } as const;

const ALERT_PATHS = {
  success: "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z",
  error: "M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z",
  warning:
    "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z",
  info: "M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
} as const;

export function AlertIcon({
  type,
  className,
  keepStroke = false,
}: {
  type: keyof typeof ALERT_PATHS;
  className: string;
  keepStroke?: boolean;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={keepStroke ? undefined : 2}
      aria-hidden
    >
      {/* a width on the path survives the neobrutalist rule that thickens every svg */}
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={keepStroke ? 2 : undefined}
        d={ALERT_PATHS[type]}
      />
    </svg>
  );
}

export function GearIcon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg {...OUTLINE} {...props}>
      {children}
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function PictureIcon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg {...OUTLINE} {...props}>
      {children}
      <path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  );
}

export function ChevronIcon({ className }: { className: string }) {
  return (
    <svg {...SOLID} className={className} aria-hidden>
      <path
        fillRule="evenodd"
        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function HomeIcon({ className }: { className: string }) {
  return (
    <svg {...SOLID} className={className} aria-hidden>
      <path
        fillRule="evenodd"
        d="M9.293 2.293a1 1 0 011.414 0l7 7A1 1 0 0117 11h-1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-3a1 1 0 00-1-1H9a1 1 0 00-1 1v3a1 1 0 01-1 1H5a1 1 0 01-1-1v-6H3a1 1 0 01-.707-1.707l7-7z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function FolderIcon({ className }: { className?: string }) {
  return (
    <svg {...SOLID} className={className}>
      <path d="M3.75 3A1.75 1.75 0 002 4.75v3.26a3.235 3.235 0 011.75-.51h12.5c.644 0 1.245.188 1.75.51V6.75A1.75 1.75 0 0016.25 5h-4.836a.25.25 0 01-.177-.073L9.823 3.513A1.75 1.75 0 008.586 3H3.75zM3.75 9A1.75 1.75 0 002 10.75v4.5c0 .966.784 1.75 1.75 1.75h12.5A1.75 1.75 0 0018 15.25v-4.5A1.75 1.75 0 0016.25 9H3.75z" />
    </svg>
  );
}

const ADD_CARD = { width: 64, height: 64, viewBox: "0 0 24 24", fill: "none" } as const;
const ADD_CARD_STROKE = {
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function AddImagesIcon() {
  return (
    <svg {...ADD_CARD} className="m-auto">
      <g {...ADD_CARD_STROKE} strokeWidth={0.792}>
        <path d="M13 4H8.8c-1.68 0-2.52 0-3.162.327a3 3 0 0 0-1.311 1.311C4 6.28 4 7.12 4 8.8v6.4c0 1.68 0 2.52.327 3.162a3 3 0 0 0 1.311 1.311C6.28 20 7.12 20 8.8 20h6.4c1.68 0 2.52 0 3.162-.327a3 3 0 0 0 1.311-1.311C20 17.72 20 16.88 20 15.2V11" />
        <path d="m4 16 4.293-4.293a1 1 0 0 1 1.414 0L13 15m0 0 2.793-2.793a1 1 0 0 1 1.414 0L20 15m-7 0 2.25 2.25" />
        <path d="M18.5 3v2.5m0 2.5V5.5m0 0H16m2.5 0H21" />
      </g>
    </svg>
  );
}

export function AddFoldersIcon() {
  return (
    <svg {...ADD_CARD}>
      <path
        {...ADD_CARD_STROKE}
        strokeWidth="1"
        d="M12 19H5C3.9 19 3 18.1 3 17V7C3 5.9 3.9 5 5 5H9.59C9.85 5 10.11 5.11 10.29 5.29L12 7H19C20.1 7 21 7.9 21 9V11"
      />
      <path {...ADD_CARD_STROKE} strokeWidth="1" d="M18 14V17M18 20V17M18 17H15M18 17H21" />
    </svg>
  );
}

export function AddVideosIcon() {
  return (
    <svg {...ADD_CARD} className="m-auto">
      <g {...ADD_CARD_STROKE} strokeWidth={1}>
        <rect x={2} y={6} width={14} height={12} rx={2} />
        <path d="M18 9v6l5-3-5-3z" />
      </g>
    </svg>
  );
}

export function AddWebWallpaperIcon() {
  return (
    <svg {...ADD_CARD} className="m-auto">
      <g {...ADD_CARD_STROKE} strokeWidth={1}>
        <circle cx={12} cy={12} r={9} />
        <ellipse cx={12} cy={12} rx={9} ry={3.5} />
        <path d="M12 3v18" />
      </g>
    </svg>
  );
}
