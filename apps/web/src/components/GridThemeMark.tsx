"use client";

// Grid's "G" in Grid's own colours (graphite, amber, hi-vis yellow and
// white), shown as the menu mark with the Grid or Grid light theme, or a theme
// started from them (AppShell's usesGridColours). The Soft themes and the
// installed app icon keep the navy G made from public/icon.png.
// Drawn by scripts/make-logo.py ("tight", "grid"); change it there first and
// copy the shapes across. The colours are the logo's own, not theme tokens.

import { useId } from "react";

const RING =
  "M 74.13 -67.12 A 100 100 0 1 0 100 0 L 59 0 A 59 59 0 1 1 41.18 -42.25 Q 47.12 -35.51 54.31 -40.92 L 72.68 -54.77 Q 79.86 -60.18 74.13 -67.12 Z";
const SWEEP_CUT =
  "M -102.86 61.80 L -85.72 51.50 Q -81.00 2.00 -56.71 -16.26 L -28.84 -8.27 L 28.69 8.77 L 56.42 17.25 Q 76.00 17.00 94.55 32.56 L 113.46 39.07 L 130 130 L -130 130 Z";
const BAR = "M 13.5 -16 H 98.71 A 100 100 0 0 1 98.54 17 H 13.5 A 16.5 16.5 0 0 1 13.5 -16 Z";

const COLOURS = { background: "#0c0d0f", top: "#dc9e12", sweep: "#f7d22a", bar: "#f2f2ef" };

export function GridThemeMark({ className }: { className?: string }) {
  // Each mark needs its own clip names: the shell draws several (phone, tablet, desktop) on one page.
  const uniqueId = useId().replace(/:/g, "");
  const sweepClip = `grid-mark-sweep-${uniqueId}`;
  const barClip = `grid-mark-bar-${uniqueId}`;
  return (
    <svg viewBox="-124 -124 248 248" width={36} height={36} aria-hidden="true" className={className}>
      <defs>
        <clipPath id={sweepClip}>
          <path d={SWEEP_CUT} />
        </clipPath>
        <clipPath id={barClip}>
          <rect x="20" y="-16" width="100" height="80" />
        </clipPath>
      </defs>
      <rect x="-124" y="-124" width="248" height="248" fill={COLOURS.background} />
      <path d={RING} fill={COLOURS.top} />
      <path d={RING} fill={COLOURS.bar} clipPath={`url(#${barClip})`} />
      <path d={RING} fill={COLOURS.sweep} clipPath={`url(#${sweepClip})`} />
      <path d={BAR} fill={COLOURS.bar} />
    </svg>
  );
}
