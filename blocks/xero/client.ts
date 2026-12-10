// Talking to Xero (docs/invoices-block.md §4–§5): signing in with OAuth 2.0,
// keeping the tokens fresh, and calling the Accounting API for one
// business's organisation.
//
// Access tokens last 30 minutes. Refresh tokens change every time they're
// used, so the new one is saved straight away, under a lock per business so
// two requests at once never both use the old one.

import "server-only";
import { HttpError } from "@grid/core";
import { appUrlFor, db, decryptSecret, encryptSecret, publicUrl } from "@grid/db";
import { xeroErrorMessage } from "./mapping";

export const AUTHORIZE_URL = "https://login.xero.com/identity/connect/authorize";
const TOKEN_URL = "https://identity.xero.com/connect/token";
const REVOKE_URL = "https://identity.xero.com/connect/revocation";
const CONNECTIONS_URL = "https://api.xero.com/connections";
const API_URL = "https://api.xero.com/api.xro/2.0";

/** Xero's granular scopes (apps made since 2 March 2026 can only ask for these). */
export const SCOPES = ["openid", "profile", "email", "offline_access", "accounting.invoices", "accounting.contacts", "accounting.settings.read"].join(" ");

/**
 * Where Xero sends people back after Connect: a signed-in page, on the
 * business's own web address when it has one (docs/business-email.md "Web
 * addresses"), since that's where its team is signed in. It must match the
 * redirect URI in the business's Xero app.
 */
export function redirectUri(companyId: string): Promise<string> {
  return appUrlFor(companyId, "/api/xero/callback");
}

/** Where Connect starts: the same address as the redirect URI, so the sign-in cookie is there when Xero sends them back. */
export function connectUrl(companyId: string): Promise<string> {
  return appUrlFor(companyId, "/api/xero/connect");
}

/** Where Xero's webhooks go: a public address (the same one client links use). */
export function webhookUrl(): string {
  return publicUrl("/api/public/xero/webhook");
}

/**
 * Something went wrong with Xero. `retry`: try again later (Xero busy,
 * too many calls, the network). `reconnect`: the tokens don't work any more.
 */
export class XeroError extends Error {
  readonly retry: boolean;
  readonly reconnect: boolean;
  readonly status: number;
  constructor(message: string, options: { status?: number; retry?: boolean; reconnect?: boolean } = {}) {
    super(message);
    this.name = "XeroError";
    this.status = options.status ?? 0;
    this.retry = options.retry ?? false;
    this.reconnect = options.reconnect ?? false;
  }
}

const isXeroError = (error: unknown): error is XeroError => (error as Error)?.name === "XeroError";
export { isXeroError };

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  id_token?: string;
}

async function tokenRequest(clientId: string, clientSecret: string, form: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
  }).catch((error: unknown) => {
    throw new XeroError(`Couldn't reach Xero (${(error as Error).message})`, { retry: true });
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = (body as { error?: string } | null)?.error;
    // invalid_grant: the refresh token was used up, revoked or is over 60 days old.
    throw new XeroError(reason === "invalid_grant" ? "Xero needs connecting again (Settings › Xero)" : reason === "invalid_client" ? "Xero didn't accept the app's client id and secret" : `Xero sign-in failed (${reason ?? response.status})`, {
      status: response.status,
      reconnect: reason === "invalid_grant",
      retry: response.status >= 500,
    });
  }
  return body as TokenResponse;
}

/** The app's details for a business, or an error saying what's missing. */
export async function appDetails(companyId: string) {
  const connection = await db.xeroConnection.findUnique({ where: { companyId } });
  if (!connection?.clientId || !connection.clientSecretEnc) throw new HttpError(400, "bad_request", "Add the Xero app's client id and secret first");
  return { connection, clientId: connection.clientId, clientSecret: decryptSecret(connection.clientSecretEnc) };
}

/** Connect: swap the code Xero sent back for tokens. */
export async function exchangeCode(clientId: string, clientSecret: string, code: string, redirect: string) {
  return tokenRequest(clientId, clientSecret, { grant_type: "authorization_code", code, redirect_uri: redirect });
}

/** The organisations this sign-in connected (only the one just picked, with authEventId). */
export async function listConnections(accessToken: string, authEventId?: string) {
  const url = authEventId ? `${CONNECTIONS_URL}?authEventId=${encodeURIComponent(authEventId)}` : CONNECTIONS_URL;
  const response = await fetch(url, { headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" } });
  if (!response.ok) throw new XeroError(`Couldn't read the Xero organisations (${response.status})`, { status: response.status });
  return (await response.json()) as { id: string; tenantId: string; tenantName: string; tenantType: string; createdDateUtc?: string }[];
}

/** Disconnect: take Grid off the organisation and cancel the refresh token. Best effort. */
export async function disconnectAtXero(input: { clientId: string; clientSecret: string; accessToken: string | null; refreshToken: string | null; connectionId: string | null }) {
  if (input.accessToken && input.connectionId) {
    await fetch(`${CONNECTIONS_URL}/${input.connectionId}`, { method: "DELETE", headers: { authorization: `Bearer ${input.accessToken}` } }).catch(() => null);
  }
  if (input.refreshToken) {
    await fetch(REVOKE_URL, {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`${input.clientId}:${input.clientSecret}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: input.refreshToken }),
    }).catch(() => null);
  }
}

/** Saves fresh tokens (the refresh token is a new one every time). */
export async function saveTokens(companyId: string, tokens: TokenResponse, extra: Record<string, unknown> = {}) {
  await db.xeroConnection.update({
    where: { companyId },
    data: {
      accessTokenEnc: encryptSecret(tokens.access_token),
      refreshTokenEnc: encryptSecret(tokens.refresh_token),
      // A minute early, so a token never runs out halfway through a call.
      accessExpiresAt: new Date(Date.now() + (tokens.expires_in - 60) * 1000),
      ...extra,
    },
  });
}

/** Marks the connection broken: every Xero invoice waits until someone connects again. */
async function needsReconnect(companyId: string, message: string) {
  await db.xeroConnection.update({ where: { companyId }, data: { state: "NEEDS_RECONNECT", lastError: message, lastErrorAt: new Date() } });
}

/** A working access token for the business's organisation, refreshed when it's run out. */
async function accessFor(companyId: string, force = false): Promise<{ token: string; tenantId: string }> {
  let refreshFailed: string | null = null;
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`xero-token:${companyId}`}))`;
      const connection = await tx.xeroConnection.findUnique({ where: { companyId } });
      if (!connection || connection.state === "NOT_CONNECTED" || !connection.tenantId || !connection.refreshTokenEnc) throw new XeroError("Xero isn't connected. Connect it in Settings › Xero.", { reconnect: true });
      if (connection.state === "NEEDS_RECONNECT") throw new XeroError("Xero needs connecting again (Settings › Xero)", { reconnect: true });
      if (!force && connection.accessTokenEnc && connection.accessExpiresAt && connection.accessExpiresAt.getTime() > Date.now()) {
        return { token: decryptSecret(connection.accessTokenEnc), tenantId: connection.tenantId };
      }
      if (!connection.clientId || !connection.clientSecretEnc) throw new XeroError("The Xero app's details are missing (Settings › Xero)", { reconnect: true });
      try {
        const tokens = await tokenRequest(connection.clientId, decryptSecret(connection.clientSecretEnc), { grant_type: "refresh_token", refresh_token: decryptSecret(connection.refreshTokenEnc) });
        await tx.xeroConnection.update({
          where: { companyId },
          data: {
            accessTokenEnc: encryptSecret(tokens.access_token),
            refreshTokenEnc: encryptSecret(tokens.refresh_token),
            accessExpiresAt: new Date(Date.now() + (tokens.expires_in - 60) * 1000),
          },
        });
        return { token: tokens.access_token, tenantId: connection.tenantId };
      } catch (error) {
        // Marked outside this transaction (it's rolled back by the throw).
        if (isXeroError(error) && error.reconnect && error.status) refreshFailed = error.message;
        throw error;
      }
    },
    { timeout: 30_000, maxWait: 30_000 },
  ).catch(async (error: unknown) => {
    if (refreshFailed) await needsReconnect(companyId, refreshFailed);
    throw error;
  });
}

/**
 * One call to the Accounting API for this business's organisation. Retries
 * once with a fresh token on 401. 429 and Xero's own outages are `retry`.
 */
export async function xeroApi<T = unknown>(companyId: string, method: "GET" | "POST" | "PUT", path: string, options: { body?: unknown; idempotencyKey?: string; query?: Record<string, string> } = {}): Promise<T> {
  const url = `${API_URL}/${path}${options.query ? `?${new URLSearchParams(options.query)}` : ""}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { token, tenantId } = await accessFor(companyId, attempt > 0);
    const response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "xero-tenant-id": tenantId,
        accept: "application/json",
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(options.idempotencyKey ? { "idempotency-key": options.idempotencyKey } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(60_000),
    }).catch((error: unknown) => {
      throw new XeroError(`Couldn't reach Xero (${(error as Error).message})`, { retry: true });
    });
    if (response.status === 401 && attempt === 0) continue;
    if (response.status === 204) return null as T;
    const body = await response.json().catch(() => null);
    if (response.ok) return body as T;
    if (response.status === 401) {
      await needsReconnect(companyId, "Xero stopped accepting Grid's sign-in");
      throw new XeroError("Xero needs connecting again (Settings › Xero)", { status: 401, reconnect: true });
    }
    if (response.status === 403) throw new XeroError("Xero says Grid isn't allowed to do that. Connect Xero again so it asks for invoices and contacts.", { status: 403 });
    if (response.status === 429) {
      const wait = Number(response.headers.get("retry-after") ?? 60);
      throw new XeroError(`Xero says too many requests for now (try again in ${Math.max(1, Math.round(wait / 60))} min)`, { status: 429, retry: true });
    }
    throw new XeroError(xeroErrorMessage(body, response.status), { status: response.status, retry: response.status >= 500 });
  }
  throw new XeroError("Xero needs connecting again (Settings › Xero)", { reconnect: true });
}
