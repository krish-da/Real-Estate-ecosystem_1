import { GoogleGenAI } from "@google/genai";

function assertServer() {
  if (typeof window !== "undefined") {
    throw new Error("lib/llm/gemini is server-only; GEMINI_API_KEY must never reach the browser");
  }
}

export function geminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export const GEMINI_TEXT_MODEL = "gemini-helium";
export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  assertServer();
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server Secrets.");
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return cachedClient;
}

const QUERY_EMBED_CACHE = new Map<string, number[]>();
const MAX_EMBED_CACHE = 250;

export async function embedTextsWithGemini(texts: string[]): Promise<{
  embeddings: number[][];
  model: string;
}> {
  assertServer();
  if (!texts.length) return { embeddings: [], model: GEMINI_EMBEDDING_MODEL };

  if (texts.length === 1) {
    const key = texts[0].trim();
    const cached = QUERY_EMBED_CACHE.get(key);
    if (cached) return { embeddings: [cached], model: GEMINI_EMBEDDING_MODEL };
  }

  const ai = getGeminiClient();
  const BATCH_SIZE = 50;
  const batches: string[][] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    batches.push(texts.slice(i, i + BATCH_SIZE));
  }

  const batchResults = await Promise.all(
    batches.map(async (batch) => {
      const result = await ai.models.embedContent({
        model: GEMINI_EMBEDDING_MODEL,
        contents: batch,
      });
      const chunkVectors = (result.embeddings ?? []).map((e) => e.values ?? []);
      if (chunkVectors.length !== batch.length || chunkVectors.some((v) => v.length === 0)) {
        throw new Error(
          `Gemini returned incomplete embeddings (${chunkVectors.length}/${batch.length}).`
        );
      }
      return chunkVectors;
    })
  );

  const vectors = batchResults.flat();

  if (texts.length === 1 && vectors[0]?.length) {
    const key = texts[0].trim();
    if (QUERY_EMBED_CACHE.size >= MAX_EMBED_CACHE) {
      const oldest = QUERY_EMBED_CACHE.keys().next().value;
      if (oldest !== undefined) QUERY_EMBED_CACHE.delete(oldest);
    }
    QUERY_EMBED_CACHE.set(key, vectors[0]);
  }

  return { embeddings: vectors, model: GEMINI_EMBEDDING_MODEL };
}

export async function createStructuredInteraction<T>(args: {
  input: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
  model?: string;
  thinkingLevel?: "minimal" | "low" | "medium" | "high";
}): Promise<{ data: T; model: string; tokensIn: number; tokensOut: number }> {
  assertServer();
  const ai = getGeminiClient();
  const model = args.model ?? GEMINI_TEXT_MODEL;
  const thinkingLevel = args.thinkingLevel ?? "minimal";
  const interaction = await ai.interactions.create({
    model,
    input: args.input,
    system_instruction: args.systemInstruction,
    generation_config: { thinking_level: thinkingLevel },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: args.schema,
    },
  });

  const rawText = (interaction.output_text?.trim() || "{}")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const parsed = JSON.parse(rawText) as T;
  const usage = (interaction as unknown as {
    usage?: { total_input_tokens?: number; total_output_tokens?: number };
  }).usage;

  return {
    data: parsed,
    model,
    tokensIn: Number(usage?.total_input_tokens ?? Math.ceil(args.input.length / 4)),
    tokensOut: Number(usage?.total_output_tokens ?? Math.ceil(rawText.length / 4)),
  };
}

export async function extractDocumentTextWithGemini(args: {
  base64Data: string;
  mimeType: string;
  fileName: string;
}): Promise<{ text: string; suggestedProjectName: string; model: string }> {
  assertServer();
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: GEMINI_TEXT_MODEL,
    input: [
      {
        type: "text",
        text: `Extract ALL real-estate project details verbatim from this uploaded file ("${args.fileName}") into clean structured plain text (project name, builder, location, unit configurations/BHK, carpet/built-up area, prices, payment plan, possession date, RERA ID, amenities, floor plans, terms). Never omit numbers or invent anything not in the file.`,
      },
      {
        type: "document",
        mime_type: args.mimeType,
        data: args.base64Data,
      },
    ],
    system_instruction:
      "You are a precise real-estate document parser. Extract only facts verbatim from the attached file. Return strict JSON.",
    generation_config: { thinking_level: "minimal" },
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          suggestedProjectName: { type: "string" },
          text: { type: "string" },
        },
        required: ["suggestedProjectName", "text"],
      },
    },
  });

  const rawText = (interaction.output_text?.trim() || "{}")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const parsed = JSON.parse(rawText) as {
    suggestedProjectName?: string;
    text?: string;
  };
  return {
    suggestedProjectName: String(parsed.suggestedProjectName ?? "").trim(),
    text: String(parsed.text ?? "").trim(),
    model: GEMINI_TEXT_MODEL,
  };
}
