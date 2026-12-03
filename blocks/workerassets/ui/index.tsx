// My Assets pages (docs/worker-assets-block.md), laid out like Docket's
// Fixtures and Company Assets:
//   /my-assets                        your tools: cards by category, search, In use / Lent out / Due / Archived
//   /my-assets/<id>                   one tool: name and ⋯ menu; a summary line with the product link;
//                                     Details beside Lent to, Parts, Works with and the Tag; then Service (when on),
//                                     Prices, and Manuals, links and documents
//   /my-assets/<id>/file/<fileId>     a manual, receipt or photo shown inside Grid
//   /my-assets/settings               Tag settings: what someone else sees when they scan your tag
//   /p/workerassets/tag/<code>        the public "This belongs to…" page for someone else's scan
// Panel: rows in Home's Needs attention (home.attention) for a test due or a tool late back.

import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ChevronLeft, ExternalLink, Phone } from "lucide-react";
import { isHttpError, notFound, type RequestContext } from "@grid/core";
import { db } from "@grid/db";
import { Alert, AttentionRow, PageViewer, Section, Stack, buttonVariants, cn, type BlockPages, type BlockPanels, type PublicPages } from "@grid/ui";
import { documentsFor, getAsset, loansFor, myAssets, partsFor, publicTag, tagCodeOf, tagSettings, worksWithFor } from "../service";
import { serviceAttention, serviceFor } from "../servicing";
import { pricesFor } from "../prices";
import { tagSvg } from "../stickers";
import { viewFile } from "../viewer";
import { AssetMenu } from "./AssetMenu";
import { DocumentsCard, type DocumentJson } from "./DocumentsCard";
import { LoanCard, type LoanJson } from "./LoanCard";
import { MyAssets } from "./MyAssets";
import { PartsCard, type PartJson } from "./PartsCard";
import { PricesCard, type PriceSourceJson } from "./PricesCard";
import { ServiceCard, type CheckJson, type RoutineJson } from "./ServiceCard";
import { AssetTile, Chip, WARRANTY_TONE, type AssetJson } from "./shared";
import { TagCard } from "./TagCard";
import { TagSettings, type TagSettingsJson } from "./TagSettings";
import { WorksWithCard, type LinkedJson } from "./WorksWithCard";
import { dayText, money, photoUrl } from "./format";

/** Dates → strings, the way they reach a client component anyway. */
const json = <T,>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

export const pages: BlockPages = {
  settings: async ({ ctx }) => {
    const [settings, user] = await Promise.all([tagSettings(ctx), db.user.findUnique({ where: { id: ctx.userId }, select: { name: true } })]);
    return <TagSettings initial={json<TagSettingsJson>(settings)} name={user?.name ?? "you"} />;
  },
  "": async ({ ctx, params: [first, second, third, extra] }) => {
    if (extra || (second && second !== "file") || (second === "file" && !third)) throw notFound("Page not found");
    if (first && third) return <FilePage ctx={ctx} assetId={first} fileId={third} />;
    if (first) return <AssetPage ctx={ctx} assetId={first} />;
    return <MyAssets initial={json<AssetJson[]>(await myAssets(ctx))} />;
  },
};

/** The round back button and the title, with the ⋯ menu on the right (Docket's PageTitle). */
function TitleRow({ back, backLabel, title, children }: { back: string; backLabel: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-3 sm:mb-6">
      <a href={back} aria-label={backLabel} className="flex size-touch shrink-0 items-center justify-center rounded-full bg-card hover:bg-hover">
        <ChevronLeft className="size-5" />
      </a>
      <h1 className="min-w-0 flex-1 truncate text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {children}
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <>
      <dt className="font-semibold text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 break-words", !value && "text-muted-foreground", mono && value && "font-mono text-[13px]")}>{value || "—"}</dd>
    </>
  );
}

async function FilePage({ ctx, assetId, fileId }: { ctx: RequestContext; assetId: string; fileId: string }) {
  const file = await viewFile(ctx, assetId, fileId);
  return (
    <>
      <TitleRow back={`/my-assets/${assetId}#documents`} backLabel="Back to the tool" title={file.title} />
      {file.kind === "pdf" ? (
        <PageViewer title={file.title} pages={file.pages.map(([width, height], index) => ({ src: `/api/workerassets/${assetId}/files/${fileId}/pages/${file.level}/p${index + 1}.jpg`, width, height }))} />
      ) : file.kind === "image" ? (
        <PageViewer title={file.title} pages={[{ src: photoUrl(fileId, "display"), width: 0, height: 0 }]} />
      ) : (
        <Section>
          <p className="text-sm text-muted-foreground">Grid can&apos;t show this kind of file. Download it to open it.</p>
        </Section>
      )}
    </>
  );
}

async function AssetPage({ ctx, assetId }: { ctx: RequestContext; assetId: string }) {
  let asset;
  try {
    asset = await getAsset(ctx, assetId);
  } catch (error) {
    if (!isHttpError(error) || error.status !== 404) throw error;
    // Someone else's tool (a scanned tag): they see who it belongs to, nothing more.
    const code = await tagCodeOf(assetId);
    if (code) redirect(`/p/workerassets/tag/${code}`);
    throw error;
  }
  const [qr, parts, worksWith, loans, service, prices, documents] = await Promise.all([
    tagSvg(ctx, assetId),
    partsFor(ctx, assetId),
    worksWithFor(ctx, assetId),
    loansFor(ctx, assetId),
    serviceFor(ctx, assetId),
    pricesFor(ctx, assetId),
    documentsFor(ctx, assetId),
  ]);
  const makeModel = [asset.make, asset.model].filter(Boolean).join(" ");
  const showParts = asset.partsEnabled || parts.length > 0;
  const showService = asset.serviceEnabled || service.checks.length > 0;
  const overdue = asset.serviceEnabled ? service.routines.filter((routine) => routine.mustPass && routine.due.tone === "overdue") : [];

  return (
    <>
      <TitleRow back="/my-assets" backLabel="Back to My Assets" title={asset.name}>
        <AssetMenu asset={json<AssetJson>(asset)} />
      </TitleRow>
      <Stack>
        {asset.archived && <Alert variant="notice" heading="Archived">It&apos;s off your list, with its history kept. Its tag still opens this page. Put it back from the ⋯ menu.</Alert>}
        {overdue.length > 0 && (
          <div role="alert" className="rounded-xl bg-destructive/15 p-4">
            <p className="text-lg font-bold">{overdue.map((routine) => routine.name).join(" and ")} overdue</p>
            <p className="text-sm">Due {overdue.map((routine) => dayText(routine.due.dueOn)).join(" and ")}. Sites check tags, so get it done before you take it in.</p>
          </div>
        )}

        {/* Summary: what it is, and the product link */}
        <div className="flex flex-wrap items-center gap-3">
          {asset.photoFileId ? (
            <a href={photoUrl(asset.photoFileId, "original")} aria-label="Open the photo">
              <AssetTile icon={asset.categoryIcon} photoFileId={asset.photoFileId} className="size-14" />
            </a>
          ) : (
            <AssetTile icon={asset.categoryIcon} className="size-14" />
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-bold">{makeModel || asset.categoryName}</span>
            <span className="text-sm font-medium text-muted-foreground">{[makeModel ? asset.categoryName : null, `Tool No. ${asset.number}`].filter(Boolean).join(" · ")}</span>
          </div>
          {asset.productUrl && (
            <a href={asset.productUrl} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants(), "w-full rounded-full sm:w-auto")}>
              <ExternalLink /> Product page
            </a>
          )}
        </div>

        <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-2">
          <Section title="Details">
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2.5 text-sm">
              <Row label="Tool No." value={String(asset.number)} />
              <Row label="Category" value={asset.categoryName} />
              <Row label="Make" value={asset.make} />
              <Row label="Model" value={asset.model} mono />
              <Row label="Serial" value={asset.serial} mono />
              {asset.store && <Row label="Where bought" value={asset.store} />}
              <Row label="Bought" value={dayText(asset.purchasedOn)} />
              <dt className="font-semibold text-muted-foreground">Warranty</dt>
              <dd>
                <Chip tone={WARRANTY_TONE[asset.warranty.tone]}>{asset.warranty.text}</Chip>
              </dd>
              <Row label="Price paid" value={money(asset.purchasePrice)} />
              <Row label="Replacement" value={asset.replacementValue ? `${money(asset.replacementValue)}${asset.replacementFromPrices ? " (cheapest price)" : ""}` : null} />
            </dl>
            {asset.notes && <p className="mt-4 rounded-xl bg-muted px-4 py-3 text-sm whitespace-pre-line">{asset.notes}</p>}
          </Section>

          <Stack>
            <LoanCard asset={json<AssetJson>(asset)} loans={json<LoanJson[]>(loans)} />
            {showParts && <PartsCard assetId={asset.id} defaultMake={asset.make ?? ""} parts={json<PartJson[]>(parts)} />}
            <WorksWithCard assetId={asset.id} linked={json<LinkedJson[]>(worksWith.linked)} others={json<LinkedJson[]>(worksWith.others)} />
            <TagCard assetId={asset.id} number={asset.number} tagCode={asset.tagCode} qr={qr} />
          </Stack>
        </div>

        {showService && <ServiceCard assetId={asset.id} routines={json<RoutineJson[]>(service.routines)} checks={json<CheckJson[]>(service.checks)} />}
        <PricesCard assetId={asset.id} sources={json<PriceSourceJson[]>(prices.sources)} cheapest={prices.cheapest} followsPrices={asset.replacementFromPrices} />
        <DocumentsCard assetId={asset.id} assetName={asset.name} documents={json<DocumentJson[]>(documents.documents)} parts={parts.map((part) => ({ id: part.id, name: part.name }))} copies={documents.copies} />
      </Stack>
    </>
  );
}

/** Someone else scanned a worker's tag: who it belongs to, and how to get it back. Nothing else. */
export const publicPages: PublicPages = {
  tag: async ({ params: [code] }) => {
    const tag = code ? await publicTag(code) : null;
    if (!tag) {
      return (
        <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-2 px-4 py-10">
          <h1 className="text-xl font-bold">That tag isn&apos;t working</h1>
          <p className="text-muted-foreground">It may have been replaced with a new one. Ask whoever owns the tool.</p>
        </main>
      );
    }
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 py-10">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Tool No. {tag.number}</p>
        <h1 className="text-2xl font-bold">{tag.name}</h1>
        <p className="text-lg">This belongs to {tag.ownerName ?? "a Grid user"}.</p>
        {tag.message && <p className="rounded-xl bg-card p-4 whitespace-pre-line">{tag.message}</p>}
        {tag.contactPhone && (
          <a href={`tel:${tag.contactPhone.replace(/\s/g, "")}`} className={cn(buttonVariants({ size: "lg" }), "self-start rounded-full")}>
            <Phone /> Ring {tag.contactPhone}
          </a>
        )}
        <p className="text-sm text-muted-foreground">Is it yours? Sign in to Grid to open it.</p>
      </main>
    );
  },
};

export const panels: BlockPanels = {
  // Home's Needs attention: your own tools with a test overdue or due soon, and tools late back from a loan.
  "home.attention": async ({ ctx }) => {
    const [due, tools] = await Promise.all([serviceAttention(ctx), myAssets(ctx)]);
    const lateBack = tools.filter((tool) => tool.loan?.late);
    if (!due.length && !lateBack.length) return null;
    const todayIs = new Date().toISOString().slice(0, 10);
    return (
      <>
        {due.map((tool) => {
          const dueOn = tool.nextServiceDue!.toISOString().slice(0, 10);
          const late = dueOn < todayIs;
          return (
            <AttentionRow
              key={tool.id}
              title={`${tool.name} (No. ${tool.number})`}
              badge={late ? "Overdue" : "Test due"}
              tone={late ? "destructive" : "warning"}
              description={late ? `Test & tag was due ${dayText(dueOn)}.` : `Test & tag due ${dayText(dueOn)}.`}
              href={`/my-assets/${tool.id}`}
            />
          );
        })}
        {lateBack.map((tool) => (
          <AttentionRow key={tool.id} title={`${tool.name} (No. ${tool.number})`} badge="Late back" tone="warning" description={`${tool.loan!.text}.`} href={`/my-assets/${tool.id}`} />
        ))}
      </>
    );
  },
};
