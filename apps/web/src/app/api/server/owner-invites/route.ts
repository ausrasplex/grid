// Settings › Accounts & devices › Invite a new Owner (server admin,
// docs/business-email.md "Starting a new business").
//   GET                                   recent invites
//   POST { email, name }                  a new invite: the link, emailed when the server's email is set up
//   POST { id, action: "renew" }          a new link (the old one stops working)
//   POST { id, action: "cancel" }         the link stops working
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isHttpError } from "@grid/core";
import { getContext } from "@/lib/context";
import { cancelOwnerInvite, createOwnerInvite, listOwnerInvites, renewOwnerInvite } from "@/lib/owner-invites";
import "@/blocks"; // sets up the app, so the audit entry gets the IP and device

const forbidden = () => NextResponse.json({ error: { code: "forbidden", message: "Only the server admin can do this" } }, { status: 403 });

export async function GET() {
  const ctx = await getContext();
  if (!ctx?.user.serverAdmin) return forbidden();
  return NextResponse.json(await listOwnerInvites());
}

const schema = z.union([
  z.object({ email: z.string().trim().email("Check the email address"), name: z.string().trim().max(120).default("") }).strict(),
  z.object({ id: z.string().uuid(), action: z.enum(["renew", "cancel"]) }).strict(),
]);

export async function POST(request: NextRequest) {
  const ctx = await getContext();
  if (!ctx?.user.serverAdmin) return forbidden();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { code: "invalid_input", message: parsed.error.issues[0]?.message ?? "Check the details" } }, { status: 400 });
  try {
    const input = parsed.data;
    if ("email" in input) return NextResponse.json(await createOwnerInvite(ctx.userId, input));
    return NextResponse.json(input.action === "renew" ? await renewOwnerInvite(ctx.userId, input.id) : await cancelOwnerInvite(ctx.userId, input.id));
  } catch (error) {
    if (isHttpError(error)) return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: error.status });
    throw error;
  }
}
