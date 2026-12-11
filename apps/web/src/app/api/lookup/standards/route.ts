// Search every Standards library the business has on (Blocks answering the
// core standardsLookup hook, docs/standards-block.md): GET
// /api/lookup/standards?text=3.7.2&job=<project id>. The shared picker
// (StandardsPicker in @grid/ui) on quote, Kit and invoice lines and Checklist
// items asks here, so those Blocks don't depend on the Standards Block.

import { NextResponse, type NextRequest } from "next/server";
import { registry } from "@/blocks";
import { getContext } from "@/lib/context";

export async function GET(request: NextRequest) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: { code: "unauthorised", message: "Sign in required" } }, { status: 401 });
  const text = (request.nextUrl.searchParams.get("text") ?? "").trim().slice(0, 200);
  const projectId = request.nextUrl.searchParams.get("job") || null;
  if (!text) return NextResponse.json([]);
  const found = [];
  for (const block of registry.blocks) {
    if (!block.standardsLookup || !ctx.enabledBlocks.has(block.id)) continue;
    try {
      const hook = await block.standardsLookup();
      for (const clause of await hook.search(ctx, text, { projectId })) found.push({ ...clause, sourceBlockId: block.id, openUrl: hook.open(clause.reference) });
    } catch (error) {
      console.error(`[standards lookup] ${block.id} failed`, error);
    }
  }
  return NextResponse.json(found);
}
