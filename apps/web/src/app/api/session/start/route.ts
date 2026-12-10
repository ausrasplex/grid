// Uses a start link (/start/<token>) from the server admin: the way a new
// Owner gets an account on an invite-only server (docs/business-email.md
// "Starting a new business").
//   Signed in as the invited person: the link is used, on to Set up your business.
//   Not signed in, new to Grid: their name and a password make the account,
//   they're signed in, the link is used, on to Set up your business.
//   (Someone Grid already knows signs in first.)
import { NextResponse, type NextRequest } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { capitalWords, isHttpError } from "@grid/core";
import { appAddress, audit, db } from "@grid/db";
import { auth } from "@/lib/auth";
import { addressCompanyId } from "@/lib/addresses";
import { checkNewAccount, ownerInviteByLink, useOwnerInvite } from "@/lib/owner-invites";
import { getSessionUserId } from "@/lib/session";
import "@/blocks"; // sets up the app (audit IP and device)

const bodySchema = z
  .object({
    token: z.string().min(10).max(100),
    name: z.string().trim().max(120).optional(),
    password: z.string().max(128).optional(),
  })
  .strict();

const fail = (status: number, message: string) => NextResponse.json({ error: { code: "invalid_input", message } }, { status });

export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Check the details");
  const { token, name, password } = parsed.data;
  // New businesses start at the server's own address, never a business's.
  if (await addressCompanyId(await headers())) return fail(400, `Open this link at ${appAddress()}/start/${token} instead.`);

  const invite = await ownerInviteByLink(token);
  if (!invite) return fail(404, "This link has run out or was already used. Ask the server admin for a new one.");

  try {
    let userId = await getSessionUserId();
    if (!userId) {
      if (invite.mustSignIn) return fail(400, "You already use Grid. Sign in, then open the link again.");
      const details = checkNewAccount(name, password);
      const context = await auth.$context;
      const hash = await context.password.hash(details.password);
      // Invited to a business before but never signed in: Grid already has their user row.
      const user = invite.userId
        ? await db.user.update({ where: { id: invite.userId }, data: { name: capitalWords(details.name) } })
        : await context.internalAdapter.createUser({ email: invite.email, name: details.name, emailVerified: false }, { method: "admin" });
      const credential = await db.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { id: true } });
      if (credential) await context.internalAdapter.updateAccount(credential.id, { password: hash });
      else await context.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: hash });
      await db.$transaction((tx) => audit(tx, { blockId: "users", actorId: user.id, entityType: "User", entityId: user.id, action: "started_with_link", diff: { email: invite.email } }));
      // Signs them in on this device (sets the session cookie).
      await auth.api.signInEmail({ body: { email: invite.email, password: details.password, rememberMe: true }, headers: await headers() });
      userId = user.id;
    }
    await useOwnerInvite(userId, token);
    return NextResponse.json({ next: "/setup" });
  } catch (error) {
    if (isHttpError(error)) return fail(error.status, error.message);
    throw error;
  }
}
