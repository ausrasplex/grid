"use client";

// A ticket as a card in the Wallet. With a photo of its front, the photo is
// the card (cropped to card shape when it was added); tap it to turn it over
// to the back photo. Without one, Grid's drawn card (VirtualCard) fills in
// from what was typed. Expired cards are greyed, with a pill saying so.

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@grid/ui";
import { cardFaceFor } from "../card-faces";
import type { TicketStatus } from "../types";
import { VirtualCard, type VirtualCardDetails } from "./VirtualCard";

export interface WalletCardTicket extends Omit<VirtualCardDetails, "holder"> {
  frontFileId: string | null;
  backFileId: string | null;
}

const photoUrl = (fileId: string, variant: "thumb" | "display") => `/api/files/${fileId}?v=${variant}`;

const STATUS_PILL: Partial<Record<TicketStatus, { label: string; className: string }>> = {
  expired: { label: "Expired", className: "bg-destructive text-white" },
  soon: { label: "Expiring soon", className: "bg-warning text-black" },
};

/** One side of a photo card: the photo filling the card shape. */
function PhotoSide({ fileId, alt, small }: { fileId: string; alt: string; small: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoUrl(fileId, small ? "thumb" : "display")} alt={alt} className="size-full object-cover" draggable={false} />
  );
}

export function WalletCard({ ticket, holder, small = false, className }: { ticket: WalletCardTicket; holder: string; small?: boolean; className?: string }) {
  const [showingBack, setShowingBack] = useState(false);
  const expired = ticket.status === "expired";

  if (!ticket.frontFileId) {
    return <VirtualCard face={cardFaceFor(ticket)} details={{ ...ticket, holder }} small={small} className={className} />;
  }

  const pill = STATUS_PILL[ticket.status];
  const card = (side: "front" | "back") => (
    <div className={cn("absolute inset-0 overflow-hidden rounded-[4%/6.3%] bg-muted shadow-md [backface-visibility:hidden]", side === "back" && "[transform:rotateY(180deg)]", expired && "grayscale-[60%]")}>
      <PhotoSide fileId={side === "front" ? ticket.frontFileId! : ticket.backFileId!} alt={`${side === "front" ? "Front" : "Back"} of the ${ticket.title} card`} small={small} />
      {pill && !small && <span className={cn("absolute top-3 right-3 rounded-full px-3 py-1 text-xs font-bold tracking-wide uppercase shadow", pill.className)}>{pill.label}</span>}
    </div>
  );

  // The list thumbnail: just the front.
  if (small || !ticket.backFileId) {
    return <div className={cn("relative aspect-[1.6] w-full", className)}>{card("front")}</div>;
  }

  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      <button
        type="button"
        onClick={() => setShowingBack((showing) => !showing)}
        className="relative aspect-[1.6] w-full [perspective:1400px]"
        aria-label={showingBack ? "Show the front of the card" : "Show the back of the card"}
      >
        <div className={cn("absolute inset-0 transition-transform duration-500 [transform-style:preserve-3d]", showingBack && "[transform:rotateY(180deg)]")}>
          {card("front")}
          {card("back")}
        </div>
      </button>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <RotateCcw className="size-3.5" /> Tap the card to see the {showingBack ? "front" : "back"}
      </span>
    </div>
  );
}
