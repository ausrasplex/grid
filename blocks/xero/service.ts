// Xero (docs/invoices-block.md §4–§5): Settings › Xero, Connect and
// Disconnect, and doing Xero's part of each invoice: pushing it when it's
// approved, emailing it (Send with Xero), voiding it, and reading back its
// payments. Grid is always the master record; Xero is where it's handed.

import "server-only";
import { randomBytes } from "node:crypto";
import { badRequest, conflict, requireCompany, type RequestContext } from "@grid/core";
import { audit, db, decryptSecret, encryptSecret, type Prisma } from "@grid/db";
import { taxSettings } from "@grid/block-quotes";
import {
  applyExternalState,
  externalCreated,
  externalSent,
  invoiceByExternalId,
  invoicesToCheck,
  invoiceToSend,
  setExternalError,
  setExternalUrl,
  voidedInvoice,
  externalOf,
  type InvoiceToSend,
} from "@grid/block-invoices";
import { AUTHORIZE_URL, SCOPES, XeroError, appDetails, disconnectAtXero, connectUrl, exchangeCode, isXeroError, listConnections, redirectUri, saveTokens, webhookUrl, xeroApi } from "./client";
import { chunks, contactNameFilter, defaultTaxType, jwtClaims, stateFromXero, webhookSignatureMatches, xeroInvoiceBody, type XeroInvoice } from "./mapping";
import type { SettingsInput } from "./validation";

const MOD = "xero";
const STATE_LIFETIME_MS = 15 * 60_000;

async function connectionFor(companyId: string) {
  return (await db.xeroConnection.findUnique({ where: { companyId } })) ?? db.xeroConnection.upsert({ where: { companyId }, create: { companyId }, update: {} });
}

const taxTypesOf = (connection: { taxTypes: Prisma.JsonValue }) => (connection.taxTypes && typeof connection.taxTypes === "object" && !Array.isArray(connection.taxTypes) ? (connection.taxTypes as Record<string, string>) : {});

/** Notes the last thing that went wrong, for Settings › Xero. */
async function noteError(companyId: string, message: string | null) {
  await db.xeroConnection.updateMany({ where: { companyId }, data: message ? { lastError: message, lastErrorAt: new Date() } : { lastError: null, lastErrorAt: null } });
}

// ---------------------------------------------------------------------
// Settings › Xero
// ---------------------------------------------------------------------

export async function getSettings(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  const [connection, tax, waiting] = await Promise.all([
    connectionFor(companyId),
    taxSettings(companyId),
    db.invoice.count({ where: { companyId, sendWith: { in: ["XERO", "GRID_COPY_XERO"] }, externalId: null, status: { notIn: ["DRAFT", "VOID"] } } }),
  ]);
  const taxTypes = taxTypesOf(connection);
  return {
    clientId: connection.clientId,
    hasSecret: !!connection.clientSecretEnc,
    hasWebhookKey: !!connection.webhookKeyEnc,
    state: connection.state,
    tenantName: connection.tenantName,
    connectedAt: connection.connectedAt,
    lastError: connection.lastError,
    lastErrorAt: connection.lastErrorAt,
    lastSyncAt: connection.lastSyncAt,
    salesAccountCode: connection.salesAccountCode,
    taxCodes: tax.codes.filter((code) => !code.deleted).map((code) => ({ id: code.id, name: code.name, label: code.label, rate: code.rate, xeroTaxType: taxTypes[code.id] ?? defaultTaxType(code.rate) })),
    redirectUri: await redirectUri(companyId),
    connectUrl: await connectUrl(companyId),
    webhookUrl: webhookUrl(),
    waitingCount: waiting,
  };
}
export type SettingsView = Awaited<ReturnType<typeof getSettings>>;

export async function saveSettings(ctx: RequestContext, input: SettingsInput) {
  const companyId = requireCompany(ctx);
  const connection = await connectionFor(companyId);
  const clientIdChanged = input.clientId !== connection.clientId;
  if (clientIdChanged && connection.state !== "NOT_CONNECTED") throw conflict("Disconnect from Xero first, then change the app's details");
  if (input.clientId && !input.clientSecret && !connection.clientSecretEnc) throw badRequest("Add the app's client secret too");
  await db.$transaction(async (tx) => {
    await tx.xeroConnection.update({
      where: { companyId },
      data: {
        clientId: input.clientId,
        ...(input.clientSecret ? { clientSecretEnc: encryptSecret(input.clientSecret) } : {}),
        ...(input.webhookKey !== undefined ? { webhookKeyEnc: input.webhookKey ? encryptSecret(input.webhookKey) : null } : {}),
        salesAccountCode: input.salesAccountCode,
        taxTypes: input.taxTypes,
      },
    });
    // Never the secrets themselves, only that they changed.
    await audit(tx, {
      blockId: MOD,
      actorId: ctx.userId,
      companyId,
      entityType: "XeroConnection",
      entityId: companyId,
      action: "updated",
      diff: { clientId: input.clientId, secretChanged: !!input.clientSecret, webhookKeyChanged: input.webhookKey !== undefined, salesAccountCode: input.salesAccountCode, taxTypes: input.taxTypes },
    });
  });
  return getSettings(ctx);
}

/** Xero's own tax rates and income accounts, for matching (only once connected). */
export async function xeroOptions(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  try {
    const [rates, accounts] = await Promise.all([
      xeroApi<{ TaxRates: { Name: string; TaxType: string; Status: string; CanApplyToRevenue?: boolean; EffectiveRate?: number }[] }>(companyId, "GET", "TaxRates"),
      xeroApi<{ Accounts: { Code?: string; Name: string; Type: string; Status: string }[] }>(companyId, "GET", "Accounts", { query: { where: 'Type=="REVENUE"||Type=="SALES"||Type=="OTHERINCOME"' } }),
    ]);
    return {
      taxRates: rates.TaxRates.filter((rate) => rate.Status === "ACTIVE" && rate.CanApplyToRevenue !== false).map((rate) => ({ taxType: rate.TaxType, name: rate.Name, rate: rate.EffectiveRate ?? null })),
      accounts: accounts.Accounts.filter((account) => account.Status === "ACTIVE" && account.Code).map((account) => ({ code: account.Code!, name: account.Name })),
    };
  } catch (error) {
    if (isXeroError(error)) throw badRequest(error.message);
    throw error;
  }
}

// ---------------------------------------------------------------------
// Connect and Disconnect
// ---------------------------------------------------------------------

/** Connect to Xero: off to Xero's sign-in, with a one-time state to check when it comes back. */
export async function startConnect(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  const { clientId } = await appDetails(companyId);
  const state = randomBytes(24).toString("base64url");
  await db.xeroConnection.update({ where: { companyId }, data: { oauthState: state, oauthUserId: ctx.userId, oauthStartedAt: new Date() } });
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: await redirectUri(companyId), scope: SCOPES, state }).toString();
  return Response.redirect(url.toString(), 302);
}

const backToSettings = (query: Record<string, string>) => new Response(null, { status: 302, headers: { location: `/xero/settings?${new URLSearchParams(query)}` } });

/** Back from Xero's sign-in: swap the code for tokens and keep the organisation that was picked. */
export async function finishConnect(ctx: RequestContext, query: URLSearchParams) {
  const companyId = requireCompany(ctx);
  try {
    const connection = await connectionFor(companyId);
    const state = query.get("state");
    const fresh = connection.oauthStartedAt && Date.now() - connection.oauthStartedAt.getTime() < STATE_LIFETIME_MS;
    if (!state || state !== connection.oauthState || connection.oauthUserId !== ctx.userId || !fresh) {
      return backToSettings({ error: "That sign-in didn't match. Press Connect to Xero again." });
    }
    await db.xeroConnection.update({ where: { companyId }, data: { oauthState: null, oauthUserId: null, oauthStartedAt: null } });
    if (query.get("error")) return backToSettings({ error: query.get("error") === "access_denied" ? "Xero wasn't connected (you said no in Xero)." : `Xero said: ${query.get("error")}` });
    const code = query.get("code");
    if (!code) return backToSettings({ error: "Xero didn't send a sign-in code back. Try again." });

    const { clientId, clientSecret } = await appDetails(companyId);
    const tokens = await exchangeCode(clientId, clientSecret, code, await redirectUri(companyId));
    const eventId = jwtClaims(tokens.access_token).authentication_event_id;
    const organisations = (await listConnections(tokens.access_token, typeof eventId === "string" ? eventId : undefined)).filter((organisation) => organisation.tenantType === "ORGANISATION");
    const organisation = organisations.sort((first, second) => (second.createdDateUtc ?? "").localeCompare(first.createdDateUtc ?? ""))[0];
    if (!organisation) return backToSettings({ error: "No Xero organisation was picked. Try again and choose one." });
    await saveTokens(companyId, tokens, {
      state: "CONNECTED",
      tenantId: organisation.tenantId,
      tenantName: organisation.tenantName,
      connectionId: organisation.id,
      connectedAt: new Date(),
      connectedById: ctx.userId,
      lastError: null,
      lastErrorAt: null,
    });
    await db.$transaction((tx) =>
      audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "XeroConnection", entityId: companyId, action: "connected", diff: { organisation: organisation.tenantName } }),
    );
    // Anything that was waiting goes now (in the background).
    void checkCompany(companyId).catch((error: unknown) => console.error("[xero] check after connecting failed", error));
    return backToSettings({ connected: "1" });
  } catch (error) {
    console.error("[xero] connect failed", error);
    return backToSettings({ error: isXeroError(error) ? error.message : (error as Error)?.message || "Connecting to Xero didn't work" });
  }
}

export async function disconnect(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  const connection = await connectionFor(companyId);
  if (connection.clientId && connection.clientSecretEnc) {
    await disconnectAtXero({
      clientId: connection.clientId,
      clientSecret: decryptSecret(connection.clientSecretEnc),
      accessToken: connection.accessTokenEnc ? decryptSecret(connection.accessTokenEnc) : null,
      refreshToken: connection.refreshTokenEnc ? decryptSecret(connection.refreshTokenEnc) : null,
      connectionId: connection.connectionId,
    });
  }
  await db.$transaction(async (tx) => {
    await tx.xeroConnection.update({
      where: { companyId },
      data: { state: "NOT_CONNECTED", tenantId: null, tenantName: null, connectionId: null, accessTokenEnc: null, refreshTokenEnc: null, accessExpiresAt: null, lastError: null, lastErrorAt: null },
    });
    // The matches belong to that organisation.
    await tx.xeroContactLink.deleteMany({ where: { companyId } });
    await audit(tx, { blockId: MOD, actorId: ctx.userId, companyId, entityType: "XeroConnection", entityId: companyId, action: "disconnected", diff: { organisation: connection.tenantName } });
  });
  return getSettings(ctx);
}

// ---------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------

interface XeroContact {
  ContactID: string;
  Name: string;
  EmailAddress?: string;
}

/**
 * The client's contact in Xero: matched before, else a contact with exactly
 * the same name, else a new one. With Send with Xero and Email, the
 * contact's email is set to where the invoice is going (Xero emails the contact).
 */
async function contactFor(companyId: string, client: NonNullable<InvoiceToSend["client"]>, emailTo: string | null): Promise<string> {
  const link = await db.xeroContactLink.findUnique({ where: { companyId_clientId: { companyId, clientId: client.id } } });
  let contactId = link?.contactId ?? null;
  if (!contactId) {
    const found = await xeroApi<{ Contacts: XeroContact[] }>(companyId, "GET", "Contacts", { query: { where: contactNameFilter(client.name), summaryOnly: "true" } });
    contactId = found.Contacts[0]?.ContactID ?? null;
  }
  if (!contactId) {
    const made = await xeroApi<{ Contacts: XeroContact[] }>(companyId, "POST", "Contacts", {
      idempotencyKey: `grid-contact-${companyId}-${client.id}`,
      body: {
        Contacts: [
          {
            Name: client.name,
            ...(client.email || emailTo ? { EmailAddress: emailTo ?? client.email } : {}),
            ...(client.phone ? { Phones: [{ PhoneType: "DEFAULT", PhoneNumber: client.phone }] } : {}),
            ...(client.abn ? { TaxNumber: client.abn } : {}),
          },
        ],
      },
    });
    contactId = made.Contacts[0]!.ContactID;
  } else if (emailTo) {
    await xeroApi(companyId, "POST", `Contacts/${contactId}`, { body: { Contacts: [{ ContactID: contactId, EmailAddress: emailTo }] } });
  }
  if (!link || link.contactId !== contactId) {
    await db.xeroContactLink.upsert({ where: { companyId_clientId: { companyId, clientId: client.id } }, create: { companyId, clientId: client.id, contactId }, update: { contactId } });
  }
  return contactId;
}

// ---------------------------------------------------------------------
// Pushing an invoice, and its sending
// ---------------------------------------------------------------------

async function onlineUrl(companyId: string, externalId: string) {
  const result = await xeroApi<{ OnlineInvoices?: { OnlineInvoiceUrl?: string }[] }>(companyId, "GET", `Invoices/${externalId}/OnlineInvoice`).catch(() => null);
  return result?.OnlineInvoices?.[0]?.OnlineInvoiceUrl ?? null;
}

/**
 * Xero's part of one approved invoice, each step only if it isn't done yet,
 * so it can be run again safely: make it in Xero (once, by its idempotency
 * key), then send it (Send with Xero) or mark it sent and keep its Pay now
 * link (the copy). A failure is written on the invoice and thrown.
 */
export async function pushInvoice(companyId: string, invoiceId: string): Promise<void> {
  const invoice = await invoiceToSend(companyId, invoiceId);
  if (!invoice || invoice.status === "VOID") return;
  try {
    let externalId = invoice.externalId;
    const connection = await connectionFor(companyId);
    if (!externalId) {
      if (!invoice.client) throw new XeroError("This invoice has no client, so Xero can't take it");
      const emailTo = invoice.sendWith === "XERO" && invoice.sendHow === "EMAIL" ? invoice.sentTo : null;
      const contactId = await contactFor(companyId, invoice.client, emailTo);
      const body = xeroInvoiceBody(invoice, { contactId, accountCode: connection.salesAccountCode, taxTypes: taxTypesOf(connection) });
      const result = await xeroApi<{ Invoices: XeroInvoice[] }>(companyId, "POST", "Invoices", { body: { Invoices: [body] }, idempotencyKey: `grid-invoice-${invoice.id}`, query: { summarizeErrors: "false" } });
      const made = result.Invoices[0];
      if (!made?.InvoiceID) throw new XeroError("Xero didn't make the invoice");
      await externalCreated(companyId, invoice.id, { provider: "xero", externalId: made.InvoiceID, externalNumber: made.InvoiceNumber ?? null, externalStatus: made.Status ?? null });
      externalId = made.InvoiceID;
    }

    if (invoice.sendWith === "XERO" && invoice.status === "WAITING") {
      if (invoice.sendHow === "EMAIL") {
        // Xero emails the contact, from Xero, with its own PDF (it has a daily limit on these).
        await xeroApi(companyId, "POST", `Invoices/${externalId}/Email`, { body: {} });
        await externalSent(companyId, invoice.id, `Emailed by Xero to ${invoice.sentTo}`);
      } else {
        await xeroApi(companyId, "POST", `Invoices/${externalId}`, { body: { Invoices: [{ InvoiceID: externalId, SentToContact: true }] } });
        await externalSent(companyId, invoice.id, "Marked sent in Xero (you're sending it yourself)");
      }
    }
    if (invoice.sendWith === "GRID_COPY_XERO") {
      // Grid sent it: mark Xero's copy sent, so Xero doesn't show it as unsent.
      await xeroApi(companyId, "POST", `Invoices/${externalId}`, { body: { Invoices: [{ InvoiceID: externalId, SentToContact: true }] } });
    }
    const url = await onlineUrl(companyId, externalId);
    if (url) await setExternalUrl(companyId, invoice.id, url);
    await setExternalError(companyId, invoice.id, null);
  } catch (error) {
    const message = isXeroError(error) ? error.message : (error as Error)?.message || "Something went wrong with Xero";
    await setExternalError(companyId, invoice.id, invoice.sendWith === "XERO" ? `Waiting for Xero: ${message}` : `Copy waiting for Xero: ${message}`);
    await noteError(companyId, message);
    throw error;
  }
}

/** "invoices.approved" and Try again: push it now; if that fails, the background tries again. */
export async function invoiceApproved(payload: { invoiceId: string }, companyId: string | null) {
  if (!companyId) return;
  await pushInvoice(companyId, payload.invoiceId).catch(async (error: unknown) => {
    if (isXeroError(error) && error.retry) await (await import("@grid/core")).app().jobs.send("xero.push", { companyId, invoiceId: payload.invoiceId });
    // Otherwise the reason is on the invoice, and the 30-minute check tries it again.
  });
}

/** "invoices.voided": void the copy in Xero too. */
export async function invoiceVoided(payload: { invoiceId: string }, companyId: string | null) {
  if (!companyId) return;
  const invoice = await voidedInvoice(companyId, payload.invoiceId);
  if (!invoice?.externalId || invoice.externalProvider !== "xero") return;
  try {
    await xeroApi(companyId, "POST", `Invoices/${invoice.externalId}`, { body: { Invoices: [{ InvoiceID: invoice.externalId, Status: "VOIDED" }] } });
    await setExternalError(companyId, invoice.id, null);
  } catch (error) {
    const message = isXeroError(error) ? error.message : (error as Error)?.message;
    await setExternalError(companyId, invoice.id, `Couldn't void the copy in Xero (${message}). Void it in Xero yourself.`);
  }
}

// ---------------------------------------------------------------------
// Reading back: the 30-minute check, webhooks, Check now
// ---------------------------------------------------------------------

/** Asks Xero about some invoices and brings their status and payments into Grid. */
async function readBack(companyId: string, invoices: { id: string; externalId: string }[]) {
  for (const group of chunks(invoices, 50)) {
    const result = await xeroApi<{ Invoices: XeroInvoice[] }>(companyId, "GET", "Invoices", { query: { IDs: group.map((invoice) => invoice.externalId).join(","), pageSize: "50" } });
    const byXeroId = new Map(result.Invoices.map((invoice) => [invoice.InvoiceID, invoice]));
    for (const invoice of group) {
      const found = byXeroId.get(invoice.externalId);
      if (found) await applyExternalState(companyId, invoice.id, stateFromXero(found));
    }
  }
}

/** One business: waiting invoices tried again, the rest read back. */
export async function checkCompany(companyId: string) {
  const connection = await db.xeroConnection.findUnique({ where: { companyId } });
  if (connection?.state !== "CONNECTED") return;
  const { inXero, waiting } = await invoicesToCheck(companyId);
  for (const invoiceId of waiting) await pushInvoice(companyId, invoiceId).catch(() => null);
  // Copies made but not yet marked sent (their Pay now link is missing too) get another go.
  const unfinished = await db.invoice.findMany({ where: { companyId, sendWith: "GRID_COPY_XERO", externalId: { not: null }, externalUrl: null, status: { not: "VOID" } }, select: { id: true }, take: 50 });
  for (const invoice of unfinished) await pushInvoice(companyId, invoice.id).catch(() => null);
  // And ones in Xero still waiting to be sent there (Send with Xero).
  try {
    await readBack(companyId, inXero);
    await db.xeroConnection.update({ where: { companyId }, data: { lastSyncAt: new Date() } });
  } catch (error) {
    await noteError(companyId, isXeroError(error) ? error.message : (error as Error)?.message || "Checking Xero failed");
    throw error;
  }
}

/** The 30-minute check (xero.sync), every connected business. */
export async function checkAll() {
  const connections = await db.xeroConnection.findMany({ where: { state: "CONNECTED" }, select: { companyId: true } });
  for (const { companyId } of connections) {
    // Only for businesses that still have the Block on.
    const on = await db.companyBlock.findFirst({ where: { companyId, blockId: MOD, enabled: true }, select: { blockId: true } });
    if (!on) continue;
    await checkCompany(companyId).catch((error: unknown) => console.error(`[xero] check for ${companyId} failed`, error));
  }
}

/** Check Xero now (Settings › Xero). */
export async function checkNow(ctx: RequestContext) {
  const companyId = requireCompany(ctx);
  try {
    await checkCompany(companyId);
  } catch (error) {
    if (isXeroError(error)) throw badRequest(error.message);
    throw error;
  }
  return getSettings(ctx);
}

/** One invoice a webhook said changed (xero.syncOne). */
export async function checkOne(companyId: string, invoiceId: string, externalId: string) {
  await readBack(companyId, [{ id: invoiceId, externalId }]);
}

/**
 * A webhook from Xero (POST /api/public/xero/webhook). It must be answered
 * within 5 seconds: 200 when the signature matches a business's webhook
 * key, 401 when it doesn't (that's also Xero's "intent to receive" check).
 * The work is queued, not done here.
 */
export async function webhook(raw: Uint8Array | null, signature: string | undefined) {
  if (!raw) return new Response(null, { status: 401 });
  const keyed = await db.xeroConnection.findMany({ where: { webhookKeyEnc: { not: null } }, select: { companyId: true, tenantId: true, webhookKeyEnc: true } });
  const matched = keyed.filter((connection) => webhookSignatureMatches(raw, signature, decryptSecret(connection.webhookKeyEnc!)));
  if (!matched.length) return new Response(null, { status: 401 });
  let events: { resourceId?: string; tenantId?: string; eventCategory?: string }[] = [];
  try {
    events = (JSON.parse(new TextDecoder().decode(raw)) as { events?: typeof events }).events ?? [];
  } catch {
    events = [];
  }
  const { app } = await import("@grid/core");
  for (const event of events) {
    if (event.eventCategory !== "INVOICE" || !event.resourceId) continue;
    // Only businesses whose key matched and who are connected to that organisation.
    if (!matched.some((connection) => connection.tenantId === event.tenantId)) continue;
    const invoice = await invoiceByExternalId("xero", event.resourceId);
    if (!invoice || !matched.some((connection) => connection.companyId === invoice.companyId)) continue;
    await app().jobs.send("xero.syncOne", { companyId: invoice.companyId, invoiceId: invoice.id, externalId: event.resourceId });
  }
  return new Response(null, { status: 200 });
}

/**
 * "invoices.sendAgain" (Send with Xero): Xero emails the invoice again to
 * the contact, as it did the first time. Failing throws, so Grid says so.
 */
export async function invoiceSendAgain(payload: { invoiceId: string }, companyId: string | null) {
  if (!companyId) return;
  const invoice = await externalOf(companyId, payload.invoiceId);
  if (!invoice?.externalId || invoice.externalProvider !== "xero") {
    await setExternalError(companyId, payload.invoiceId, "It isn't in Xero yet");
    throw new Error("Not in Xero yet");
  }
  try {
    await xeroApi(companyId, "POST", `Invoices/${invoice.externalId}/Email`, { body: {} });
  } catch (error) {
    // The reason goes on the invoice, where Send again reads it.
    await setExternalError(companyId, invoice.id, error instanceof Error ? error.message : "Xero said no");
    throw error;
  }
}
