import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const track = request.nextUrl.searchParams.get("track");
  const outDir = path.resolve(process.cwd(), "out");

  let targetPath: string | null = null;
  if (track === "ad") {
    const backup = path.join(outDir, "checkpoint2-overflow-backup.wav");
    const latest = path.join(outDir, "checkpoint2-hi.wav");
    if (fs.existsSync(backup)) targetPath = backup;
    else if (fs.existsSync(latest)) targetPath = latest;
  } else if (track === "actor") {
    const actor = path.join(outDir, "actor-line-hi.wav");
    if (fs.existsSync(actor)) targetPath = actor;
  } else {
    return NextResponse.json({ error: "Invalid track parameter" }, { status: 400 });
  }

  if (!targetPath) {
    return NextResponse.json({ error: "Local preview stem not present" }, { status: 404 });
  }

  const buffer = fs.readFileSync(targetPath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(buffer.length),
      "Cache-Control": "no-store",
    },
  });
}
