import type { KnowledgeChunk, KnowledgeDoc, Listing } from "@/lib/types";
import { formatInr } from "@/lib/listings";
import { isOptOut, wantsHuman } from "@/agents/qualifier-agent";
import {
  isAffirmative,
  parseChoice,
  parseSlotRequest,
  wantsCancelVisit,
  wantsReschedule,
} from "@/modules/conversation/slot-parser";
import type { BookingState } from "@/modules/conversation/types";

export interface ScoredChunk {
  chunk: KnowledgeChunk;
  score: number;
  vectorScore: number;
  lexicalScore: number;
}

export interface ProjectCatalogEntry {
  docId: string;
  projectName: string;
  sourceTitle: string;
  sourceType: KnowledgeChunk["sourceType"];
  summary: string;
}

const globalForVectorCache = globalThis as unknown as {
  __ragVectorCache?: Map<string, Map<string, number[]>>;
};

function vectorCacheRoot(): Map<string, Map<string, number[]>> {
  if (!globalForVectorCache.__ragVectorCache) {
    globalForVectorCache.__ragVectorCache = new Map();
  }
  return globalForVectorCache.__ragVectorCache;
}

export function cacheChunkVectors(brokerId: string, chunks: KnowledgeChunk[]): void {
  if (!brokerId || !chunks.length) return;
  const root = vectorCacheRoot();
  let map = root.get(brokerId);
  if (!map) {
    map = new Map();
    root.set(brokerId, map);
  }
  for (const c of chunks) {
    if (c.brokerId === brokerId && c.id && Array.isArray(c.embedding) && c.embedding.length > 0) {
      map.set(c.id, c.embedding);
    }
  }
  if (map.size > 1000) {
    const excess = map.size - 1000;
    let i = 0;
    for (const k of map.keys()) {
      map.delete(k);
      if (++i >= excess) break;
    }
  }
}

export function hydrateChunksWithCachedVectors(
  brokerId: string,
  chunks: KnowledgeChunk[]
): { chunks: KnowledgeChunk[]; cacheMiss: boolean } {
  const map = vectorCacheRoot().get(brokerId);
  let cacheMiss = false;
  const hydrated = chunks.map((c) => {
    if (c.brokerId !== brokerId) return c;
    if (c.embedding && c.embedding.length > 0) {
      cacheChunkVectors(brokerId, [c]);
      return c;
    }
    const cached = map?.get(c.id);
    if (cached && cached.length > 0) {
      return { ...c, embedding: cached };
    }
    cacheMiss = true;
    return c;
  });
  return { chunks: hydrated, cacheMiss };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 0 ? dot / denom : 0;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

export function lexicalMatchScore(queryText: string, docText: string): number {
  const qTokens = [...new Set(tokenize(queryText))];
  if (!qTokens.length) return 0;
  const docLower = docText.toLowerCase();
  let hits = 0;
  for (const tok of qTokens) {
    if (docLower.includes(tok)) hits += 1;
  }
  return hits / qTokens.length;
}

const DISCOVERY_PATTERNS = [
  /^(hi+|hello+|hey+|hlo+|namaste+|good\s*(morning|afternoon|evening)|start|menu)\b/i,
  /\b(all\s+projects?|show\s*(me)?\s*(projects?|options?|properties|listings?|flats?|homes?|details?)|what\s*(projects?|options?|properties)|available\s*(projects?|units?|flats?)|project\s*list|showcase|catalog|brochure|kya\s*(hai|options)|dikhao|batao)\b/i,
];

/** True when the customer message is a greeting or broad inquiry asking to browse projects/options. */
export function isProjectDiscoveryQuery(queryText: string): boolean {
  const clean = queryText.trim();
  if (!clean) return false;
  return DISCOVERY_PATTERNS.some((re) => re.test(clean));
}

function extractProjectNameFromChunk(chunk: KnowledgeChunk): string {
  const m = chunk.text.match(/(?:^|\|\s*)Project:\s*([^\n|]+)/i);
  if (m && m[1]?.trim()) return m[1].trim();
  return chunk.sourceTitle || "Project";
}

/** Builds a deduplicated catalog of ALL projects & public listings strictly scoped to brokerId. */
export function buildProjectCatalog(args: {
  brokerId: string;
  chunks: KnowledgeChunk[];
  docs?: Pick<KnowledgeDoc, "id" | "brokerId" | "title" | "projectName" | "category" | "content">[];
  listings?: Listing[];
}): ProjectCatalogEntry[] {
  const { brokerId, chunks, docs = [], listings = [] } = args;
  const byDocId = new Map<string, ProjectCatalogEntry>();

  for (const d of docs) {
    if (d.brokerId !== brokerId) continue;
    const projectName = (d.projectName || d.title).trim();
    byDocId.set(d.id, {
      docId: d.id,
      projectName,
      sourceTitle: d.title,
      sourceType: d.category === "client_custom" ? "client_note" : "knowledge_doc",
      summary: d.content.replace(/\s+/g, " ").trim().slice(0, 260),
    });
  }

  for (const l of listings) {
    if (l.brokerId !== brokerId || l.availability !== "available") continue;
    const priceLabel = `${formatInr(l.priceInr)}${l.type === "rent" ? "/mo" : ""}`;
    byDocId.set(l.id, {
      docId: l.id,
      projectName: l.title,
      sourceTitle: l.title,
      sourceType: "listing",
      summary: `${l.bhk} BHK ${l.type === "buy" ? "For Sale" : "For Rent"} · ${l.area}${l.city ? `, ${l.city}` : ""} · ${priceLabel}`,
    });
  }

  for (const c of chunks) {
    if (c.brokerId !== brokerId) continue;
    if (byDocId.has(c.docId)) continue;
    byDocId.set(c.docId, {
      docId: c.docId,
      projectName: extractProjectNameFromChunk(c),
      sourceTitle: c.sourceTitle,
      sourceType: c.sourceType,
      summary: c.text.replace(/\s+/g, " ").trim().slice(0, 260),
    });
  }

  return Array.from(byDocId.values());
}

/** Selects up to maxDocs representative chunks covering distinct uploaded projects for discovery/greetings. */
export function selectShowcaseChunks(
  brokerId: string,
  chunks: KnowledgeChunk[],
  maxDocs = 8
): ScoredChunk[] {
  const seenDocs = new Set<string>();
  const picked: ScoredChunk[] = [];
  const sorted = [...chunks]
    .filter((c) => c.brokerId === brokerId)
    .sort((a, b) => a.chunkIndex - b.chunkIndex);

  for (const chunk of sorted) {
    if (seenDocs.has(chunk.docId)) continue;
    seenDocs.add(chunk.docId);
    picked.push({
      chunk,
      score: 0.75,
      vectorScore: 0,
      lexicalScore: 0.75,
    });
    if (picked.length >= maxDocs) break;
  }
  return picked;
}

/** Hybrid vector + lexical retrieval strictly scoped to a single brokerId, preserving multi-project diversity. */
export function retrieveRelevantChunks(args: {
  brokerId: string;
  chunks: KnowledgeChunk[];
  queryText: string;
  queryEmbedding?: number[];
  topK?: number;
  minScore?: number;
  diverseDocs?: boolean;
}): ScoredChunk[] {
  const {
    brokerId,
    chunks,
    queryText,
    queryEmbedding = [],
    topK = 6,
    minScore = 0.12,
    diverseDocs = true,
  } = args;

  const tenantChunks = chunks.filter((c) => c.brokerId === brokerId);
  const scored: ScoredChunk[] = tenantChunks.map((chunk) => {
    const vectorScore =
      queryEmbedding.length > 0 && chunk.embedding.length === queryEmbedding.length
        ? Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding))
        : 0;
    const lexicalScore = lexicalMatchScore(queryText, `${chunk.sourceTitle} ${chunk.text}`);
    const hasVectors = queryEmbedding.length > 0 && chunk.embedding.length === queryEmbedding.length;
    const score = hasVectors ? vectorScore * 0.72 + lexicalScore * 0.28 : lexicalScore;
    return { chunk, score, vectorScore, lexicalScore };
  });

  const filtered = scored
    .filter((s) => s.score >= minScore)
    .sort((a, b) => b.score - a.score);

  if (!diverseDocs || filtered.length <= 1) {
    return filtered.slice(0, topK);
  }

  // First pass: take top chunk from each distinct project/doc so multiple projects showcase
  const picked: ScoredChunk[] = [];
  const usedChunkIds = new Set<string>();
  const seenDocs = new Set<string>();

  for (const item of filtered) {
    if (!seenDocs.has(item.chunk.docId)) {
      seenDocs.add(item.chunk.docId);
      picked.push(item);
      usedChunkIds.add(item.chunk.id);
      if (picked.length >= topK) return picked;
    }
  }

  // Second pass: fill remaining capacity up to topK with next highest-scoring chunks
  for (const item of filtered) {
    if (usedChunkIds.has(item.chunk.id)) continue;
    picked.push(item);
    if (picked.length >= topK) break;
  }

  return picked.sort((a, b) => b.score - a.score);
}

/**
 * Returns false for deterministic WhatsApp actions (opt-out, human takeover request,
 * cancel/reschedule visit, or numbered/explicit IST slot pick while awaiting booking choice)
 * so those complete instantaneously (<50ms) without an LLM round-trip.
 */
export function shouldUseRagForWhatsAppMessage(args: {
  text: string;
  bookingStage?: BookingState["stage"] | null;
  offeredOptionsCount?: number;
}): boolean {
  const clean = args.text.trim();
  if (!clean) return false;
  if (isOptOut(clean) || wantsHuman(clean) || wantsCancelVisit(clean) || wantsReschedule(clean)) {
    return false;
  }
  const stage = args.bookingStage;
  if (stage === "awaiting_slot" || stage === "awaiting_reschedule_slot") {
    const maxOpts = args.offeredOptionsCount ?? 4;
    if (parseChoice(clean, maxOpts) !== null || parseSlotRequest(clean) !== null || isAffirmative(clean)) {
      return false;
    }
  }
  if (stage === "awaiting_listing_choice") {
    const maxOpts = args.offeredOptionsCount ?? 3;
    if (parseChoice(clean, maxOpts) !== null || isAffirmative(clean)) {
      return false;
    }
  }
  return true;
}
