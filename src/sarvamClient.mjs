/**
 * Core Sarvam AI v2 Token Factory client (Node 18+ native fetch, zero deps)
 * Used as the foundation for our 10-language Indian AI pipeline.
 */

const SARVAM_BASE_URL = "https://api.sarvam.ai/v2";

export async function callSarvam105B({
  prompt,
  systemPrompt = "You are an expert Indian multilingual AI assistant. Respond concisely.",
  reasoningEffort = null,
}) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    throw new Error("Missing SARVAM_API_KEY environment variable.");
  }

  const startedAt = Date.now();
  const response = await fetch(`${SARVAM_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model: "sarvam-105b",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: prompt },
      ],
      reasoning_effort: reasoningEffort,
      max_tokens: 1024,
      temperature: 0.4,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Sarvam API error (${response.status}): ${errText}`);
  }

  const data = await response.json();
  return {
    model: "sarvam-105b",
    latencyMs: Date.now() - startedAt,
    content: data.choices?.[0]?.message?.content ?? "",
    usage: data.usage ?? null,
  };
}

// Direct CLI smoke test: SARVAM_API_KEY=sk_xxx node src/sarvamClient.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  callSarvam105B({
    prompt: "Summarize in 2 bullet points why native Indic AI outperforms English-first models for Indian SMBs.",
  })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
