// HTML → PDF with headless Chromium (puppeteer-core). One browser is kept
// open and shared; each document gets its own page. In the Docker image
// Chromium is at /usr/bin/chromium-browser (CHROMIUM_PATH overrides).

import "server-only";
import puppeteer, { type Browser } from "puppeteer-core";
import type { ReactElement } from "react";
/**
 * A document component (DocShell…) as a complete HTML page. react-dom/server
 * is loaded when needed: Next won't let app code import it statically.
 */
export async function toHtml(doc: ReactElement): Promise<string> {
  const { renderToStaticMarkup } = await import("react-dom/server");
  return "<!doctype html>" + renderToStaticMarkup(doc);
}

let browser: Promise<Browser> | null = null;

function launch(): Promise<Browser> {
  return puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium-browser",
    headless: true,
    // The container has no user namespaces for Chromium's sandbox; it only
    // ever renders Grid's own HTML, with JavaScript off and no network.
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--font-render-hinting=none"],
  });
}

async function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = launch();
    browser.then((launched) => launched.on("disconnected", () => (browser = null))).catch(() => (browser = null));
  }
  return browser;
}

export interface PdfOptions {
  /** Small grey text in each page's footer, left side (page numbers go on the right). */
  footer?: string;
  /**
   * One page this size (inches), with no margins, header or footer and a
   * see-through background: for drawing over another PDF's page (plan
   * markups, docs/plans-block.md "Sharing plans"). Replaces A4 and the footer.
   */
  page?: { widthIn: number; heightIn: number };
  /** A4 on its side (the handover schedule). */
  landscape?: boolean;
  /**
   * Every page this size (inches), with no margins, header or footer, on
   * white: label sheets (asset tags), where each sticker must land exactly.
   */
  sheet?: { widthIn: number; heightIn: number };
  /** Paper size for normal documents (A4 unless a template says Letter). */
  format?: "A4" | "Letter";
  /** Page margins in mm: top, right, bottom, left (templates). */
  marginsMm?: [number, number, number, number];
  /** "Page x of y" on the right of the footer (on unless a template turns it off). */
  pageNumbers?: boolean;
}

/** The footer's text, escaped, with {page} and {pages} as Chromium's page counters. */
function footerHtml(text: string): string {
  const escaped = text.replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]!);
  return escaped.replace(/\{page\}/g, '<span class="pageNumber"></span>').replace(/\{pages\}/g, '<span class="totalPages"></span>');
}

export async function renderPdf(html: string, options: PdfOptions = {}): Promise<Buffer> {
  const pdfBrowser = await getBrowser();
  const page = await pdfBrowser.newPage();
  try {
    await page.setJavaScriptEnabled(false);
    // Only data: URLs (embedded logo, photos): nothing is fetched from anywhere.
    await page.setRequestInterception(true);
    page.on("request", (event) => (event.url().startsWith("data:") ? event.continue() : event.abort()));
    await page.setContent(html, { waitUntil: "load" });
    const [marginTop, marginRight, marginBottom, marginLeft] = options.marginsMm ?? [16, 14, 18, 14];
    const pdf = options.page
      ? await page.pdf({
          width: `${options.page.widthIn}in`,
          height: `${options.page.heightIn}in`,
          printBackground: true,
          omitBackground: true,
          margin: { top: 0, bottom: 0, left: 0, right: 0 },
          pageRanges: "1",
        })
      : options.sheet
        ? await page.pdf({
            width: `${options.sheet.widthIn}in`,
            height: `${options.sheet.heightIn}in`,
            printBackground: true,
            margin: { top: 0, bottom: 0, left: 0, right: 0 },
          })
        : await page.pdf({
      format: options.format ?? "A4",
      landscape: !!options.landscape,
      printBackground: true,
      margin: { top: `${marginTop}mm`, bottom: `${marginBottom}mm`, left: `${marginLeft}mm`, right: `${marginRight}mm` },
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: `<div style="width:100%;font-size:8px;color:#6b7280;padding:0 ${marginRight}mm 0 ${marginLeft}mm;display:flex;justify-content:space-between;gap:12px;font-family:sans-serif"><span>${footerHtml(options.footer ?? "")}</span>${options.pageNumbers === false ? "" : '<span style="white-space:nowrap">Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>'}</div>`,
    });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => {});
  }
}
