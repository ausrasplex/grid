// Business email's pages (docs/business-email.md part 2, Email tracking's
// switch, and the business's own web address).
//   /sending            Settings › Business › Domain & mail server
//   /sending/tracking   Settings › Emails › Email tracking

import { can, notFound } from "@grid/core";
import { PageHeader, type BlockPages } from "@grid/ui";
import { db } from "@grid/db";
import { getBusinessEmail } from "../service";
import { getEmailTracking } from "../tracking";
import { getBusinessAddress } from "../addresses";
import { BusinessAddressForm, type BusinessAddressJson } from "./BusinessAddressForm";
import { BusinessEmailForm, type BusinessEmailJson } from "./BusinessEmailForm";
import { EmailTrackingSwitch } from "./EmailTrackingSwitch";

const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  tracking: async ({ ctx, params: [extra] }) => {
    if (extra) throw notFound("Page not found");
    if (!can(ctx, "sending.email.manage")) return <p>Only the Owner can change email tracking.</p>;
    const tracking = await getEmailTracking(ctx);
    return (
      <>
        <PageHeader title="Email tracking" subtitle="Whether emails to your clients record when they're opened and when their links are clicked." />
        <EmailTrackingSwitch initialOn={tracking.on} />
      </>
    );
  },
  "": async ({ ctx, params: [extra] }) => {
    if (extra) throw notFound("Page not found");
    if (!can(ctx, "sending.email.manage")) return <p>Only the Owner can set up the business's email.</p>;
    const canAddress = can(ctx, "sending.address.manage");
    const [settings, me, address] = await Promise.all([
      getBusinessEmail(ctx),
      db.user.findUnique({ where: { id: ctx.userId }, select: { email: true } }),
      canAddress ? getBusinessAddress(ctx) : null,
    ]);
    return (
      <>
        <PageHeader
          title="Domain & mail server"
          subtitle="Send quotes, invoices and alerts from your own email address, and give your team your own address for Grid. Without them, Grid uses the server's address with your business's name, and replies still come to you."
        />
        <BusinessEmailForm initial={json<BusinessEmailJson>(settings)} defaultTestTo={me?.email ?? ""} />
        <p className="mt-4 text-sm text-muted-foreground">
          Email tracking has moved to <a href="/sending/tracking" className="font-semibold underline">Settings › Emails › Email tracking</a>.
        </p>
        {canAddress && (
          <div id="web-address" className="mt-6 scroll-mt-20">
            <BusinessAddressForm initial={address ? json<BusinessAddressJson>(address) : null} openedHere={!!ctx.addressCompanyId} />
          </div>
        )}
      </>
    );
  },
};
