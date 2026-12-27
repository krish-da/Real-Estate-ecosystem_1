import { NextRequest, NextResponse } from "next/server";
import { extractWithLlmOrFallback, llmConfigured, llmModel } from "@/lib/llm/provider";
import { isAuthorizedAgentRequest } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

/** Server-side extraction for the inbox simulator: uses the configured LLM
 * when LLM_API_KEY is set, otherwise the deterministic rule extractor.
 * Callers must authenticate with a verified Firebase ID token or x-agent-secret. */
export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAgentRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as {
    text?: unknown;
    areas?: unknown;
  } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return NextResponse.json({ error: "text required" }, { status: 400 });
  const { extracted, source } = await extractWithLlmOrFallback(
    text,
    Array.isArray(body?.areas) ? body.areas.map(String) : []
  );
  return NextResponse.json({
    extracted,
    source,
    llmConfigured: llmConfigured(),
    model: llmConfigured() ? llmModel() : null,
  });
}
