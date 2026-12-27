import { NextRequest, NextResponse } from "next/server";
import { summarizeReportOrFallback } from "@/lib/llm/provider";
import { isAuthorizedAgentRequest } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";

/** Optional LLM rewording of the deterministic owner report.
 * Without LLM env, returns the original text (source: deterministic). */
export async function POST(req: NextRequest) {
  if (!(await isAuthorizedAgentRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { whatsappText } = await req.json().catch(() => ({}));
  if (typeof whatsappText !== "string" || !whatsappText) {
    return NextResponse.json({ error: "whatsappText required" }, { status: 400 });
  }
  return NextResponse.json(await summarizeReportOrFallback(whatsappText));
}
