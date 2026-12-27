import { addDaysKey, istDateKey, istParts, istToIso } from "@/modules/calendar/time";
/** Deterministic English/Hindi/Hinglish parsing for conversational booking.
 * No LLM: "1", "option 2", "Sunday 11 baje", "kal 4pm", "parso shaam 5",
 * "25 Dec 11am" all resolve in Asia/Kolkata. Code decides; LLM only drafts. */
const WORD_CHOICE: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4,
  pehla: 1, pahla: 1, dusra: 2, doosra: 2, teesra: 3, tisra: 3, chautha: 4,
  "पहला": 1, "दूसरा": 2, "तीसरा": 3,
};
const HINDI_DIGITS: Record<string, string> = {
  "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
  "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
};
export const normalizeDigits = (t: string) =>
  t.replace(/[०-९]/g, d => HINDI_DIGITS[d] ?? d);
/** Customer picks a numbered option: "1", "option 2", "dusra wala", "2nd".
 * Returns 1-based index or null. A bare number with a time unit ("11 baje")
 * is NOT a choice — that is a slot request. */
export function parseChoice(text: string, max: number): number | null {
  const t = normalizeDigits(text).toLowerCase().trim();
  if (/\b(baje|bajey|am|pm)\b/.test(t) && !/\boption\b/.test(t)) return null;
  const opt = t.match(/\boption\s*(?:no\.?\s*)?(\d)\b/) || t.match(/\b(\d)\s*(?:st|nd|rd|th)\b/);
  const bare = t.match(/^(\d)\s*(?:wala|wali|number|no\.?|please|plz|book|visit|chahiye|dekhna.*)?[.!]?$/);
  const n = opt ? Number(opt[1]) : bare ? Number(bare[1]) : undefined;
  if (n !== undefined) return n >= 1 && n <= max ? n : null;
  for (const [w, v] of Object.entries(WORD_CHOICE))
    if (new RegExp(`(^|\\s)${w}(\\s|$)`).test(t) && v <= max) return v;
  return null;
}
const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, ravivaar: 0, ravivar: 0, itvaar: 0, itwar: 0, "रविवार": 0,
  monday: 1, mon: 1, somvaar: 1, somvar: 1, "सोमवार": 1,
  tuesday: 2, tue: 2, mangalvaar: 2, mangalvar: 2, "मंगलवार": 2,
  wednesday: 3, wed: 3, budhvaar: 3, budhvar: 3, "बुधवार": 3,
  thursday: 4, thu: 4, guruvaar: 4, guruvar: 4, veervaar: 4, "गुरुवार": 4,
  friday: 5, fri: 5, shukravaar: 5, shukravar: 5, "शुक्रवार": 5,
  saturday: 6, sat: 6, shanivaar: 6, shanivar: 6, "शनिवार": 6,
};
const MONTHS: Record<string, number> = { jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
  apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11 };
export interface SlotRequest { dateKey: string; hhmm: string; startsAt: string; endsAt: string; }
/** Parse an explicit day+time. Needs a time; a day alone returns null so the
 * agent re-asks with numbered slots. Past times roll to the same weekday
 * next week only for weekday names; explicit past dates return null. */
export function parseSlotRequest(text: string, now = new Date(), durationMin = 60): SlotRequest | null {
  const t = ` ${normalizeDigits(text).toLowerCase()} `;
  // --- time ---
  let hour: number | null = null, minute = 0;
  const colon = t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?\b/);
  const baje = t.match(/\b(1[0-2]|[1-9])(?:[.:]([0-5]\d))?\s*(baje|bajey|am|pm|बजे)\b/);
  const plain = t.match(/\b(?:at|time|slot)\s+(1[0-2]|[1-9])(?:[.:]([0-5]\d))?\b/);
  const m = colon ?? baje ?? plain;
  if (!m) return null;
  hour = Number(m[1]); minute = m[2] ? Number(m[2]) : 0;
  const meridiem = colon ? colon[3] : baje && (baje[3] === "am" || baje[3] === "pm") ? baje[3] : undefined;
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (!meridiem) {
    // Hinglish day-part hints; otherwise site visits default: 1–7 = afternoon/evening
    if (/\b(shaam|sham|evening|dopahar|afternoon|raat|night|शाम|दोपहर)\b/.test(t) && hour < 12) hour += 12;
    else if (/\b(subah|morning|सुबह)\b/.test(t)) { /* keep as morning */ }
    else if (hour >= 1 && hour <= 7) hour += 12;
  }
  if (hour > 23) return null;
  const hhmm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  // --- day ---
  const todayKey = istDateKey(now);
  let dateKey: string | null = null;
  if (/\b(aaj|today|आज)\b/.test(t)) dateKey = todayKey;
  else if (/\b(parso|parson|day after tomorrow|परसों)\b/.test(t)) dateKey = addDaysKey(todayKey, 2);
  else if (/\b(kal|tomorrow|कल)\b/.test(t)) dateKey = addDaysKey(todayKey, 1);
  if (!dateKey) {
    const dm = t.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/)
      || t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/);
    if (dm) {
      const day = Number(/^\d/.test(dm[1]) ? dm[1] : dm[2]);
      const mon = MONTHS[/^\d/.test(dm[1]) ? dm[2] : dm[1]];
      const y = istParts(now.toISOString()).y;
      const key = (yy: number) => `${yy}-${String(mon + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      dateKey = key(y) >= todayKey ? key(y) : key(y + 1);
    }
  }
  if (!dateKey) {
    for (const [name, dow] of Object.entries(WEEKDAYS)) {
      if (!new RegExp(`(^|\\s)${name}(\\s|$|[,])`).test(t)) continue;
      const todayDow = istParts(now.toISOString()).dow;
      let delta = (dow - todayDow + 7) % 7;
      // "Sunday 11 baje" said on Sunday after 11 means next Sunday
      if (delta === 0 && Date.parse(istToIso(todayKey, hhmm)) <= now.getTime()) delta = 7;
      dateKey = addDaysKey(todayKey, delta);
      break;
    }
  }
  if (!dateKey) return null; // time without a day: agent offers numbered slots
  const startsAt = istToIso(dateKey, hhmm);
  if (Date.parse(startsAt) <= now.getTime()) return null;
  return { dateKey, hhmm, startsAt,
    endsAt: new Date(Date.parse(startsAt) + durationMin * 60000).toISOString() };
}
export const wantsCancelVisit = (text: string) =>
  /\b(cancel|band karo|nahi aa|nahi aa paunga|nahi aa paungi|visit cancel|appointment cancel)\b/i.test(text)
  && /\b(visit|appointment|booking|site|aana|aa)\b/i.test(text)
  || /^\s*cancel( it| visit| booking)?\s*[.!]?\s*$/i.test(text);
export const wantsReschedule = (text: string) =>
  /\b(reschedule|postpone|time change|dusra time|doosra time|time badal|din badal|shift kar|aage badha)\b/i.test(text);
export const wantsVisit = (text: string) =>
  /\b(site visit|visit book|book.*visit|visit karna|dekhna hai|dekhne aa|dikha do|showing|tour)\b/i.test(text);
export const wantsMatches = (text: string) =>
  /\b(options? (bhejo|dikhao|send)|properties (bhejo|dikhao)|matches|listings? (bhejo|dikhao)|aur options|koi aur|show me|bhej do|bhej dijiye)\b/i.test(text);
export const isAffirmative = (text: string) =>
  /^\s*(yes|yeah|yep|haan|ha|ji|ok|okay|theek hai|thik hai|sahi hai|book karo|confirm|done|chalega|👍)\s*[.!]?\s*$/i.test(text.trim());
