// Business email's page (docs/business-email.md part 2, and Email tracking's switch).
//   /sending   Settings › Business email

import { can, notFound } from "@grid/core";
import { PageHeader, type BlockPages } from "@grid/ui";
import { db } from "@grid/db";
import { getBusinessEmail } from "../service";
import { getEmailTracking } from "../tracking";
import { BusinessEmailForm, type BusinessEmailJson } from "./BusinessEmailForm";
import { EmailTrackingSwitch } from "./EmailTrackingSwitch";

const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  "": async ({ ctx, params: [extra] }) => {
    if (extra) throw notFound("Page not found");
    if (!can(ctx, "sending.email.manage")) return <p>Only the Owner can set up the business's email.</p>;
    const [settings, tracking, me] = await Promise.all([getBusinessEmail(ctx), getEmailTracking(ctx), db.user.findUnique({ where: { id: ctx.userId }, select: { email: true } })]);
    return (
      <>
        <PageHeader
          title="Business email"
          subtitle="Send quotes, invoices and alerts from your own email address. Without it, Grid sends them from the server's address with your business's name, and replies still come to you."
        />
        <BusinessEmailForm initial={json<BusinessEmailJson>(settings)} defaultTestTo={me?.email ?? ""} />
        <div className="mt-6">
          <EmailTrackingSwitch initialOn={tracking.on} />
        </div>
      </>
    );
  },
};
