import { NextRequest, NextResponse } from "next/server";
import {
  listingToLangChainDocs,
  splitKnowledgeDocToLangChainDocs,
} from "@/lib/rag/splitter";
import {
  embedTextsWithGemini,
  GEMINI_EMBEDDING_MODEL,
  geminiConfigured,
} from "@/lib/llm/gemini";
import { authenticateAgentRequest } from "@/lib/firebase/server-auth";
import type { KnowledgeCategory, Listing } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const auth = await authenticateAgentRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  try {
    let lcDocs;
    if (body.kind === "listing" && body.listing) {
      const listing = body.listing as Listing;
      if (auth.mode === "firebase" && listing.brokerId && listing.brokerId !== auth.uid) {
        return NextResponse.json(
          { error: "Forbidden: listing brokerId mismatch" },
          { status: 403 }
        );
      }
      lcDocs = await listingToLangChainDocs(listing);
    } else if (body.kind === "knowledge_doc" && body.doc) {
      const d = body.doc as {
        id: string;
        brokerId: string;
        title: string;
        category: KnowledgeCategory;
        projectName: string;
        content: string;
      };
      if (auth.mode === "firebase" && d.brokerId !== auth.uid) {
        return NextResponse.json(
          { error: "Forbidden: document brokerId mismatch" },
          { status: 403 }
        );
      }
      if (!d.title || !d.content || d.content.trim().length < 10) {
        return NextResponse.json(
          { error: "Document title and content (min 10 chars) are required" },
          { status: 400 }
        );
      }
      lcDocs = await splitKnowledgeDocToLangChainDocs(d);
    } else {
      return NextResponse.json(
        { error: "Unsupported indexing payload" },
        { status: 400 }
      );
    }

    const texts = lcDocs.map((d) => d.pageContent);
    let embeddings: number[][] = texts.map(() => []);
    let embeddingModel = "lexical-only";
    let embedded = false;

    if (geminiConfigured() && texts.length > 0) {
      try {
        const res = await embedTextsWithGemini(texts);
        if (res.embeddings.length === texts.length) {
          embeddings = res.embeddings;
          embeddingModel = res.model;
          embedded = true;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return NextResponse.json(
          { error: `Gemini embedding failed: ${msg}` },
          { status: 502 }
        );
      }
    }

    const chunks = lcDocs.map((d, i) => ({
      docId: String(d.metadata.docId ?? ""),
      sourceTitle: String(d.metadata.sourceTitle ?? ""),
      sourceType:
        (d.metadata.sourceType as "knowledge_doc" | "listing" | "client_note") ??
        "knowledge_doc",
      chunkIndex: Number(d.metadata.chunkIndex ?? i),
      text: d.pageContent,
      embedding: embeddings[i] ?? [],
    }));

    return NextResponse.json({
      chunks,
      embedded,
      embeddingModel: embedded ? GEMINI_EMBEDDING_MODEL : embeddingModel,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
