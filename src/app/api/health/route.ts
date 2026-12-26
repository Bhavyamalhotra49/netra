import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const outDir = path.resolve(process.cwd(), "out");
  const hasLocalFallback =
    fs.existsSync(path.join(outDir, "checkpoint2-overflow-backup.wav")) ||
    fs.existsSync(path.join(outDir, "checkpoint2-hi.wav"));

  return NextResponse.json({
    hasApiKey: Boolean(process.env.SARVAM_API_KEY),
    hasLocalFallback,
  });
}
