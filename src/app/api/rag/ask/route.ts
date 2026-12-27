import { NextRequest, NextResponse } from "next/server";
import { geminiConfigured } from "@/lib/llm/gemini";
import { runGroundedRagChain } from "@/lib/rag/chain";
import { hydrateChunksWithCachedVectors } from "@/lib/rag/vector-store";
import { authenticateAgentRequest } from "@/lib/firebase/server-auth";
import type { KnowledgeChunk, KnowledgeDoc, Listing } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const auth = await authenticateAgentRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!geminiConfigured()) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not configured on the server. Add your key in Settings -> Secrets to run grounded RAG queries.",
      },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  const brokerId = typeof body?.brokerId === "string" ? body.brokerId.trim() : "";
  const brokerBusinessName =
    typeof body?.brokerBusinessName === "string"
      ? body.brokerBusinessName.trim()
      : "Brokerage";

  if (!question || !brokerId) {
    return NextResponse.json(
      { error: "question and brokerId are required" },
      { status: 400 }
    );
  }

  if (auth.mode === "firebase" && auth.uid !== brokerId) {
    return NextResponse.json(
      { error: "Forbidden: brokerId does not match authenticated user" },
      { status: 403 }
    );
  }

  try {
    const rawChunks = Array.isArray(body?.chunks)
      ? (body.chunks as KnowledgeChunk[])
      : [];
    const { chunks, cacheMiss } = hydrateChunksWithCachedVectors(brokerId, rawChunks);
    if (body?.clientCached === true && cacheMiss) {
      return NextResponse.json({ needVectors: true }, { status: 409 });
    }

    const docs = Array.isArray(body?.docs)
      ? (body.docs as Pick<
          KnowledgeDoc,
          "id" | "brokerId" | "title" | "projectName" | "category" | "content"
        >[])
      : [];
    const listings = Array.isArray(body?.listings)
      ? (body.listings as Listing[])
      : [];
    const clientContext =
      typeof body?.clientContext === "string" ? body.clientContext : undefined;

    const result = await runGroundedRagChain({
      brokerId,
      brokerBusinessName,
      question,
      chunks,
      docs,
      listings,
      clientContext,
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `RAG execution failed: ${msg}` },
      { status: 502 }
    );
  }
}
