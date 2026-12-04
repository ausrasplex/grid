"use client";

// A virtual card: Grid's own drawing of a ticket or licence, filled in from
// the Wallet, like a bank app shows a card. Vector (SVG), so it's sharp at
// any size, from the list thumbnail to full width on a tablet.
//
// Shown when a ticket has no photo of its front (WalletCard shows the photo
// when there is one). Faces (card-faces.ts picks one):
//   esv-electrical   Energy Safe Victoria electrician's licence or REC: navy and
//                    electric blue with an AC wave, a hi-vis grade badge ("A").
//   worksafe-vic     WorkSafe Victoria: White Card (light, hazard stripe) and
//                    High risk work licence (graphite, hazard stripe, reflective tape).
//   generic          Grid's plain card for everything else: graphite, a faint grid,
//                    a hi-vis stripe, the ticket's own title and issuer.
//
// They're not copies of the real cards (no logos, crests or holograms) and
// each is marked "Grid Wallet copy". The card photos are still the proof.

import { useId } from "react";
import { cn } from "@grid/ui";
import { cardDate, cardHeading, fitOnCard, groupedNumber, licenceGrade, type CardFaceId } from "../card-faces";
import type { TicketStatus } from "../types";

/** What goes on the card. */
export interface VirtualCardDetails {
  type: string;
  /** The ticket's title ("Driver's licence"), used by Grid's plain card. */
  title: string;
  /** Who issued it, as typed. */
  issuer: string | null;
  /** Class or details, e.g. "A-grade" or "Forklift (LF), EWP (WP)". */
  name: string;
  number: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: TicketStatus;
  /** The card holder: the person whose Wallet it is. */
  holder: string;
}

/** The card's size: 85.6 × 54 mm, the size of every bank card and licence, ×10. */
const WIDTH = 856;
const HEIGHT = 540;
const CORNER = 34;

const STATUS_PILL: Partial<Record<TicketStatus, { label: string; fill: string }>> = {
  expired: { label: "EXPIRED", fill: "#D92D20" },
  soon: { label: "EXPIRING SOON", fill: "#F79009" },
};

export function VirtualCard({ face, details, small = false, className }: { face: CardFaceId; details: VirtualCardDetails; small?: boolean; className?: string }) {
  const idPrefix = useId().replace(/:/g, "");
  const heading = face === "generic" ? cardHeading("generic", details.title) : cardHeading(details.type);
  const expired = details.status === "expired";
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
      </defs>
      <g clipPath={`url(#${idPrefix}-shape)`}>
        {face === "esv-electrical" ? (
          <EsvElectricalFace idPrefix={idPrefix} details={details} heading={heading} small={small} />
        ) : face === "worksafe-vic" ? (
          <WorkSafeVicFace idPrefix={idPrefix} details={details} heading={heading} small={small} />
        ) : (
          <GenericFace idPrefix={idPrefix} details={details} heading={heading} small={small} />
        )}
      </g>
    </svg>
  );
}

interface FaceProps {
  idPrefix: string;
  details: VirtualCardDetails;
  heading: string;
  /** The list thumbnail: only the big things, the small print would be a blur. */
  small: boolean;
}

/** A small label over a value, e.g. "EXPIRES" over "12/28". */
function LabelledValue({ x, y, label, value, colour, labelColour, size = 30, anchor = "start" }: { x: number; y: number; label: string; value: string; colour: string; labelColour: string; size?: number; anchor?: "start" | "end" }) {
  return (
    <g>
      <text x={x} y={y} fontSize={15} fontWeight={600} letterSpacing={2.5} fill={labelColour} textAnchor={anchor}>
        {label}
      </text>
      <text x={x} y={y + size + 6} fontSize={size} fontWeight={600} fill={colour} textAnchor={anchor} style={{ fontVariantNumeric: "tabular-nums" }}>
        {value}
      </text>
    </g>
  );
}

/** "EXPIRED" or "EXPIRING SOON", top right under the badge. */
function StatusPill({ status, x, y }: { status: TicketStatus; x: number; y: number }) {
  const pill = STATUS_PILL[status];
  if (!pill) return null;
  const width = pill.label.length * 13 + 36;
  return (
    <g>
      <rect x={x - width} y={y} width={width} height={36} rx={18} fill={pill.fill} />
      <text x={x - width / 2} y={y + 25} fontSize={17} fontWeight={700} letterSpacing={2} fill="#FFFFFF" textAnchor="middle">
        {pill.label}
      </text>
    </g>
  );
}

/** The small "Grid Wallet copy" mark, so the drawing is never taken for the real card. */
function WalletMark({ colour }: { colour: string }) {
  return (
    <text x={WIDTH - 40} y={HEIGHT - 22} fontSize={14} fontWeight={600} letterSpacing={2} fill={colour} textAnchor="end">
      GRID WALLET COPY
    </text>
  );
}

/** A lightning bolt, centred on (x, y), "size" tall. */
function Bolt({ x, y, size, fill }: { x: number; y: number; size: number; fill: string }) {
  const scale = size / 100;
  return <path transform={`translate(${x - 31 * scale} ${y - 50 * scale}) scale(${scale})`} d="M38 0 L0 58 L28 58 L20 100 L62 38 L34 38 L44 0 Z" fill={fill} />;
}

// ─── Energy Safe Victoria: electrician's licence and REC ───────────────

function EsvElectricalFace({ idPrefix, details, heading, small }: FaceProps) {
  const grade = details.type === "electrical-licence" ? licenceGrade(details.name) : null;
  const classLine = !grade && details.name ? fitOnCard(details.name, 34) : details.type === "electrical-contractor" ? "REGISTERED" : null;
  const white = "#FFFFFF";
  const soft = "rgba(255,255,255,0.62)";
  const hiVis = "#F5C400";
  // An AC wave across the card, three times, fading out.
  const wave = (offset: number) => {
    let path = `M -20 ${300 + offset}`;
    for (let step = 0; step < 6; step += 1) {
      const startX = -20 + step * 160;
      path += ` C ${startX + 53} ${220 + offset}, ${startX + 107} ${220 + offset}, ${startX + 160} ${300 + offset}`;
      path += ` S ${startX + 267} ${380 + offset}, ${startX + 320} ${300 + offset}`;
    }
    return path;
  };
  return (
    <>
      <defs>
        <linearGradient id={`${idPrefix}-esv-background`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#081A33" />
          <stop offset="0.55" stopColor="#0F3B78" />
          <stop offset="1" stopColor="#1C6FD6" />
        </linearGradient>
        <radialGradient id={`${idPrefix}-esv-glow`} cx="0.85" cy="0.15" r="0.6">
          <stop offset="0" stopColor="#5FB4FF" stopOpacity="0.45" />
          <stop offset="1" stopColor="#5FB4FF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={WIDTH} height={HEIGHT} fill={`url(#${idPrefix}-esv-background)`} />
      <rect width={WIDTH} height={HEIGHT} fill={`url(#${idPrefix}-esv-glow)`} />
      {[0, 26, 52].map((offset, index) => (
        <path key={offset} d={wave(offset)} fill="none" stroke="#8CC8FF" strokeWidth={3} opacity={0.22 - index * 0.06} />
      ))}
      {/* A big faint bolt behind everything */}
      <g opacity={0.07}>
        <Bolt x={640} y={330} size={360} fill="#FFFFFF" />
      </g>

      {/* Who issued it and what it is */}
      <text x={56} y={78} fontSize={20} fontWeight={700} letterSpacing={4} fill={soft}>
        ENERGY SAFE VICTORIA
      </text>
      <text x={56} y={small ? 150 : 128} fontSize={small ? 50 : 40} fontWeight={800} fill={white}>
        {fitOnCard(heading, grade ? 26 : 30)}
      </text>
      {classLine && !small && (
        <text x={56} y={170} fontSize={26} fontWeight={600} fill={hiVis}>
          {classLine}
        </text>
      )}

      {/* The grade badge, hi-vis like the van's sticker */}
      <circle cx={WIDTH - 110} cy={110} r={64} fill={hiVis} />
      <circle cx={WIDTH - 110} cy={110} r={64} fill="none" stroke="#081A33" strokeOpacity={0.25} strokeWidth={6} />
      {grade ? (
        <>
          <text x={WIDTH - 110} y={grade.length > 1 ? 126 : 134} fontSize={74} fontWeight={900} fill="#081A33" textAnchor="middle">
            {grade}
          </text>
          <text x={WIDTH - 110} y={160} fontSize={14} fontWeight={800} letterSpacing={3} fill="#081A33" textAnchor="middle">
            GRADE
          </text>
        </>
      ) : (
        <Bolt x={WIDTH - 110} y={110} size={78} fill="#081A33" />
      )}
      {!small && <StatusPill status={details.status} x={WIDTH - 46} y={194} />}

      {/* The number, large, like a bank card */}
      {details.number && (
        <g>
          {!small && (
            <text x={56} y={268} fontSize={15} fontWeight={600} letterSpacing={2.5} fill={soft}>
              {details.type === "electrical-contractor" ? "REC NUMBER" : "LICENCE NUMBER"}
            </text>
          )}
          <text x={56} y={small ? 330 : 318} fontSize={small ? 56 : 46} fontWeight={600} letterSpacing={4} fill={white} style={{ fontVariantNumeric: "tabular-nums" }}>
            {fitOnCard(groupedNumber(details.number), 24)}
          </text>
        </g>
      )}

      {/* Holder and dates along the bottom */}
      {small ? (
        <text x={56} y={466} fontSize={42} fontWeight={600} fill={white}>
          {fitOnCard(details.holder.toUpperCase(), 22)}
        </text>
      ) : (
        <>
          <LabelledValue x={56} y={420} label="HOLDER" value={fitOnCard(details.holder.toUpperCase(), details.issuedOn ? 18 : 26)} colour={white} labelColour={soft} />
          {details.issuedOn && <LabelledValue x={WIDTH - 230} y={420} label="ISSUED" value={cardDate(details.issuedOn) ?? ""} colour={white} labelColour={soft} anchor="end" />}
          <LabelledValue x={WIDTH - 56} y={420} label="EXPIRES" value={cardDate(details.expiresOn) ?? "NONE"} colour={white} labelColour={soft} anchor="end" />
          <WalletMark colour="rgba(255,255,255,0.4)" />
        </>
      )}
    </>
  );
}

// ─── WorkSafe Victoria: White Card and High risk work licence ──────────

function WorkSafeVicFace({ idPrefix, details, heading, small }: FaceProps) {
  const whiteCard = details.type === "white-card";
  const ink = whiteCard ? "#14171C" : "#FFFFFF";
  const soft = whiteCard ? "rgba(20,23,28,0.58)" : "rgba(255,255,255,0.6)";
  const hiVis = "#FFC20E";
  const classLine = details.name ? fitOnCard(details.name, 40) : null;
  return (
    <>
      <defs>
        {/* Hazard stripe: yellow and black at 45° */}
        <pattern id={`${idPrefix}-hazard`} width={44} height={44} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={44} height={44} fill="#14171C" />
          <rect width={22} height={44} fill={hiVis} />
        </pattern>
        <linearGradient id={`${idPrefix}-worksafe-background`} x1="0" y1="0" x2="1" y2="1">
          {whiteCard ? (
            <>
              <stop offset="0" stopColor="#FFFFFF" />
              <stop offset="1" stopColor="#E9EBEE" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#2A2F37" />
              <stop offset="1" stopColor="#12151A" />
            </>
          )}
        </linearGradient>
        {/* Reflective tape: a silver sheen */}
        <linearGradient id={`${idPrefix}-tape`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#AEB4BC" />
          <stop offset="0.45" stopColor="#F2F4F7" />
          <stop offset="1" stopColor="#AEB4BC" />
        </linearGradient>
      </defs>
      <rect width={WIDTH} height={HEIGHT} fill={`url(#${idPrefix}-worksafe-background)`} />

      {/* Hazard stripe down the left edge */}
      <rect x={0} y={0} width={34} height={HEIGHT} fill={`url(#${idPrefix}-hazard)`} />

      {/* Hi-vis band with reflective tape across the bottom (High risk work only) */}
      {!whiteCard && (
        <g>
          <rect x={34} y={HEIGHT - 150} width={WIDTH} height={150} fill={hiVis} opacity={0.12} />
          <rect x={34} y={HEIGHT - 150} width={WIDTH} height={10} fill={`url(#${idPrefix}-tape)`} opacity={0.7} />
        </g>
      )}

      {/* A hard hat outline, top right */}
      <g transform={`translate(${WIDTH - 178} 44)`} opacity={whiteCard ? 1 : 0.95}>
        <circle cx={62} cy={62} r={62} fill={hiVis} />
        <path d="M24 78 Q24 34 62 32 Q100 34 100 78 Z" fill="#14171C" />
        <rect x={16} y={76} width={92} height={12} rx={6} fill="#14171C" />
        <rect x={58} y={32} width={8} height={30} rx={4} fill={hiVis} />
      </g>

      <text x={74} y={80} fontSize={20} fontWeight={700} letterSpacing={4} fill={soft}>
        WORKSAFE VICTORIA
      </text>
      <text x={74} y={small ? 152 : 130} fontSize={small ? 50 : 40} fontWeight={800} fill={ink}>
        {fitOnCard(heading, 26)}
      </text>
      {!small && (
        <text x={74} y={170} fontSize={24} fontWeight={600} fill={whiteCard ? "#B07A00" : hiVis}>
          {whiteCard ? "WHITE CARD" : classLine ?? ""}
        </text>
      )}
      {!small && <StatusPill status={details.status} x={WIDTH - 46} y={194} />}

      {details.number && (
        <g>
          {!small && (
            <text x={74} y={268} fontSize={15} fontWeight={600} letterSpacing={2.5} fill={soft}>
              {whiteCard ? "CARD NUMBER" : "LICENCE NUMBER"}
            </text>
          )}
          <text x={74} y={small ? 330 : 318} fontSize={small ? 56 : 46} fontWeight={600} letterSpacing={4} fill={ink} style={{ fontVariantNumeric: "tabular-nums" }}>
            {fitOnCard(groupedNumber(details.number), 24)}
          </text>
        </g>
      )}

      {small ? (
        <text x={74} y={466} fontSize={42} fontWeight={600} fill={ink}>
          {fitOnCard(details.holder.toUpperCase(), 22)}
        </text>
      ) : (
        <>
          <LabelledValue x={74} y={420} label="HOLDER" value={fitOnCard(details.holder.toUpperCase(), details.issuedOn ? 18 : 26)} colour={ink} labelColour={soft} />
          {details.issuedOn && <LabelledValue x={WIDTH - 230} y={420} label="ISSUED" value={cardDate(details.issuedOn) ?? ""} colour={ink} labelColour={soft} anchor="end" />}
          <LabelledValue x={WIDTH - 56} y={420} label="EXPIRES" value={cardDate(details.expiresOn) ?? "NONE"} colour={ink} labelColour={soft} anchor="end" />
          <WalletMark colour={whiteCard ? "rgba(20,23,28,0.35)" : "rgba(255,255,255,0.4)"} />
        </>
      )}
    </>
  );
}

// ─── Grid's plain card: everything without a face of its own ───────────

function GenericFace({ idPrefix, details, heading, small }: FaceProps) {
  const white = "#FFFFFF";
  const soft = "rgba(255,255,255,0.6)";
  const hiVis = "#FFC20E";
  const issuer = details.issuer?.trim() ? fitOnCard(details.issuer.toUpperCase(), 34) : null;
  const classLine = details.type !== "other" && details.name ? fitOnCard(details.name, 40) : null;
  return (
    <>
      <defs>
        <linearGradient id={`${idPrefix}-generic-background`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2B3038" />
          <stop offset="1" stopColor="#111317" />
        </linearGradient>
        {/* A faint grid, for Grid */}
        <pattern id={`${idPrefix}-grid`} width={48} height={48} patternUnits="userSpaceOnUse">
          <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#FFFFFF" strokeWidth={1.5} opacity={0.06} />
        </pattern>
      </defs>
      <rect width={WIDTH} height={HEIGHT} fill={`url(#${idPrefix}-generic-background)`} />
      <rect width={WIDTH} height={HEIGHT} fill={`url(#${idPrefix}-grid)`} />
      {/* Hi-vis stripe across the top */}
      <rect x={0} y={0} width={WIDTH} height={14} fill={hiVis} />

      {/* An ID card mark, top right */}
      <g transform={`translate(${WIDTH - 172} 46)`}>
        <circle cx={62} cy={62} r={62} fill={hiVis} />
        <rect x={22} y={34} width={80} height={56} rx={9} fill="#14171C" />
        <circle cx={44} cy={58} r={10} fill={hiVis} />
        <path d="M30 80 Q44 64 58 80 Z" fill={hiVis} />
        <rect x={64} y={50} width={28} height={6} rx={3} fill={hiVis} />
        <rect x={64} y={64} width={20} height={6} rx={3} fill={hiVis} />
      </g>

      {issuer && (
        <text x={56} y={80} fontSize={20} fontWeight={700} letterSpacing={4} fill={soft}>
          {issuer}
        </text>
      )}
      <text x={56} y={small ? 152 : 130} fontSize={small ? 50 : 40} fontWeight={800} fill={white}>
        {fitOnCard(heading, 26)}
      </text>
      {classLine && !small && (
        <text x={56} y={170} fontSize={24} fontWeight={600} fill={hiVis}>
          {classLine}
        </text>
      )}
      {!small && <StatusPill status={details.status} x={WIDTH - 46} y={194} />}

      {details.number && (
        <g>
          {!small && (
            <text x={56} y={268} fontSize={15} fontWeight={600} letterSpacing={2.5} fill={soft}>
              NUMBER
            </text>
          )}
          <text x={56} y={small ? 330 : 318} fontSize={small ? 56 : 46} fontWeight={600} letterSpacing={4} fill={white} style={{ fontVariantNumeric: "tabular-nums" }}>
            {fitOnCard(groupedNumber(details.number), 24)}
          </text>
        </g>
      )}

      {small ? (
        <text x={56} y={466} fontSize={42} fontWeight={600} fill={white}>
          {fitOnCard(details.holder.toUpperCase(), 22)}
        </text>
      ) : (
        <>
          <LabelledValue x={56} y={420} label="HOLDER" value={fitOnCard(details.holder.toUpperCase(), details.issuedOn ? 18 : 26)} colour={white} labelColour={soft} />
          {details.issuedOn && <LabelledValue x={WIDTH - 230} y={420} label="ISSUED" value={cardDate(details.issuedOn) ?? ""} colour={white} labelColour={soft} anchor="end" />}
          <LabelledValue x={WIDTH - 56} y={420} label="EXPIRES" value={cardDate(details.expiresOn) ?? "NONE"} colour={white} labelColour={soft} anchor="end" />
          <WalletMark colour="rgba(255,255,255,0.4)" />
        </>
      )}
    </>
  );
}
