"use client";

// Grid's plain card: a ticket drawn as a card, filled in from the Wallet,
// like a bank app shows a card. Shown when a ticket has no photo of its
// front (WalletCard shows the photo when there is one). Vector (SVG), so it's
// sharp at any size, from the list thumbnail to full width on a tablet.
//
// The same design for every ticket (decided Dec 2026): graphite with a faint
// grid, a hi-vis stripe across the top, an ID card mark, and the issuer,
// title, class, number, holder and dates. Never a copy of the real card, and
// marked "Grid Wallet copy". The card photos are still the proof.

import { useId } from "react";
import { cn } from "@grid/ui";
import { cardDate, cardHeading, fitOnCard, groupedNumber } from "../card-words";
import type { TicketStatus } from "../types";

/** What goes on the card. */
export interface VirtualCardDetails {
  /** The ticket's title ("Electrical licence", or the name for Other). */
  title: string;
  /** Class or details, e.g. "A-grade". */
  name: string;
  /** Who issued it, as typed. */
  issuer: string | null;
  number: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: TicketStatus;
  /** The card holder: the person whose Wallet it is. */
  holder: string;
  /** For "Other", the name is the title, so it isn't shown twice. */
  type: string;
}

/** The card's size: 85.6 × 54 mm, the size of every bank card and licence, ×10. */
const WIDTH = 856;
const HEIGHT = 540;
const CORNER = 34;

const WHITE = "#FFFFFF";
const SOFT = "rgba(255,255,255,0.6)";
const HI_VIS = "#FFC20E";

const STATUS_PILL: Partial<Record<TicketStatus, { label: string; fill: string }>> = {
  expired: { label: "EXPIRED", fill: "#D92D20" },
  soon: { label: "EXPIRING SOON", fill: "#F79009" },
};

/** A small label over a value, e.g. "EXPIRES" over "12/28". */
function LabelledValue({ x, y, label, value, anchor = "start" }: { x: number; y: number; label: string; value: string; anchor?: "start" | "end" }) {
  return (
    <g>
      <text x={x} y={y} fontSize={15} fontWeight={600} letterSpacing={2.5} fill={SOFT} textAnchor={anchor}>
        {label}
      </text>
      <text x={x} y={y + 36} fontSize={30} fontWeight={600} fill={WHITE} textAnchor={anchor} style={{ fontVariantNumeric: "tabular-nums" }}>
        {value}
      </text>
    </g>
  );
}

/** "EXPIRED" or "EXPIRING SOON", top right under the mark. */
function StatusPill({ status }: { status: TicketStatus }) {
  const pill = STATUS_PILL[status];
  if (!pill) return null;
  const width = pill.label.length * 13 + 36;
  const right = WIDTH - 46;
  return (
    <g>
      <rect x={right - width} y={194} width={width} height={36} rx={18} fill={pill.fill} />
      <text x={right - width / 2} y={219} fontSize={17} fontWeight={700} letterSpacing={2} fill={WHITE} textAnchor="middle">
        {pill.label}
      </text>
    </g>
  );
}

export function VirtualCard({ details, small = false, className }: { details: VirtualCardDetails; small?: boolean; className?: string }) {
  const idPrefix = useId().replace(/:/g, "");
  const heading = cardHeading(details.title);
  const expired = details.status === "expired";
  const issuer = details.issuer?.trim() ? fitOnCard(details.issuer.toUpperCase(), 34) : null;
  const classLine = details.type !== "other" && details.name ? fitOnCard(details.name, 40) : null;
  const label = [heading, details.name, details.number ? `number ${details.number}` : null, details.expiresOn ? `expires ${details.expiresOn}` : "doesn't expire", expired ? "expired" : null]
    .filter(Boolean)
    .join(", ");

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
      className={cn("block h-auto w-full select-none drop-shadow-md", expired && "grayscale-[60%]", className)}
      style={{ fontFamily: "inherit" }}
    >
      <defs>
        <clipPath id={`${idPrefix}-shape`}>
          <rect width={WIDTH} height={HEIGHT} rx={CORNER} />
        </clipPath>
        <linearGradient id={`${idPrefix}-background`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2B3038" />
          <stop offset="1" stopColor="#111317" />
        </linearGradient>
        {/* A faint grid, for Grid */}
        <pattern id={`${idPrefix}-grid`} width={48} height={48} patternUnits="userSpaceOnUse">
          <path d="M 48 0 L 0 0 0 48" fill="none" stroke={WHITE} strokeWidth={1.5} opacity={0.06} />
        </pattern>
      </defs>
      <g clipPath={`url(#${idPrefix}-shape)`}>
        <rect width={WIDTH} height={HEIGHT} fill={`url(#${idPrefix}-background)`} />
        <rect width={WIDTH} height={HEIGHT} fill={`url(#${idPrefix}-grid)`} />
        {/* Hi-vis stripe across the top */}
        <rect x={0} y={0} width={WIDTH} height={14} fill={HI_VIS} />

        {/* An ID card mark, top right */}
        <g transform={`translate(${WIDTH - 172} 46)`}>
          <circle cx={62} cy={62} r={62} fill={HI_VIS} />
          <rect x={22} y={34} width={80} height={56} rx={9} fill="#14171C" />
          <circle cx={44} cy={58} r={10} fill={HI_VIS} />
          <path d="M30 80 Q44 64 58 80 Z" fill={HI_VIS} />
          <rect x={64} y={50} width={28} height={6} rx={3} fill={HI_VIS} />
          <rect x={64} y={64} width={20} height={6} rx={3} fill={HI_VIS} />
        </g>

        {issuer && (
          <text x={56} y={80} fontSize={20} fontWeight={700} letterSpacing={4} fill={SOFT}>
            {issuer}
          </text>
        )}
        <text x={56} y={small ? 152 : 130} fontSize={small ? 50 : 40} fontWeight={800} fill={WHITE}>
          {fitOnCard(heading, 26)}
        </text>
        {classLine && !small && (
          <text x={56} y={170} fontSize={24} fontWeight={600} fill={HI_VIS}>
            {classLine}
          </text>
        )}
        {!small && <StatusPill status={details.status} />}

        {details.number && (
          <g>
            {!small && (
              <text x={56} y={268} fontSize={15} fontWeight={600} letterSpacing={2.5} fill={SOFT}>
                NUMBER
              </text>
            )}
            <text x={56} y={small ? 330 : 318} fontSize={small ? 56 : 46} fontWeight={600} letterSpacing={4} fill={WHITE} style={{ fontVariantNumeric: "tabular-nums" }}>
              {fitOnCard(groupedNumber(details.number), 24)}
            </text>
          </g>
        )}

        {small ? (
          <text x={56} y={466} fontSize={42} fontWeight={600} fill={WHITE}>
            {fitOnCard(details.holder.toUpperCase(), 22)}
          </text>
        ) : (
          <>
            <LabelledValue x={56} y={420} label="HOLDER" value={fitOnCard(details.holder.toUpperCase(), details.issuedOn ? 18 : 26)} />
            {details.issuedOn && <LabelledValue x={WIDTH - 230} y={420} label="ISSUED" value={cardDate(details.issuedOn) ?? ""} anchor="end" />}
            <LabelledValue x={WIDTH - 56} y={420} label="EXPIRES" value={cardDate(details.expiresOn) ?? "NONE"} anchor="end" />
            {/* So the drawing is never taken for the real card */}
            <text x={WIDTH - 40} y={HEIGHT - 22} fontSize={14} fontWeight={600} letterSpacing={2} fill="rgba(255,255,255,0.4)" textAnchor="end">
              GRID WALLET COPY
            </text>
          </>
        )}
      </g>
    </svg>
  );
}
