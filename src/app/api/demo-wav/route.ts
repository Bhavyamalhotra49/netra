import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const track = request.nextUrl.searchParams.get("track");
  const publicDemo = path.resolve(process.cwd(), "public", "demo");
  const outDir = path.resolve(process.cwd(), "out");

  let candidates: string[];
  if (track === "ad") {
    candidates = [
      path.join(publicDemo, "ad-overflow.wav"),
      path.join(outDir, "checkpoint2-overflow-backup.wav"),
      path.join(outDir, "checkpoint2-hi.wav"),
    ];
  } else if (track === "actor") {
    candidates = [
      path.join(publicDemo, "actor-line.wav"),
      path.join(outDir, "actor-line-hi.wav"),
    ];
  } else {
    return NextResponse.json({ error: "Invalid track parameter" }, { status: 400 });
  }

  const targetPath = candidates.find((p) => fs.existsSync(p));
  if (!targetPath) {
    return NextResponse.json({ error: "Preview stem not present" }, { status: 404 });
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
