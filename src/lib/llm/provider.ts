import { extractRequirement, type ExtractedRequirement } from "@/agents/qualifier-agent";
import {
  createStructuredInteraction,
  GEMINI_TEXT_MODEL,
  geminiConfigured,
} from "./gemini";

export function llmConfigured(): boolean {
  return geminiConfigured();
}

export function llmModel(): string {
  return geminiConfigured() ? GEMINI_TEXT_MODEL : "rules-only";
}

const EXTRACT_SYSTEM = `You extract Indian real-estate requirements from a customer WhatsApp message
(English, Hindi, or Hinglish). Return ONLY JSON matching the schema.
Convert lakh=100000, crore=10000000, k=1000. Omit anything not explicitly stated. Never invent requirements.`;

const EXTRACT_SCHEMA = {
  type: "object",
  properties: {
    type: { type: "string", enum: ["buy", "rent"] },
    budgetMin: { type: "number" },
    budgetMax: { type: "number" },
    areas: { type: "array", items: { type: "string" } },
    bhk: { type: "integer" },
    furnishing: { type: "string", enum: ["any", "unfurnished", "semi", "fully"] },
    timeline: {
      type: "string",
      enum: ["immediate", "1_month", "3_months", "6_months", "just_exploring"],
    },
    loanStatus: {
      type: "string",
      enum: ["pre_approved", "applied", "not_started", "cash_buyer", "unknown"],
    },
    name: { type: "string" },
  },
};

export async function extractWithLlmOrFallback(
  text: string,
  extraAreas: string[] = []
): Promise<{ extracted: ExtractedRequirement; source: "llm" | "rules"; model: string }> {
  if (!geminiConfigured()) {
    return { extracted: extractRequirement(text, extraAreas), source: "rules", model: "rules" };
  }
  try {
    const res = await createStructuredInteraction<Record<string, unknown>>({
      input: `Known broker listing areas: ${extraAreas.join(", ") || "none specified"}\n\nCustomer message:\n${text}`,
      systemInstruction: EXTRACT_SYSTEM,
      schema: EXTRACT_SCHEMA,
      thinkingLevel: "minimal",
    });
    const raw = res.data;
    const rules = extractRequirement(text, extraAreas);
    const x: ExtractedRequirement = { found: [] };
    if (raw.type === "buy" || raw.type === "rent") {
      x.type = raw.type;
      x.found.push(`type:${raw.type}`);
    }
    for (const k of ["budgetMin", "budgetMax"] as const) {
      if (typeof raw[k] === "number" && raw[k] > 0) {
        x[k] = Math.round(raw[k] as number);
        x.found.push("budget");
      }
    }
    if (Array.isArray(raw.areas) && raw.areas.length) {
      x.areas = raw.areas.map(String);
      x.found.push("areas");
    }
    if (typeof raw.bhk === "number" && raw.bhk > 0) {
      x.bhk = Math.round(raw.bhk);
      x.found.push("bhk");
    }
    if (["any", "unfurnished", "semi", "fully"].includes(String(raw.furnishing))) {
      x.furnishing = raw.furnishing as ExtractedRequirement["furnishing"];
      x.found.push("furnishing");
    }
    if (
      ["immediate", "1_month", "3_months", "6_months", "just_exploring"].includes(
        String(raw.timeline)
      )
    ) {
      x.timeline = raw.timeline as ExtractedRequirement["timeline"];
      x.found.push("timeline");
    }
    if (
      ["pre_approved", "applied", "not_started", "cash_buyer", "unknown"].includes(
        String(raw.loanStatus)
      )
    ) {
      x.loanStatus = raw.loanStatus as ExtractedRequirement["loanStatus"];
      x.found.push("loan");
    }
    if (typeof raw.name === "string" && raw.name.trim()) {
      x.name = raw.name.trim();
      x.found.push("name");
    }
    x.found = [...new Set(x.found)];
    return { extracted: x.found.length ? x : rules, source: "llm", model: res.model };
  } catch {
    return { extracted: extractRequirement(text, extraAreas), source: "rules", model: "rules" };
  }
}

export async function summarizeReportOrFallback(
  whatsappText: string
): Promise<{ text: string; source: "llm" | "deterministic"; model?: string }> {
  if (!geminiConfigured()) {
    return { text: whatsappText, source: "deterministic" };
  }
  try {
    const res = await createStructuredInteraction<{ text: string }>({
      input: whatsappText,
      systemInstruction:
        "Reword this real-estate brokerage report cleanly in executive Hinglish/English, keeping EVERY number, client name, phone number, and timestamp 100% unchanged.",
      schema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
      },
      thinkingLevel: "minimal",
    });
    const text = typeof res.data.text === "string" && res.data.text.length > 40 ? res.data.text : "";
    return text
      ? { text, source: "llm", model: res.model }
      : { text: whatsappText, source: "deterministic" };
  } catch {
    return { text: whatsappText, source: "deterministic" };
  }
}
