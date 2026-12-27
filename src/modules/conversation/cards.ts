import type { Listing } from "@/lib/types";
import type { PropertyMatch } from "@/modules/crm/matching";
import { fmtIst } from "@/modules/calendar/time";
import type { OfferedSlot } from "./types";
/** WhatsApp-friendly matching delivery (Phase 6). Cards are built ONLY from
 * the broker's own listing rows; private owner name/phone/address are never
 * read here. Location = area + city, plus publicLocation ONLY when the
 * broker explicitly marked it public. */
export type CardLanguage = "en" | "hinglish" | "hi";
/** Indian price format: ₹95 lakh, ₹1.85 crore, ₹28,000/month. */
export function formatPriceIndian(priceInr: number, type: "buy" | "rent"): string {
  if (type === "rent") return `₹${priceInr.toLocaleString("en-IN")}/month`;
  if (priceInr >= 1e7) return `₹${trim(priceInr / 1e7)} crore`;
  if (priceInr >= 1e5) return `₹${trim(priceInr / 1e5)} lakh`;
  return `₹${priceInr.toLocaleString("en-IN")}`;
}
const trim = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");
export const publicLocationOf = (l: Listing): string =>
  l.locationIsPublic && l.publicLocation ? l.publicLocation
    : [l.area, l.city].filter(Boolean).join(", ");
const furnishingLabel = (f: Listing["furnishing"]) =>
  f === "fully" ? "Fully furnished" : f === "semi" ? "Semi-furnished" : "Unfurnished";
export function formatPropertyCard(match: PropertyMatch, index: number): string {
  const l = match.listing;
  const lines = [
    `*${index}. ${l.title}*`,
    `🏠 ${l.bhk} BHK · ${publicLocationOf(l)} · ${furnishingLabel(l.furnishing)}`,
    `💰 ${formatPriceIndian(l.priceInr, l.type)}${l.type === "buy" ? "" : ""}`,
  ];
  const reasons = match.reasons.filter(r => !/as required$/i.test(r)).slice(0, 3);
  if (reasons.length) lines.push(`✅ ${reasons.join(" · ")}`);
  return lines.join("\n");
}
/** Max 3 cards + numbered pick prompt. */
export function formatMatches(matches: PropertyMatch[], lang: CardLanguage): string {
  const top = matches.slice(0, 3);
  const head = lang === "en"
    ? "From our current listings, these match your requirement:"
    : "Hamari current listings mein ye aapki requirement se match hote hain:";
  const ask = lang === "en"
    ? "Reply with the number (1, 2 or 3) of the property you'd like to visit, and I'll offer site-visit times."
    : "Jis property ki site visit chahiye, uska number reply kijiye (1, 2 ya 3) — main visit ke time options bhej dunga.";
  return [head, ...top.map((m, i) => formatPropertyCard(m, i + 1)), ask].join("\n\n");
}
export function formatSlotOptions(slots: OfferedSlot[], lang: CardLanguage, listingTitle?: string): string {
  const head = lang === "en"
    ? `Site-visit times${listingTitle ? ` for *${listingTitle}*` : ""} (IST):`
    : `Site visit ke time options${listingTitle ? ` — *${listingTitle}*` : ""} (IST):`;
  const ask = lang === "en"
    ? "Reply with the number, or tell me your own day/time (e.g. \"Sunday 11 baje\")."
    : "Number reply kijiye, ya apna din/time bata dijiye (jaise \"Sunday 11 baje\").";
  return [head, ...slots.map((s, i) => `${i + 1}. ${s.label}`), ask].join("\n");
}
export function formatBookingConfirmation(args: {
  listing: Listing; startsAt: string; clientName: string; lang: CardLanguage;
  rescheduled?: boolean;
}): string {
  const first = args.clientName.replace(/\s*\(demo\)\s*/i, "").split(" ")[0] || "";
  const when = fmtIst(args.startsAt);
  const loc = publicLocationOf(args.listing);
  if (args.lang === "en")
    return `${args.rescheduled ? "🔁 Visit rescheduled" : "✅ Site visit booked"}, ${first}!\n\n` +
      `*${args.listing.title}*\n🏠 ${args.listing.bhk} BHK · ${loc} · ${furnishingLabel(args.listing.furnishing)}\n` +
      `💰 ${formatPriceIndian(args.listing.priceInr, args.listing.type)}\n🗓️ ${when}\n\n` +
      `We'll remind you before the visit. Reply "reschedule" to change the time or "cancel visit" to cancel.`;
  return `${args.rescheduled ? "🔁 Visit ka time badal diya" : "✅ Site visit book ho gayi"}, ${first} ji!\n\n` +
    `*${args.listing.title}*\n🏠 ${args.listing.bhk} BHK · ${loc} · ${furnishingLabel(args.listing.furnishing)}\n` +
    `💰 ${formatPriceIndian(args.listing.priceInr, args.listing.type)}\n🗓️ ${when}\n\n` +
    `Visit se pehle reminder bhej denge. Time badalna ho to "reschedule" likhiye, cancel karna ho to "cancel visit".`;
}
