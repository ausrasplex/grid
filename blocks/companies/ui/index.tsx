import { can } from "@grid/core";
import { appAddress, businessAddress, db } from "@grid/db";
import { Alert, PageHeader, Stack, type BlockPages } from "@grid/ui";
import { CompanySwitcher } from "./CompanySwitcher";
import { CompanyForm } from "./CompanyForm";
import { DeleteBusiness } from "./DeleteBusiness";
import { Members } from "./Members";
import { Roles } from "./Roles";
import { Store } from "./Store";
import { Activity } from "./Activity";
import { activityPeople } from "../activity";

const needsCompany = (
  <Alert>
    Pick a company first. <a href="/business/switch">Choose or create one</a>.
  </Alert>
);

export const pages: BlockPages = {
  activity: async ({ ctx }) =>
    !ctx.companyId ? (
      needsCompany
    ) : can(ctx, "companies.activity.view") ? (
      <Activity people={await activityPeople(ctx)} />
    ) : (
      <Alert variant="error">Only Owners and Admins can see the activity log.</Alert>
    ),
  // Pages whose header shows live counts render their own PageHeader.
  // On a business's own web address only that business opens there, so the
  // others open at their own address, else the server's (docs/business-email.md "Web addresses").
  switch: async ({ ctx }) => {
    if (!ctx.addressCompanyId) return <CompanySwitcher activeCompanyId={ctx.companyId} />;
    const memberships = await db.membership.findMany({ where: { userId: ctx.userId, status: "ACTIVE", company: { deletedAt: null } }, select: { companyId: true } });
    const openAt: Record<string, string> = {};
    for (const { companyId } of memberships) {
      if (companyId !== ctx.addressCompanyId) openAt[companyId] = (await businessAddress(companyId)) ?? appAddress();
    }
    return <CompanySwitcher activeCompanyId={ctx.companyId} lockedTo={ctx.addressCompanyId} openAt={openAt} />;
  },

  details: ({ ctx }) =>
    ctx.companyId ? (
      <>
        <PageHeader title={ctx.solo ? "Business details" : "Company details"} />
        <Stack>
          <CompanyForm mode="edit" canEdit={can(ctx, "companies.details.edit")} />
          <DeleteBusiness canDelete={can(ctx, "companies.business.delete")} solo={ctx.solo} />
        </Stack>
      </>
    ) : (
      needsCompany
    ),

  members: async ({ ctx }) =>
    ctx.companyId ? (
      <Members
        canInvite={can(ctx, "companies.members.invite")}
        canManage={can(ctx, "companies.members.manage")}
        myUserId={ctx.userId}
        inviteBase={await businessAddress(ctx.companyId)}
      />
    ) : (
      needsCompany
    ),

  roles: ({ ctx }) =>
    ctx.companyId ? (
      <Roles canManage={can(ctx, "companies.roles.manage")} />
    ) : (
      needsCompany
    ),

  store: ({ ctx }) =>
    ctx.companyId ? (
      <Store />
    ) : (
      needsCompany
    ),
};
