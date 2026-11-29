// Wallet pages, and what it puts on Home.
//   /wallet           your tickets and licences
//   /wallet/share     your Wallet links: make one, copy it, turn it off, when it was opened
//   /w/<token>        a Wallet link (public; rewrites to /p/credentials/w/<token>)
//   panel "home.top"  "1 ticket expired · 2 expiring soon" when any are

import { isHttpError } from "@grid/core";
import { AttentionRow, HomeTile, Icon, type BlockPages, type BlockPanels, type PublicPages } from "@grid/ui";
import { myTickets, ticketAlerts } from "../service";
import { myShares } from "../share";
import { expiryWords } from "../types";
import { Shares, type ShareJson } from "./Shares";
import { PinBox } from "./PinBox";
import { SharedWallet, type SharedWalletJson } from "./SharedWallet";
import { Tickets, type TicketJson } from "./Tickets";

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  "": async ({ ctx }) => <Tickets initial={(await myTickets(ctx)) as TicketJson[]} />,
  share: async ({ ctx }) => {
    const [tickets, shares] = await Promise.all([myTickets(ctx), myShares(ctx)]);
    return <Shares tickets={tickets as TicketJson[]} initial={json<ShareJson[]>(shares)} />;
  },
};

/** A Wallet link, /w/<token>. */
export const publicPages: PublicPages = {
  w: async ({ params: [token] }) => {
    const [{ openSharedWallet }, { cookies }] = await Promise.all([import("../share"), import("next/headers")]);
    const cookieStore = await cookies();
    try {
      const view = await openSharedWallet(token ?? "", (name) => cookieStore.get(name)?.value);
      if (view.locked) return <PinBox token={view.token} lockedUntil={view.lockedUntil ? view.lockedUntil.toISOString() : null} />;
      return <SharedWallet view={json<SharedWalletJson>(view)} />;
    } catch (error) {
      if (!isHttpError(error) || error.status !== 404) throw error;
      return (
        <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-2 px-4 py-10">
          <h1 className="text-xl font-bold">This link isn&apos;t working</h1>
          <p className="text-muted-foreground">It may have been turned off or run out. Ask whoever sent it for a new link.</p>
        </main>
      );
    }
  },
};

export const panels: BlockPanels = {
  // Home (Soft look): your tickets at a glance.
  "home.tiles": async ({ ctx }) => {
    const tickets = await myTickets(ctx);
    const expired = tickets.filter((ticket) => ticket.status === "expired").length;
    const soon = tickets.filter((ticket) => ticket.status === "soon").length;
    const value = !tickets.length ? "None yet" : expired ? `${expired} expired` : soon ? `${soon} expiring` : "All current";
    return (
      <HomeTile
        label="Wallet"
        value={value}
        foot={tickets.length ? `Tickets & licences · ${tickets.length} saved` : "Add your White Card and licence"}
        progress={tickets.length ? (tickets.length - expired - soon) / tickets.length : 0}
        href="/wallet"
      />
    );
  },
  // Home (Soft look): each ticket that's run out or is about to.
  "home.attention": async ({ ctx }) => {
    const due = (await myTickets(ctx)).filter((ticket) => ticket.status === "expired" || ticket.status === "soon");
    if (!due.length) return null;
    return (
      <>
        {due.map((ticket) => (
          <AttentionRow
            key={ticket.id}
            title={ticket.title}
            badge={ticket.status === "expired" ? "Expired" : "Renew"}
            tone={ticket.status === "expired" ? "destructive" : "warning"}
            description={`${expiryWords(ticket.daysLeft)}. Renew it, then update it in your Wallet.`}
            href="/wallet"
          />
        ))}
      </>
    );
  },
  "home.top": async ({ ctx }) => {
    const { expired, soon } = await ticketAlerts(ctx);
    if (!expired && !soon) return null;
    const words = [expired ? `${expired} expired` : null, soon ? `${soon} expiring soon` : null].filter(Boolean).join(" · ");
    return (
      <a href="/wallet" className={`flex min-h-touch items-center gap-3 rounded-xl px-4 py-3 hover:opacity-90 ${expired ? "bg-destructive/15" : "bg-warning/15"}`}>
        <Icon name="wallet" className="size-6 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{expired ? "A ticket or licence has run out" : "Tickets or licences expiring soon"}</span>
          <span className="block text-sm text-muted-foreground">{words}. Renew, then update it in your Wallet.</span>
        </span>
        <Icon name="chevron-right" className="size-5 shrink-0 text-muted-foreground" />
      </a>
    );
  },
};
