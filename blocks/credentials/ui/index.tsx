// Wallet pages, and what it puts on Home.
//   /wallet           your tickets and licences
//   widgets on Home   Wallet (a number) and Tickets running out
//   panel "home.attention"  each ticket that's run out or is about to

import { AttentionRow, HomeTile, Icon, NumberWidget, WidgetCard, cn, type BlockHomeWidgets, type BlockPages, type BlockPanels } from "@grid/ui";
import { myTickets, ticketAlerts } from "../service";
import { expiryWords } from "../types";
import { Tickets, type TicketJson } from "./Tickets";

export const pages: BlockPages = {
  "": async ({ ctx }) => <Tickets initial={(await myTickets(ctx)) as TicketJson[]} />,
};

export const panels: BlockPanels = {
  // Home's Needs attention widget: each ticket that's run out or is about to.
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
};

// Home widgets (docs/home-widgets.md).
export const homeWidgets: BlockHomeWidgets = {
  // Your tickets at a glance.
  "credentials.wallet": async ({ ctx, look, title }) => {
    const tickets = await myTickets(ctx);
    const expired = tickets.filter((ticket) => ticket.status === "expired").length;
    const soon = tickets.filter((ticket) => ticket.status === "soon").length;
    const value = !tickets.length ? "None yet" : expired ? `${expired} expired` : soon ? `${soon} expiring` : "All current";
    return (
      <NumberWidget look={look} colour={3}>
        <HomeTile
          label={title}
          value={value}
          foot={tickets.length ? `Tickets & licences · ${tickets.length} saved` : "Add your White Card and licence"}
          progress={tickets.length ? (tickets.length - expired - soon) / tickets.length : 0}
          href="/wallet"
        />
      </NumberWidget>
    );
  },
  // A ticket or licence that's run out or is about to.
  "credentials.expiring": async ({ ctx, look, title }) => {
    const { expired, soon } = await ticketAlerts(ctx);
    if (!expired && !soon) return <WidgetCard look={look} title={title} href="/wallet" linkLabel="Wallet" empty="All your tickets and licences are current." />;
    const words = [expired ? `${expired} expired` : null, soon ? `${soon} expiring soon` : null].filter(Boolean).join(" · ");
    return (
      <a
        data-slot="widget"
        href="/wallet"
        className={cn("flex h-full min-h-touch items-center gap-3 px-4 py-3 hover:opacity-90", look === "soft" ? "rounded-[24px]" : "rounded-xl", expired ? "bg-destructive/15" : "bg-warning/15")}
      >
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
