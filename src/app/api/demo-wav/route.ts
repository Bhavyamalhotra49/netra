import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { SCENE_ID_SET } from "@/lib/scenes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const track = request.nextUrl.searchParams.get("track");
  const sceneId = request.nextUrl.searchParams.get("scene") || "varanasi-station";

  if ((track !== "ad" && track !== "actor") || !SCENE_ID_SET.has(sceneId)) {
    return NextResponse.json({ error: "Invalid stem request" }, { status: 400 });
  }

  const publicDemo = path.resolve(process.cwd(), "public", "demo");
  const outDir = path.resolve(process.cwd(), "out");

  const candidates = [path.join(publicDemo, `${sceneId}-${track}.wav`)];
  if (sceneId === "varanasi-station" && track === "ad") {
    candidates.push(
      path.join(publicDemo, "ad-overflow.wav"),
      path.join(outDir, "checkpoint2-overflow-backup.wav"),
      path.join(outDir, "checkpoint2-hi.wav")
    );
  } else if (sceneId === "varanasi-station" && track === "actor") {
    candidates.push(
      path.join(publicDemo, "actor-line.wav"),
      path.join(outDir, "actor-line-hi.wav")
    );
  }

  const hit = candidates.find((p) => fs.existsSync(p));
  if (!hit) {
    return NextResponse.json({ error: "Stem not found" }, { status: 404 });
  }

  const buffer = fs.readFileSync(hit);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "audio/wav",
      "Content-Length": String(buffer.length),
      "Cache-Control": "no-store",
    },
  });
}
