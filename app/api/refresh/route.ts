// POST /api/refresh — force a live re-fetch (bypasses the 15-min cache).
import { NextResponse } from "next/server";
import { ensureDataset } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function POST() {
  const ds = await ensureDataset(true);
  return NextResponse.json({
    ok: true,
    source: ds.source,
    fetchedAt: ds.fetchedAt ?? null,
    warning: ds.warning ?? null,
  });
}
