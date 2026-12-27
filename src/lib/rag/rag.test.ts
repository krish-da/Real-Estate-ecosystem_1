import test from "node:test";
import assert from "node:assert/strict";
import { splitKnowledgeDocToLangChainDocs, listingToLangChainDocs } from "./splitter";
import {
  buildProjectCatalog,
  cacheChunkVectors,
  cosineSimilarity,
  hydrateChunksWithCachedVectors,
  isProjectDiscoveryQuery,
  lexicalMatchScore,
  retrieveRelevantChunks,
  selectShowcaseChunks,
  shouldUseRagForWhatsAppMessage,
} from "./vector-store";
import type { KnowledgeChunk, Listing } from "@/lib/types";

test("splitKnowledgeDocToLangChainDocs includes header metadata and maps client_custom to client_note", async () => {
  const docs = await splitKnowledgeDocToLangChainDocs({
    id: "kdoc_1",
    brokerId: "broker_a",
    title: "Lodha Belmondo Payment Schedule",
    category: "client_custom",
    projectName: "Lodha Belmondo",
    content:
      "Booking amount is Rs 5 Lakh. 20:80 subvention scheme applies until possession in December 2027.",
  });

  assert.ok(docs.length >= 1);
  assert.match(docs[0].pageContent, /Title: Lodha Belmondo Payment Schedule/);
  assert.match(docs[0].pageContent, /Project: Lodha Belmondo/);
  assert.equal(docs[0].metadata.sourceType, "client_note");
  assert.equal(docs[0].metadata.brokerId, "broker_a");
  assert.equal(docs[0].metadata.chunkIndex, 0);
});

test("listingToLangChainDocs strips private ownerName and ownerPhone before indexing", async () => {
  const listing: Listing = {
    id: "lst_101",
    brokerId: "broker_a",
    title: "Skyline Heights 3 BHK Garden View",
    type: "buy",
    bhk: 3,
    priceInr: 18500000,
    area: "Baner",
    city: "Pune",
    furnishing: "semi",
    availability: "available",
    description: "East-facing corner apartment with 2 covered parking slots and clubhouse access.",
    ownerName: "Secret Owner Rajesh",
    ownerPhone: "+919988776655",
    publicLocation: "Near Pancard Club Road, Baner",
    locationIsPublic: true,
    photoUrl: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  const docs = await listingToLangChainDocs(listing);
  assert.ok(docs.length >= 1);
  const combined = docs.map((d) => d.pageContent).join("\n");
  assert.match(combined, /Skyline Heights 3 BHK Garden View/);
  assert.match(combined, /Baner, Pune/);
  assert.doesNotMatch(combined, /Secret Owner Rajesh/);
  assert.doesNotMatch(combined, /9988776655/);
  assert.equal(docs[0].metadata.sourceType, "listing");
});

test("cosineSimilarity and lexicalMatchScore compute expected bounds", () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([], [1, 0]), 0);

  const lex = lexicalMatchScore("rera number baner possession", "RERA number P52100012345 possession Baner");
  assert.equal(lex, 1);
  assert.equal(lexicalMatchScore("swimming pool", "parking and lift available"), 0);
});

test("retrieveRelevantChunks strictly isolates tenants and ranks hybrid matches", () => {
  const chunks: KnowledgeChunk[] = [
    {
      id: "c1",
      brokerId: "broker_a",
      docId: "d1",
      sourceTitle: "Kothrud Residency Brochure",
      sourceType: "knowledge_doc",
      chunkIndex: 0,
      text: "MahaRERA registration P52100099999. Possession December 2027. Amenities include rooftop gym.",
      embedding: [0.9, 0.1, 0],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "c2",
      brokerId: "broker_a",
      docId: "d2",
      sourceTitle: "Parking Policy",
      sourceType: "knowledge_doc",
      chunkIndex: 0,
      text: "Two mechanical stack parking bays included for 4 BHK residences.",
      embedding: [0.1, 0.9, 0],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "c_other_tenant",
      brokerId: "broker_b",
      docId: "d3",
      sourceTitle: "Competitor Secret Brochure",
      sourceType: "knowledge_doc",
      chunkIndex: 0,
      text: "MahaRERA registration P52100000001. Possession immediately.",
      embedding: [1, 0, 0],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  const results = retrieveRelevantChunks({
    brokerId: "broker_a",
    chunks,
    queryText: "What is the MahaRERA registration and possession?",
    queryEmbedding: [0.95, 0.05, 0],
    topK: 3,
    minScore: 0.1,
  });

  assert.ok(results.length >= 1);
  assert.ok(results.every((r) => r.chunk.brokerId === "broker_a"));
  assert.equal(results[0].chunk.id, "c1");
  assert.ok(results[0].score > (results[1]?.score ?? 0));
});

test("retrieveRelevantChunks returns empty array for empty chunk list or zero lexical overlap without embeddings", () => {
  assert.deepEqual(
    retrieveRelevantChunks({
      brokerId: "broker_a",
      chunks: [],
      queryText: "carpet area and RERA registration",
      queryEmbedding: [],
    }),
    []
  );

  const chunks: KnowledgeChunk[] = [
    {
      id: "c_no_overlap",
      brokerId: "broker_a",
      docId: "d_no_overlap",
      sourceTitle: "Clubhouse Rules",
      sourceType: "knowledge_doc",
      chunkIndex: 0,
      text: "Indoor badminton court timings are 6am to 10pm daily.",
      embedding: [],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  assert.deepEqual(
    retrieveRelevantChunks({
      brokerId: "broker_a",
      chunks,
      queryText: "stamp duty registration charges",
      queryEmbedding: [],
      minScore: 0.1,
    }),
    []
  );
});

test("splitKnowledgeDocToLangChainDocs splits brochures over 800 chars into ordered chunks retaining metadata", async () => {
  const longBody = Array.from({ length: 12 }, (_, idx) => {
    const n = idx + 1;
    return `Tower Wing ${n}: 3 BHK corner residence with 1280 sq ft RERA carpet area, dual balconies, EV charging bay, and solar water heating.`;
  }).join("\n\n");

  assert.ok(longBody.length > 800);

  const docs = await splitKnowledgeDocToLangChainDocs({
    id: "kdoc_long",
    brokerId: "broker_a",
    title: "Emerald Towers Full Specification",
    category: "project_brochure",
    projectName: "Emerald Towers",
    content: longBody,
  });

  assert.ok(docs.length > 1);
  docs.forEach((doc, idx) => {
    assert.equal(doc.metadata.chunkIndex, idx);
    assert.equal(doc.metadata.docId, "kdoc_long");
    assert.equal(doc.metadata.brokerId, "broker_a");
    assert.equal(doc.metadata.sourceTitle, "Emerald Towers Full Specification");
    assert.equal(doc.metadata.sourceType, "knowledge_doc");
  });
});

test("buildProjectCatalog and selectShowcaseChunks surface all uploaded broker projects", () => {
  const chunks: KnowledgeChunk[] = [
    {
      id: "c_p1_0",
      brokerId: "broker_a",
      docId: "doc_emerald",
      sourceTitle: "Emerald.pdf",
      sourceType: "knowledge_doc",
      chunkIndex: 0,
      text: "Title: Emerald.pdf | Project: Emerald Towers\n3 BHK 1.45 Cr Baner",
      embedding: [],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "c_p1_1",
      brokerId: "broker_a",
      docId: "doc_emerald",
      sourceTitle: "Emerald.pdf",
      sourceType: "knowledge_doc",
      chunkIndex: 1,
      text: "Title: Emerald.pdf | Project: Emerald Towers\nClubhouse and infinity pool.",
      embedding: [],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "c_p2_0",
      brokerId: "broker_a",
      docId: "doc_skyline",
      sourceTitle: "Skyline.txt",
      sourceType: "knowledge_doc",
      chunkIndex: 0,
      text: "Title: Skyline.txt | Project: Skyline Residences\n2 BHK 92 Lakh Wakad",
      embedding: [],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "c_other",
      brokerId: "broker_b",
      docId: "doc_secret",
      sourceTitle: "Secret.pdf",
      sourceType: "knowledge_doc",
      chunkIndex: 0,
      text: "Title: Secret.pdf | Project: Secret Villas\n5 Cr",
      embedding: [],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  const catalog = buildProjectCatalog({ brokerId: "broker_a", chunks });
  assert.equal(catalog.length, 2);
  assert.deepEqual(
    catalog.map((p) => p.projectName).sort(),
    ["Emerald Towers", "Skyline Residences"]
  );

  const showcase = selectShowcaseChunks("broker_a", chunks, 8);
  assert.equal(showcase.length, 2);
  assert.ok(showcase.every((s) => s.chunk.brokerId === "broker_a"));

  const diverse = retrieveRelevantChunks({
    brokerId: "broker_a",
    chunks,
    queryText: "BHK price projects",
    topK: 4,
    minScore: 0.1,
    diverseDocs: true,
  });
  const docIds = new Set(diverse.map((d) => d.chunk.docId));
  assert.equal(docIds.size, 2);
});

test("isProjectDiscoveryQuery and shouldUseRagForWhatsAppMessage route accurately", () => {
  assert.equal(isProjectDiscoveryQuery("Hi"), true);
  assert.equal(isProjectDiscoveryQuery("Show me all projects"), true);
  assert.equal(isProjectDiscoveryQuery("What is the MahaRERA registration number?"), false);

  assert.equal(shouldUseRagForWhatsAppMessage({ text: "STOP" }), false);
  assert.equal(shouldUseRagForWhatsAppMessage({ text: "cancel visit" }), false);
  assert.equal(shouldUseRagForWhatsAppMessage({ text: "reschedule" }), false);
  assert.equal(
    shouldUseRagForWhatsAppMessage({ text: "1", bookingStage: "awaiting_slot", offeredOptionsCount: 4 }),
    false
  );
  assert.equal(
    shouldUseRagForWhatsAppMessage({ text: "Sunday 11 baje", bookingStage: "awaiting_slot" }),
    false
  );
  assert.equal(
    shouldUseRagForWhatsAppMessage({ text: "Hi, show all available 3 BHK projects" }),
    true
  );
});

test("cacheChunkVectors and hydrateChunksWithCachedVectors restore stripped embeddings", () => {
  const fullChunk: KnowledgeChunk = {
    id: "chk_cache_1",
    brokerId: "broker_cache",
    docId: "doc_1",
    sourceTitle: "Brochure",
    sourceType: "knowledge_doc",
    chunkIndex: 0,
    text: "Emerald Towers 3 BHK",
    embedding: [0.25, 0.5, 0.75],
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  cacheChunkVectors("broker_cache", [fullChunk]);

  const stripped = { ...fullChunk, embedding: [] };
  const hit = hydrateChunksWithCachedVectors("broker_cache", [stripped]);
  assert.equal(hit.cacheMiss, false);
  assert.deepEqual(hit.chunks[0].embedding, [0.25, 0.5, 0.75]);

  const miss = hydrateChunksWithCachedVectors("broker_cache", [
    { ...stripped, id: "unknown_chunk" },
  ]);
  assert.equal(miss.cacheMiss, true);
});
