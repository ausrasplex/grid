import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone", // small Docker image for Unraid
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: [
    "@grid/core",
    "@grid/db",
    "@grid/ui",
    "@grid/block-users",
    "@grid/block-themes",
    "@grid/block-companies",
    "@grid/block-clients",
    "@grid/block-materials",
    "@grid/block-credentials",
    "@grid/block-sites",
    "@grid/block-projects",
    "@grid/block-photos",
    "@grid/block-templates",
    "@grid/block-signatures",
    "@grid/block-plans",
    "@grid/block-markups",
    "@grid/block-signoffs",
    "@grid/block-checklists",
    "@grid/block-quotes",
    "@grid/block-kits",
    "@grid/block-documents",
    "@grid/block-handover",
    "@grid/block-reports",
    "@grid/block-standards",
    "@grid/block-analytics",
    "@grid/block-invoices",
    "@grid/block-xero",
    "@grid/block-assets",
    "@grid/block-workerassets",
    "@grid/block-scheduling",
    "@grid/block-sending",
    "@grid/block-home",
  ],
  // Loaded from node_modules at run time rather than bundled.
  serverExternalPackages: ["pg-boss", "sharp", "puppeteer-core", "@signpdf/signpdf", "@signpdf/signer-p12", "@signpdf/placeholder-pdf-lib", "node-forge", "pdf-lib"],
  // Short public addresses (docs/quotations-block.md §6b).
  async rewrites() {
    return [
      { source: "/q/:token", destination: "/p/quotes/q/:token" },
      { source: "/s/:token", destination: "/p/plans/s/:token" },
      { source: "/h/:token", destination: "/p/handover/h/:token" },
      { source: "/w/:token", destination: "/p/credentials/w/:token" },
      // An approved invoice and its photos and files, opened with an emailed code (docs/invoices-block.md §3d).
      { source: "/i/:token", destination: "/p/invoices/i/:token" },
      { source: "/verify", destination: "/p/signatures/verify" },
      // Settings › Brands is drawn by the Materials Block (docs/materials-block.md "Brands page").
      { source: "/brands", destination: "/materials/brands" },
      { source: "/verify/:code", destination: "/p/signatures/verify/:code" },
      // A site's pages (site, building, level) are drawn by the jobs Block
      // but shown at /sites/<site>/... (docs/navigation.md §8). /sites/new
      // and /sites/<site>/structure, /notes and /settings stay with the Sites Block.
      { source: "/sites/:site((?!new$)[^/]+)", destination: "/jobs/site/:site" },
      { source: "/sites/:site((?!new$)[^/]+)/:next((?!structure$|notes$|notes/|settings$)[^/]+)/:rest*", destination: "/jobs/site/:site/:next/:rest*" },
    ];
  },
  // Block pages used to live under /b/<block id>/...; old links and
  // bookmarks still land on the right page (docs/navigation.md §8).
  // Not permanent, so browsers don't remember it if /b is ever reused.
  async redirects() {
    return [
      { source: "/b/projects/:path*", destination: "/jobs/:path*", permanent: false },
      { source: "/b/companies/:path*", destination: "/business/:path*", permanent: false },
      { source: "/b/:path*", destination: "/:path*", permanent: false },
      // My tickets & licences was renamed Wallet (Nov 2026).
      { source: "/tickets", destination: "/wallet", permanent: false },
    ];
  },
  async headers() {
    const privateHeaders = [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "Cache-Control", value: "private, no-store" },
    ];
    return [
      { source: "/q/:path*", headers: privateHeaders },
      { source: "/s/:path*", headers: privateHeaders },
      { source: "/h/:path*", headers: privateHeaders },
      { source: "/w/:path*", headers: privateHeaders },
      { source: "/p/:path*", headers: privateHeaders },
      { source: "/verify/:path*", headers: privateHeaders },
      { source: "/api/public/:path*", headers: privateHeaders },
    ];
  },
};

export default config;
