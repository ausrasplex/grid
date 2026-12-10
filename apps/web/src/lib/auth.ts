// Sign-in, powered by Better Auth (docs/roadmap.md, Phase 1).
//
//  - Email and password, plus a sign-in link by email.
//  - Long sessions on a person's own phone or tablet (60 days, renewed daily).
//  - Self-hosted servers are invite-only: anyone can create the FIRST account
//    on a fresh server (it becomes the server admin); after that, people get
//    in through an invite from a company. SIGNUP_MODE=open (the hosted site,
//    later) lets anyone sign up.
//
// Everything else in the app asks lib/session.ts who is signed in, so blocks
// never talk to Better Auth directly.
//
// Addresses (docs/business-email.md "Web addresses"): people sign in at the
// server's address (BETTER_AUTH_URL), and at each business's own checked
// address (app.sparkyco.com.au), where only that business's team gets in.
// Better Auth works out each request's address from its Host and only
// accepts the hosts in `allowedHosts`; anything else is treated as the
// server's address, as before. Each address keeps its own sign-in cookie.

import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { addressProtocol, businessAddresses, businessAtHost, db, serverHost } from "@grid/db";
import { capitalWords } from "@grid/core";
import { sendMail } from "./mail";
import { emailMayUseAddress, notOnTeamMessage, requestHost, userMayUseAddress } from "./addresses";

const DAY = 60 * 60 * 24;

export const SIGNUP_MODE: "invite" | "open" = process.env.SIGNUP_MODE === "open" ? "open" : "invite";

/**
 * True once anyone has a way to sign in. Invited people who haven't signed in
 * yet exist as users without an account row, so they don't count.
 */
export async function serverHasAccounts(): Promise<boolean> {
  return (await db.account.count()) > 0;
}

/** Whether the sign-in screen offers "Create an account". */
export async function signUpOpen(): Promise<boolean> {
  return SIGNUP_MODE === "open" || !(await serverHasAccounts());
}

const trustedOrigins = (process.env.TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const SERVER_ADDRESS = process.env.BETTER_AUTH_URL?.trim() || undefined;

/**
 * The hosts people sign in on: the server's own, then businesses' checked
 * addresses. Better Auth reads this same list on every request (base URL and
 * trusted origins), so refreshSignInAddresses() changes it in place.
 */
const allowedHosts: string[] = serverHost() ? [serverHost()] : [];

/** Brings the list up to date with the businesses' addresses (kept for 30 seconds, see @grid/db). */
export async function refreshSignInAddresses(): Promise<void> {
  if (!SERVER_ADDRESS) return;
  const hosts = [serverHost(), ...(await businessAddresses()).keys()].filter(Boolean);
  if (hosts.length === allowedHosts.length && hosts.every((host, index) => host === allowedHosts[index])) return;
  allowedHosts.splice(0, allowedHosts.length, ...hosts);
}

const SIGN_IN_PATHS = new Set(["/sign-in/email", "/sign-in/magic-link"]);

export const auth = betterAuth({
  appName: "Grid",
  // Every address uses the server's own http or https: business addresses sit
  // behind the same Cloudflare Tunnel (https), or it's a plain-http trial at home.
  baseURL: SERVER_ADDRESS ? { allowedHosts, fallback: SERVER_ADDRESS, protocol: addressProtocol() } : undefined,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins,
  database: prismaAdapter(db, { provider: "postgresql" }),
  advanced: {
    database: { generateId: "uuid" },
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }, request) => {
      // Asked on a business's own address by someone outside it: say nothing
      // happened differently (the screen always says "if it has an account"), send nothing.
      const companyId = await businessAtHost(requestHost(request?.headers));
      if (companyId && !(await userMayUseAddress(user.id, companyId))) return;
      await sendMail({
        to: user.email,
        subject: "Reset your Grid password",
        text: `Hi ${user.name},\n\nUse this link to choose a new password. It works once and expires in an hour.\n\n${url}\n\nIf you didn't ask for this, you can ignore this email.`,
      }, "server");
    },
  },

  session: {
    expiresIn: 60 * DAY,
    updateAge: DAY,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },

  plugins: [
    magicLink({
      // Only people who already exist (signed up, or invited by a company).
      disableSignUp: true,
      expiresIn: 15 * 60,
      sendMagicLink: async ({ email, url }) => {
        await sendMail({
          to: email,
          subject: "Your Grid sign-in link",
          text: `Tap this link to sign in to Grid. It works once and expires in 15 minutes.\n\n${url}\n\nIf you didn't ask for this, you can ignore this email.`,
        }, "server");
      },
    }),
    nextCookies(), // must stay last
  ],

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // On a business's own address, only its team (docs/business-email.md "Web addresses").
      const addressCompanyId = await businessAtHost(requestHost(ctx.headers));
      if (ctx.path === "/sign-up/email" && addressCompanyId) {
        throw new APIError("FORBIDDEN", { message: "New accounts can't be made here. Ask the business to invite you." });
      }
      if (ctx.path === "/sign-up/email" && !(await signUpOpen())) {
        throw new APIError("FORBIDDEN", {
          message: "This server is invite-only. Ask the business you work with to invite you.",
        });
      }
      if (addressCompanyId && SIGN_IN_PATHS.has(ctx.path)) {
        const email = typeof ctx.body?.email === "string" ? ctx.body.email : "";
        if (!(await emailMayUseAddress(email, addressCompanyId))) {
          throw new APIError("FORBIDDEN", { message: await notOnTeamMessage(addressCompanyId) });
        }
      }
    }),
  },

  databaseHooks: {
    user: {
      create: {
        // Names get capital first letters (decided Dec 2026): "sam smith" → "Sam Smith".
        before: async (user) => ({ data: { ...user, name: capitalWords(user.name ?? "") } }),
        // The first person on a fresh server becomes its admin.
        after: async (user) => {
          if ((await db.user.count()) === 1) {
            await db.user.update({ where: { id: user.id }, data: { serverAdmin: true } });
          }
        },
      },
      update: {
        before: async (user) => (typeof user.name === "string" ? { data: { ...user, name: capitalWords(user.name) } } : undefined),
      },
    },
  },
});
