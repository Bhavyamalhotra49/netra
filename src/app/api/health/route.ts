import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const publicDemo = path.resolve(process.cwd(), "public", "demo");
  const outDir = path.resolve(process.cwd(), "out");

  const hasAdWav =
    fs.existsSync(path.join(publicDemo, "ad-overflow.wav")) ||
    fs.existsSync(path.join(outDir, "checkpoint2-overflow-backup.wav")) ||
    fs.existsSync(path.join(outDir, "checkpoint2-hi.wav"));
  const hasActorWav =
    fs.existsSync(path.join(publicDemo, "actor-line.wav")) ||
    fs.existsSync(path.join(outDir, "actor-line-hi.wav"));

  return NextResponse.json({
    hasApiKey: Boolean(process.env.SARVAM_API_KEY),
    hasLocalAdWav: hasAdWav,
    hasLocalActorWav: hasActorWav,
  });
}
