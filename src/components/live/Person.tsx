import type { RefObject } from "react";

/** An illustrated candidate, not a photo of anyone. The eyes follow `eyes`. */
export function Person({ eyes, head, className }: {
  eyes: RefObject<SVGGElement | null>;
  head: RefObject<SVGGElement | null>;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 640 480" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="lw-wall" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#f1ece3" /><stop offset="1" stopColor="#d9d1c5" /></linearGradient>
        <linearGradient id="lw-knit" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#33587a" /><stop offset="1" stopColor="#223d57" /></linearGradient>
        <radialGradient id="lw-skin" cx=".42" cy=".4" r=".7"><stop stopColor="#f6cba6" /><stop offset="1" stopColor="#dca078" /></radialGradient>
        <filter id="lw-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" /></filter>
      </defs>
      <rect width="640" height="480" fill="url(#lw-wall)" />
      <g filter="url(#lw-soft)">
        <path d="M0 122h196v10H0z" fill="#c9bba6" /><path d="M66 72h22v50H66z" fill="#b5493f" /><path d="M92 84h18v38H92z" fill="#8f7d68" /><path d="M114 66h20v56h-20z" fill="#5f8a74" />
        <ellipse cx="560" cy="286" rx="46" ry="66" fill="#6f9d73" /><path d="M532 346h58l-8 74h-42z" fill="#b9825d" />
      </g>
      <path d="M128 480c8-92 62-118 142-130h100c80 12 134 38 142 130z" fill="url(#lw-knit)" />
      <path d="M288 300h64v60l-32 26-32-26z" fill="#cf9570" />
      <path d="m272 350 48 44 48-44-14-8-34 34-34-34z" fill="#f3f1ec" />
      <g ref={head}>
        <ellipse cx="230" cy="230" rx="15" ry="25" fill="#dca078" /><ellipse cx="410" cy="230" rx="15" ry="25" fill="#dca078" />
        <path d="M230 206c0-74 36-104 90-104s90 30 90 104c0 82-40 134-90 134s-90-52-90-134z" fill="url(#lw-skin)" />
        <path d="M224 214c-12-96 40-136 104-132 64 2 100 44 88 132-8-40-22-60-58-66-48 4-88-8-108 20-14 14-20 30-26 46z" fill="#221712" />
        <path d="M260 190q20-12 42-3M338 187q22-9 42 3" stroke="#33231a" strokeWidth="7" strokeLinecap="round" fill="none" />
        <g className="lw-lids">
          <ellipse cx="282" cy="214" rx="17" ry="11" fill="#fff" /><ellipse cx="358" cy="214" rx="17" ry="11" fill="#fff" />
          <g ref={eyes}>
            <circle cx="282" cy="214" r="8.5" fill="#4a3122" /><circle cx="358" cy="214" r="8.5" fill="#4a3122" />
            <circle cx="285" cy="211" r="2.4" fill="#fff" /><circle cx="361" cy="211" r="2.4" fill="#fff" />
          </g>
        </g>
        <path d="M318 226q-8 26-12 34 14 8 28 0" stroke="#b9764f" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        <path d="M290 292q30 20 60 0" stroke="#a8503f" strokeWidth="5.5" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}
