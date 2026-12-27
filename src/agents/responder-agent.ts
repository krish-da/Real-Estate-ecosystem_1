import { formatInr } from "@/lib/listings";
import type { Listing } from "@/lib/types";
import type { ClientRequirement } from "@/modules/crm/types";
import type { PropertyMatch } from "@/modules/crm/matching";
import { formatMatches } from "@/modules/conversation/cards";
/** responder-agent — Phase 5 (real).
 * Drafts the instant WhatsApp reply: confirms what was understood, suggests
 * matched listings FROM THE BROKER'S DATABASE ONLY, asks at most two missing
 * qualification questions. Guardrails: never invents a listing/price, private
 * owner name/phone are structurally stripped and scanned out of the reply.
 * When an LLM key is configured, lib/llm may re-draft this text server-side;
 * the facts (matches, prices) still come from code + database. */
export type ReplyLanguage = "en" | "hinglish" | "hi";
export function detectLanguage(text: string): ReplyLanguage {
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/\b(chahiye|hai|mera|mujhe|aap|kya|nahi|bhai|ji|tak|mein|aur|jaldi|dekh|batao|kitna)\b/i.test(text)) return "hinglish";
  return "en";
}
export function missingQuestions(req: Partial<ClientRequirement> | undefined, lang: ReplyLanguage): string[] {
  const q: Record<string, Record<ReplyLanguage, string>> = {
    type: { en: "Are you looking to buy or rent?", hinglish: "Aap buy karna chahte hain ya rent par lena hai?", hi: "आप खरीदना चाहते हैं या किराए पर लेना है?" },
    budget: { en: "What is your budget range?", hinglish: "Aapka budget kitna hai?", hi: "आपका बजट कितना है?" },
    areas: { en: "Which areas do you prefer?", hinglish: "Kaun se area mein chahiye?", hi: "किस एरिया में चाहिए?" },
    bhk: { en: "How many BHK do you need?", hinglish: "Kitne BHK chahiye?", hi: "कितने BHK चाहिए?" },
    timeline: { en: "By when do you want to move / finalize?", hinglish: "Kab tak finalize karna hai?", hi: "कब तक फाइनल करना है?" },
  };
  const missing: string[] = [];
  if (!req?.budgetMax) missing.push(q.budget[lang]);
  if (!req?.areas?.length) missing.push(q.areas[lang]);
  if (!req?.bhk) missing.push(q.bhk[lang]);
  if (!req?.timeline || req.timeline === "just_exploring") missing.push(q.timeline[lang]);
  return missing.slice(0, 2);
}
export interface ResponderInput {
  brokerBusinessName: string; clientName: string; incomingText: string;
  requirement: ClientRequirement | undefined; matches: PropertyMatch[];
  handoff?: boolean;
}
export function draftReply(input: ResponderInput): string {
  const lang = detectLanguage(input.incomingText);
  const first = input.clientName.replace(/\s*\(demo\)\s*/i, "").split(" ")[0] || "";
  const greet = lang === "hi" ? `नमस्ते ${first} जी, ${input.brokerBusinessName} से धन्यवाद।`
    : lang === "hinglish" ? `Namaste ${first} ji, ${input.brokerBusinessName} se reply kar rahe hain.`
    : `Hi ${first}, thanks for messaging ${input.brokerBusinessName}.`;
  if (input.handoff) {
    return `${greet} ` + (lang === "en"
      ? "I've noted this and our team will reply personally shortly. Meanwhile, feel free to share your budget, preferred area and BHK."
      : "Maine note kar liya hai, hamari team jald hi personally reply karegi. Tab tak aap apna budget, area aur BHK bata dijiye.");
  }
  const req = input.requirement; const parts: string[] = [greet];
  if (req && (req.budgetMax || req.areas.length || req.bhk)) {
    const bits = [req.type === "rent" ? "rent" : "buy",
      req.bhk ? `${req.bhk} BHK` : "", req.areas.length ? `in ${req.areas.join("/")}` : "",
      req.budgetMax ? `up to ${formatInr(req.budgetMax)}${req.type === "rent" ? "/month" : ""}` : ""].filter(Boolean).join(" ");
    parts.push(lang === "en" ? `Noted your requirement: ${bits}.` : `Aapki requirement note kar li: ${bits}.`);
  }
  const top = input.matches.slice(0, 3);
  if (top.length) {
    // Phase 6 matching delivery: WhatsApp property cards + numbered pick
    parts.push(formatMatches(top, lang));
  } else if (req?.budgetMax) {
    parts.push(lang === "en"
      ? "I don't have an exact match in our listings right now, but I've saved your requirement and will alert you as soon as one comes."
      : "Abhi hamari listings mein exact match nahi hai, lekin requirement save kar li hai — match aate hi bata denge.");
  }
  const qs = missingQuestions(req, lang);
  if (qs.length && !top.length) parts.push(qs.join(" "));
  else if (qs.length === 2 && top.length) parts.push(qs[0]);
  return parts.join("\n");
}
/** Final guardrail scan: remove any private owner name/phone that could
 * somehow appear in a drafted reply (e.g. LLM re-draft). */
export function stripPrivateFields(reply: string, listings: Listing[]): string {
  let out = reply;
  for (const l of listings) {
    if (l.ownerName) out = out.split(l.ownerName).join("[private]");
    if (l.ownerPhone) out = out.split(l.ownerPhone).join("[private]");
  }
  return out.slice(0, 2500);
}
export interface AgentContext { brokerId: string; leadId?: string; }
export async function run(ctx: AgentContext, input: ResponderInput, listings: Listing[]) {
  return { status: "ok" as const, brokerId: ctx.brokerId,
    reply: stripPrivateFields(draftReply(input), listings) };
}
