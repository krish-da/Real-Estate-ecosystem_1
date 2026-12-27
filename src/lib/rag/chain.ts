import { RunnableLambda, RunnableSequence } from "@langchain/core/runnables";
import type { KnowledgeChunk, KnowledgeDoc, Listing, RagAnswer, RagCitation } from "@/lib/types";
import { stripPrivateFields } from "@/agents/responder-agent";
import {
  createStructuredInteraction,
  embedTextsWithGemini,
  GEMINI_TEXT_MODEL,
} from "@/lib/llm/gemini";
import {
  buildProjectCatalog,
  isProjectDiscoveryQuery,
  retrieveRelevantChunks,
  selectShowcaseChunks,
  type ProjectCatalogEntry,
  type ScoredChunk,
} from "./vector-store";

interface ChainInput {
  brokerId: string;
  brokerBusinessName: string;
  question: string;
  chunks: KnowledgeChunk[];
  docs?: Pick<KnowledgeDoc, "id" | "brokerId" | "title" | "projectName" | "category" | "content">[];
  listings: Listing[];
  clientContext?: string;
}

interface RetrievedState extends ChainInput {
  catalog: ProjectCatalogEntry[];
  scoredChunks: ScoredChunk[];
  discoveryMode: boolean;
  contextBlock: string;
}

const RAG_SYSTEM_PROMPT = `You are a strictly grounded WhatsApp Real Estate AI Assistant for a brokerage.
CRITICAL RULES:
1. KNOWLEDGE-BASE-ONLY: Answer ONLY using facts explicitly written in [BROKER PROJECT CATALOG] and [SOURCE N] blocks (the broker's uploaded project files and public listings). NEVER invent, guess, or use external web knowledge for prices, carpet area, amenities, RERA IDs, possession dates, payment plans, or project names.
2. ALL-PROJECTS SHOWCASE: When a customer greets ("Hi", "Hello") or asks generally about available projects/options/flats/prices, showcase ALL relevant/available projects from [BROKER PROJECT CATALOG] and [SOURCE N] clearly in crisp WhatsApp-friendly bullet points (Project Name, configuration/location/price/highlights strictly from KB). If they ask about one specific project, answer accurately from that project's sources.
3. MISSING INFORMATION: If the specific detail asked by the customer is NOT present in any provided Knowledge Base block, set "grounded" to false and politely state that this detail is not in the uploaded project Knowledge Base yet and the broker will confirm personally.
4. PRIVACY: NEVER expose private property owner names or owner phone numbers.`;

const RAG_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    answer: {
      type: "string",
      description:
        "Concise, WhatsApp-ready answer grounded strictly in the uploaded Knowledge Base sources.",
    },
    grounded: {
      type: "boolean",
      description: "True if answered from the Knowledge Base sources, false if info is missing.",
    },
    citedSourceIndices: {
      type: "array",
      items: { type: "integer" },
      description: "1-based indices of the [SOURCE N] blocks actually used.",
    },
  },
  required: ["answer", "grounded", "citedSourceIndices"],
};

export async function runGroundedRagChain(input: ChainInput): Promise<RagAnswer> {
  const started = Date.now();

  const retrieveStep = RunnableLambda.from(async (inp: ChainInput): Promise<RetrievedState> => {
    const catalog = buildProjectCatalog({
      brokerId: inp.brokerId,
      chunks: inp.chunks,
      docs: inp.docs,
      listings: inp.listings,
    });
    const discoveryMode = isProjectDiscoveryQuery(inp.question);

    let scoredChunks: ScoredChunk[] = [];
    const tenantChunks = inp.chunks.filter((c) => c.brokerId === inp.brokerId);

    if (tenantChunks.length > 0) {
      if (discoveryMode) {
        // Showcase all uploaded projects cleanly; augment with query match if non-trivial query
        const showcase = selectShowcaseChunks(inp.brokerId, tenantChunks, 8);
        let queryMatched: ScoredChunk[] = [];
        const hasEmbedded = tenantChunks.some((c) => c.embedding.length > 0);
        if (inp.question.trim().length > 6 && hasEmbedded) {
          const { embeddings } = await embedTextsWithGemini([inp.question]);
          queryMatched = retrieveRelevantChunks({
            brokerId: inp.brokerId,
            chunks: tenantChunks,
            queryText: inp.question,
            queryEmbedding: embeddings[0] ?? [],
            topK: 8,
            minScore: 0.08,
            diverseDocs: true,
          });
        }
        const merged = new Map<string, ScoredChunk>();
        for (const s of [...queryMatched, ...showcase]) {
          if (!merged.has(s.chunk.id)) merged.set(s.chunk.id, s);
        }
        scoredChunks = Array.from(merged.values()).slice(0, 10);
      } else {
        let queryEmbedding: number[] = [];
        const hasEmbeddedChunks = tenantChunks.some((c) => c.embedding.length > 0);
        if (hasEmbeddedChunks) {
          const { embeddings } = await embedTextsWithGemini([inp.question]);
          queryEmbedding = embeddings[0] ?? [];
        }
        scoredChunks = retrieveRelevantChunks({
          brokerId: inp.brokerId,
          chunks: tenantChunks,
          queryText: inp.question,
          queryEmbedding,
          topK: 8,
          minScore: 0.08,
          diverseDocs: true,
        });
      }
    }

    const contextLines: string[] = [];
    if (catalog.length > 0) {
      const catalogText = catalog
        .map(
          (p, i) =>
            `${i + 1}. *${p.projectName}* (${p.sourceTitle}): ${p.summary}`
        )
        .join("\n");
      contextLines.push(`[BROKER PROJECT CATALOG — ${catalog.length} PROJECTS]\n${catalogText}`);
    }

    scoredChunks.forEach((s, i) => {
      contextLines.push(
        `[SOURCE ${i + 1}] (${s.chunk.sourceType} · ${s.chunk.sourceTitle})\n${s.chunk.text}`
      );
    });

    if (inp.clientContext?.trim()) {
      contextLines.push(`[CLIENT CONTEXT]\n${inp.clientContext.trim()}`);
    }

    return {
      ...inp,
      catalog,
      scoredChunks,
      discoveryMode,
      contextBlock: contextLines.join("\n\n---\n\n"),
    };
  });

  const generateStep = RunnableLambda.from(async (state: RetrievedState): Promise<RagAnswer> => {
    if (state.catalog.length === 0 && state.scoredChunks.length === 0) {
      return {
        answer:
          `${state.brokerBusinessName} has no uploaded projects in the Knowledge Base yet. ` +
          `Upload a project file in Knowledge Base to showcase projects and answer buyers automatically.`,
        grounded: false,
        citations: [],
        model: GEMINI_TEXT_MODEL,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: Date.now() - started,
      };
    }

    if (state.scoredChunks.length === 0 && !state.discoveryMode) {
      const projectNames = state.catalog.map((p) => p.projectName).slice(0, 6).join(", ");
      return {
        answer:
          `I could not find "${state.question}" in ${state.brokerBusinessName}'s uploaded Knowledge Base` +
          (projectNames ? ` (Available projects: ${projectNames}). ` : ". ") +
          `Our team will confirm this detail personally shortly.`,
        grounded: false,
        citations: [],
        model: GEMINI_TEXT_MODEL,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: Date.now() - started,
      };
    }

    const prompt = [
      `Brokerage: ${state.brokerBusinessName}`,
      `Intent Mode: ${state.discoveryMode ? "ALL-PROJECTS SHOWCASE / DISCOVERY" : "SPECIFIC KNOWLEDGE QUERY"}`,
      `Knowledge Context:\n${state.contextBlock}`,
      `Customer WhatsApp Message:\n${state.question}`,
    ].join("\n\n");

    const res = await createStructuredInteraction<{
      answer: string;
      grounded: boolean;
      citedSourceIndices: number[];
    }>({
      input: prompt,
      systemInstruction: RAG_SYSTEM_PROMPT,
      schema: RAG_RESPONSE_SCHEMA,
      thinkingLevel: "minimal",
    });

    const cleanAnswer = stripPrivateFields(res.data.answer || "", state.listings);
    const usedIndices = new Set(
      (res.data.citedSourceIndices ?? []).filter(
        (n) => Number.isInteger(n) && n >= 1 && n <= state.scoredChunks.length
      )
    );
    const finalChunks =
      usedIndices.size > 0
        ? state.scoredChunks.filter((_, i) => usedIndices.has(i + 1))
        : state.scoredChunks.slice(0, 4);

    const citations: RagCitation[] = finalChunks.map((s) => ({
      docId: s.chunk.docId,
      sourceTitle: s.chunk.sourceTitle,
      sourceType: s.chunk.sourceType,
      score: Math.round(s.score * 100),
      excerpt: s.chunk.text.slice(0, 220),
    }));

    return {
      answer: cleanAnswer,
      grounded: Boolean(res.data.grounded) && (citations.length > 0 || state.catalog.length > 0),
      citations,
      model: res.model,
      tokensIn: res.tokensIn,
      tokensOut: res.tokensOut,
      latencyMs: Date.now() - started,
    };
  });

  const chain = RunnableSequence.from([retrieveStep, generateStep]);
  return chain.invoke(input);
}
