import type { FollowupKind } from "./types";
/** Deterministic EN/Hinglish templates. Context comes from CRM/DB only —
 * never owner name/phone, never an invented listing or price. */
export interface TemplateCtx { name:string; business:string; area?:string; bhk?:number|null;
  type?:"buy"|"rent"; listingTitle?:string; visitWhen?:string; }
export function detectLanguage(text:string):"en"|"hinglish"{
  if(/[\u0900-\u097F]/.test(text)) return "hinglish";
  return /\b(chahiye|mujhe|mein|hai|baje|kal|parso|aap|kya|nahi|wala|tak|dekhna|batao)\b/i.test(text)
    ? "hinglish" : "en";
}
const first=(n:string)=>n.replace(/\s*\(Demo\)\s*/,"").split(" ")[0]||"there";
export function renderFollowup(kind:FollowupKind,lang:"en"|"hinglish",c:Context0):string{
  const n=first(c.name), req=[c.bhk?`${c.bhk} BHK`:"",c.area?`in ${c.area}`:"",
    c.type==="rent"?"for rent":c.type==="buy"?"to buy":""].filter(Boolean).join(" ");
  const listing=c.listingTitle?` (${c.listingTitle})`:"";
  if(lang==="hinglish"){
    switch(kind){
      case "nudge_day1": return `Namaste ${n} ji, ${c.business} se. Aapki requirement${req?` — ${req}`:""} note kar li hai. Koi matching option shortlist karun ya site visit ka time fix karein?`;
      case "nudge_day3": return `Namaste ${n} ji, bas check kar raha tha — ${req||"property"} ki search abhi bhi chal rahi hai? Kuch options hain${listing}, bhej dun?`;
      case "nudge_day7": return `Namaste ${n} ji, ek hafte se baat nahi hui. ${req?`Aapki ${req} wali requirement`:"Aapki requirement"} abhi bhi open hai? Agar plan change ho gaya hai toh bata dijiye, main disturb nahi karunga.`;
      case "visit_reminder_1d": return `Namaste ${n} ji, kal aapki site visit hai${c.visitWhen?` — ${c.visitWhen}`:""}${listing}. Confirm kar dijiye, location bhej deta hoon.`;
      case "visit_reminder_1h": return `Namaste ${n} ji, aapki site visit ek ghante mein hai${c.visitWhen?` (${c.visitWhen})`:""}${listing}. Koi change ho toh yahin bata dijiye.`;
      case "post_visit": return `Namaste ${n} ji, visit kaisi rahi${listing}? Agar pasand aayi toh next steps discuss karte hain, warna aur options dikhata hoon.`;
      case "no_show": return `Namaste ${n} ji, aaj visit par mil nahi paaye — koi baat nahi. Naya time fix karein? Apni suvidha ka din/time bata dijiye.`;
      case "reactivation": return `Namaste ${n} ji, kaafi time ho gaya. ${req?`${req} ke liye`:"Property ke liye"} kuch naye options aaye hain${listing}. Details bhej dun?`;
    }
  }
  switch(kind){
    case "nudge_day1": return `Hi ${n}, this is ${c.business}. I've noted your requirement${req?` — ${req}`:""}. Shall I shortlist matching options or fix a site-visit time?`;
    case "nudge_day3": return `Hi ${n}, just checking in — are you still looking ${req||"for a property"}? I have options${listing} I can share.`;
    case "nudge_day7": return `Hi ${n}, it's been a week. Is your requirement${req?` (${req})`:""} still open? If plans changed, tell me and I won't disturb you.`;
    case "visit_reminder_1d": return `Hi ${n}, reminder: your site visit is tomorrow${c.visitWhen?` — ${c.visitWhen}`:""}${listing}. Please confirm and I'll share the location.`;
    case "visit_reminder_1h": return `Hi ${n}, your site visit is in about an hour${c.visitWhen?` (${c.visitWhen})`:""}${listing}. Message here if anything changes.`;
    case "post_visit": return `Hi ${n}, how was the visit${listing}? If you liked it, let's discuss next steps — if not, I'll show you more options.`;
    case "no_show": return `Hi ${n}, we missed you at today's visit — no problem. Shall we fix a new time? Tell me a day/time that suits you.`;
    case "reactivation": return `Hi ${n}, it's been a while. Some new options have come up${req?` for ${req}`:""}${listing}. Shall I send details?`;
  }
}
type Context0=TemplateCtx;
