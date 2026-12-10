// A start link (/start/<token>) from the server admin: make an account and
// set up your own business (docs/business-email.md "Starting a new business").
// Works before the person has signed in.
import { appAddress, db } from "@grid/db";
import { StartForm } from "@/components/auth/StartForm";
import { ownerInviteByLink } from "@/lib/owner-invites";
import { getAddressCompanyId, getSessionUserId } from "@/lib/session";

export const metadata = { title: "Start your business · Grid" };

export default async function StartPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // New businesses start at the server's own address.
  if (await getAddressCompanyId()) {
    const right = `${appAddress()}/start/${token}`;
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold">Open this link at the main address</h1>
        <p className="text-muted-foreground">New businesses are set up at this Grid server&apos;s main address.</p>
        <a href={right} className="font-semibold text-primary underline break-all">
          {right}
        </a>
      </div>
    );
  }
  const invite = await ownerInviteByLink(token);
  if (!invite) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold">This link has run out</h1>
        <p className="text-muted-foreground">It has expired, was cancelled or was already used. Ask whoever looks after this Grid server for a new one.</p>
        <a href="/sign-in" className="font-semibold text-primary underline">
          Sign in instead
        </a>
      </div>
    );
  }
  const userId = await getSessionUserId();
  const signedInAs = userId ? await db.user.findUnique({ where: { id: userId }, select: { email: true } }) : null;
  return (
    <StartForm
      token={token}
      invite={{ email: invite.email, name: invite.name, invitedBy: invite.invitedBy }}
      signedIn={signedInAs ? { email: signedInAs.email, isInvitee: signedInAs.email.toLowerCase() === invite.email } : null}
      mustSignIn={invite.mustSignIn}
    />
  );
}
