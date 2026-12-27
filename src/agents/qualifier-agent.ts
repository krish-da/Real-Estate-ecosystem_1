import type { ClientRequirement, LoanStatus, Timeline } from "@/modules/crm/types";
/** qualifier-agent — Phase 5 (real).
 * Extracts buy/rent, budget (lakh/crore/k), area, BHK, furnishing, timeline
 * and loan status from English / Hindi / Hinglish messages into a structured
 * requirement patch. This deterministic extractor is the offline default;
 * when an LLM key is configured server-side, lib/llm produces the same
 * ExtractedRequirement shape and this merge logic still decides what is saved.
 * Rule: the LLM understands; normal code decides what enters the database. */
export interface ExtractedRequirement {
  type?: "buy" | "rent"; budgetMin?: number; budgetMax?: number;
  areas?: string[]; bhk?: number;
  furnishing?: ClientRequirement["furnishing"];
  timeline?: Timeline; loanStatus?: LoanStatus; name?: string;
  found: string[];
}
const KNOWN_AREAS = ["Hinjewadi","Wakad","Baner","Balewadi","Aundh","Kothrud","Bavdhan","Pimple Saudagar",
  "Rahatani","Kharadi","Viman Nagar","Koregaon Park","Magarpatta","Hadapsar","Undri","Kondhwa","Bibwewadi",
  "Sinhagad Road","Warje","Pashan","Sus","Mahalunge","Tathawade","Punawale","Ravet","Chinchwad","Pimpri",
  "Akurdi","Nigdi","Bhosari","Wagholi","Lohegaon","Dhanori","Kalyani Nagar","Yerwada","Camp","Deccan",
  "Andheri","Bandra","Powai","Thane","Malad","Goregaon","Borivali","Dadar","Worli","Whitefield",
  "Koramangala","HSR Layout","Indiranagar","Electronic City","Hebbal","Sarjapur","Bellandur"];
const WORD_NUM: Record<string, number> = { ek:1, do:2, teen:3, tin:3, char:4, chaar:4, paanch:5, panch:5,
  "एक":1, "दो":2, "तीन":3, "चार":4, "पांच":5, one:1, two:2, three:3, four:4, five:5 };
function money(num: string, unit?: string): number {
  const n = parseFloat(num.replace(/,/g, ""));
  if (!unit) return n;
  const u = unit.toLowerCase();
  if (u.startsWith("cr") || u === "करोड़" || u === "karod") return Math.round(n * 1e7);
  if (u.startsWith("lakh") || u.startsWith("lac") || u === "लाख") return Math.round(n * 1e5);
  if (u === "k" || u.startsWith("hazaar") || u.startsWith("hazar") || u.startsWith("thousand")) return Math.round(n * 1e3);
  return n;
}
const MONEY_RE = /(\d+(?:\.\d+)?)\s*(crore|crores|cr|karod|करोड़|lakh|lakhs|lac|lacs|लाख|hazaar|hazar|thousand|k)?(?![a-z])/gi;
export function extractRequirement(text: string, extraAreas: string[] = []): ExtractedRequirement {
  const t = ` ${text.toLowerCase()} `; const out: ExtractedRequirement = { found: [] };
  const found = (f: string) => { if (!out.found.includes(f)) out.found.push(f); };
  if (/\b(rent|rental|kiraya|kiraye|lease|किराया|किराये)\b/.test(t) || /rent pe|rent par/.test(t)) { out.type = "rent"; found("type:rent"); }
  else if (/\b(buy|buying|purchase|kharid|kharidna|खरीद|lena hai)\b/.test(t)) { out.type = "buy"; found("type:buy"); }
  const bhkDigit = t.match(/(\d(?:\.\d)?)\s*(bhk|bedroom|bed room|rk)\b/);
  const bhkWord = t.match(/(?:^|\s)(ek|do|teen|tin|char|chaar|paanch|panch|one|two|three|four|five|एक|दो|तीन|चार|पांच)\s*(bhk|bedroom)\b/);
  if (bhkDigit) { out.bhk = Math.round(parseFloat(bhkDigit[1])); found("bhk"); }
  else if (bhkWord) { out.bhk = WORD_NUM[bhkWord[1]]; found("bhk"); }
  const amounts: number[] = [];
  for (const m of t.matchAll(MONEY_RE)) {
    const num = m[1], unit = m[2]; if (!num) continue;
    const after = t.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 10);
    if (/^\s*(bhk|bedroom)/.test(after)) continue;
    if (!unit && parseFloat(num) < 5000) continue;
    if (num.replace(/\D/g, "").length >= 10) continue;
    amounts.push(money(num, unit));
  }
  const budgetish = amounts.filter(a => a >= 5000);
  if (budgetish.length) {
    const isRange = budgetish.length >= 2 && /\b(se|to|aur|and)\b|[-–]/.test(t);
    if (isRange) { out.budgetMin = Math.min(...budgetish); out.budgetMax = Math.max(...budgetish); }
    else { out.budgetMax = Math.max(...budgetish);
      if (out.type === "buy" && !/\b(under|below|tak|upto|up to|max|within)\b/.test(t))
        out.budgetMin = Math.round(out.budgetMax * 0.85); }
    found("budget");
    if (!out.type && out.budgetMax && out.budgetMax <= 200000) { out.type = "rent"; found("type:rent (from monthly budget)"); }
    if (!out.type && out.budgetMax && out.budgetMax >= 1000000) { out.type = "buy"; found("type:buy (from budget)"); }
  }
  const areas = [...new Set([...extraAreas, ...KNOWN_AREAS])];
  const hit = areas.filter(a => t.includes(a.toLowerCase()));
  if (hit.length) { out.areas = [...new Set(hit)]; found("areas"); }
  if (/fully furnished|full furnished/.test(t)) { out.furnishing = "fully"; found("furnishing"); }
  else if (/semi furnished|semi-furnished/.test(t)) { out.furnishing = "semi"; found("furnishing"); }
  else if (/unfurnished|without furniture|khali flat/.test(t)) { out.furnishing = "unfurnished"; found("furnishing"); }
  else if (/\bfurnished\b/.test(t)) { out.furnishing = "fully"; found("furnishing"); }
  if (/\b(immediate|immediately|jaldi|asap|turant|abhi|isi mahine|तुरंत|जल्दी)\b/.test(t)) { out.timeline = "immediate"; found("timeline"); }
  else if (/1\s*month|one month|ek mahine|1 mahine|next month|agle mahine/.test(t)) { out.timeline = "1_month"; found("timeline"); }
  else if (/3\s*months?|teen mahine|3 mahine/.test(t)) { out.timeline = "3_months"; found("timeline"); }
  else if (/6\s*months?|chhe mahine|6 mahine/.test(t)) { out.timeline = "6_months"; found("timeline"); }
  else if (/just exploring|dekh raha|dekh rahe|soch raha|exploring|no hurry/.test(t)) { out.timeline = "just_exploring"; found("timeline"); }
  if (/pre[-\s]?approved|loan approved|loan sanctioned/.test(t)) { out.loanStatus = "pre_approved"; found("loan"); }
  else if (/cash buyer|full cash|poora cash|cash payment/.test(t)) { out.loanStatus = "cash_buyer"; found("loan"); }
  else if (/loan apply|applied for loan|loan process|loan chal raha/.test(t)) { out.loanStatus = "applied"; found("loan"); }
  else if (/loan nahi liya|loan not started|abhi loan nahi/.test(t)) { out.loanStatus = "not_started"; found("loan"); }
  const nameM = text.match(/(?:[Mm]y name is|[Mm]era naam|[Ii] am|[Ii]'m)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/);
  if (nameM && !/^(looking|interested|searching)$/i.test(nameM[1])) { out.name = nameM[1].trim(); found("name"); }
  return out;
}
export const isOptOut = (text: string) =>
  /^\s*(stop|unsubscribe|opt[-\s]?out)\s*[.!]?\s*$/i.test(text) ||
  /\b(message mat karo|msg mat karo|band karo|mat bhejo|do not message|stop messaging)\b/i.test(text);
export const wantsHuman = (text: string) =>
  /\b(talk to (a )?(human|person|broker|agent)|human se baat|broker se baat|agent se baat|insaan se|call me|call karo|phone karo|real person)\b/i.test(text);
export const isSensitiveOrComplex = (text: string) =>
  /\b(legal|stamp duty|registration charges|discount|negotiat\w*|best price|loan eligibility|interest rate|rera|agreement|token amount)\b/i.test(text);
export function mergeRequirement(current: ClientRequirement | undefined, x: ExtractedRequirement,
  base: { brokerId: string; clientId: string; leadId: string }): Omit<ClientRequirement, "id" | "createdAt"> | null {
  const merged: Omit<ClientRequirement, "id" | "createdAt"> = {
    brokerId: base.brokerId, clientId: base.clientId, leadId: base.leadId,
    type: x.type ?? current?.type ?? "buy",
    budgetMin: x.budgetMin ?? current?.budgetMin ?? 0,
    budgetMax: x.budgetMax ?? current?.budgetMax ?? 0,
    areas: x.areas?.length ? [...new Set([...(current?.areas ?? []), ...x.areas])] : current?.areas ?? [],
    bhk: x.bhk ?? current?.bhk ?? null,
    furnishing: x.furnishing ?? current?.furnishing ?? "any",
    timeline: x.timeline ?? current?.timeline ?? "just_exploring",
    loanStatus: x.loanStatus ?? current?.loanStatus ?? "unknown",
    notes: current?.notes ?? "",
  };
  if (!current) return x.found.length ? merged : null;
  const strip = (r: Omit<ClientRequirement,"id"|"createdAt">) => JSON.stringify({ ...r, notes: "" });
  return strip(merged) !== strip(current) ? merged : null;
}
export interface AgentContext { brokerId: string; leadId?: string; }
export async function run(ctx: AgentContext, text: string, extraAreas: string[] = []) {
  return { status: "ok" as const, brokerId: ctx.brokerId, extracted: extractRequirement(text, extraAreas) };
}
