import fs from "node:fs";
import path from "node:path";
import { inspectWavBuffer } from "../src/audio/wavClock.mjs";
import { synthesizeExpressiveBeat } from "../src/sarvam/ttsClient.mjs";

function loadEnvLocal() {
  const envPath = path.resolve(".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const raw of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvLocal();

const demoDir = path.resolve("public", "demo");
const outDir = path.resolve("out");
fs.mkdirSync(demoDir, { recursive: true });

// Keep Scene 01 zero-cost by reusing already-generated Checkpoint 2 stems when present.
function copyIfMissing(candidates, destName) {
  const dest = path.join(demoDir, destName);
  if (fs.existsSync(dest)) {
    console.log(`skip  ${destName} (already exists)`);
    return true;
  }
  const src = candidates.find((p) => fs.existsSync(p));
  if (!src) return false;
  fs.copyFileSync(src, dest);
  const wav = inspectWavBuffer(fs.readFileSync(dest));
  console.log(`copy  ${destName} <- ${path.basename(src)} (${wav.durationMs} ms)`);
  return true;
}

copyIfMissing(
  [path.join(outDir, "checkpoint2-overflow-backup.wav"), path.join(outDir, "checkpoint2-hi.wav")],
  "varanasi-station-ad.wav"
);
copyIfMissing([path.join(outDir, "actor-line-hi.wav")], "varanasi-station-actor.wav");

// Duplicated from src/lib/scenes.ts so this script runs straight under Node without tsx.
const JOBS = [
  {
    file: "corridor-footsteps-ad.wav",
    text: "<fear>अँधेरे गलियारे में किसी के तेज़ कदमों की आवाज़ अचानक रुकती है और दरवाज़े की कुंडी हिलती है।</fear>",
    languageCode: "hi-IN",
    speaker: "simran_hi_latenight",
  },
  {
    file: "corridor-footsteps-actor.wav",
    text: "<fear>लाइटें फिर चली गईं... जनरेटर चेक करो।</fear>",
    languageCode: "hi-IN",
    speaker: "ratan_hi_latenight_warm",
  },
  {
    file: "rooftop-dawn-ad.wav",
    text: "<whisper>Before the city wakes, rain settles over the concrete parapet as a single lamp goes dark.</whisper>",
    languageCode: "en-IN",
    speaker: "simran_en_customer",
  },
  {
    file: "rooftop-dawn-actor.wav",
    text: "Did you actually leave the keys inside?",
    languageCode: "en-IN",
    speaker: "shubh_en_recovery",
  },
];

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("SARVAM_API_KEY missing in .env.local — skipping live synthesis for remaining stems.");
  process.exit(1);
}

for (const job of JOBS) {
  const dest = path.join(demoDir, job.file);
  if (fs.existsSync(dest)) {
    console.log(`skip  ${job.file} (already exists)`);
    continue;
  }
  const res = await synthesizeExpressiveBeat({
    apiKey,
    text: job.text,
    languageCode: job.languageCode,
    speaker: job.speaker,
    pace: 1.0,
  });
  fs.writeFileSync(dest, res.audioBuffer);
  const wav = inspectWavBuffer(res.audioBuffer);
  console.log(
    `saved ${job.file} · ${wav.durationMs} ms · ${res.latencyMs} ms latency · req ${res.requestId ?? "n/a"} · warnings ${JSON.stringify(res.warnings ?? [])}`
  );
}
