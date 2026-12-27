import type { Listing } from "@/lib/types";
import type { ClientRequirement } from "./types";
export interface PropertyMatch { listing:Listing; score:number; reasons:string[]; }
/**
 * Deterministic property matching (Phase 3 preview; matcher agent wraps this).
 * Hard rules: ONLY the same broker's listings, available only, buy/rent must
 * match, price must not exceed budgetMax (when set). No LLM, never invents
 * a property — every result is a real row from the broker's listings.
 */
export function matchListings(requirement:ClientRequirement, allListings:Listing[]): PropertyMatch[] {
  const areas=requirement.areas.map(a=>a.trim().toLowerCase()).filter(Boolean);
  return allListings
    .filter(l=>l.brokerId===requirement.brokerId)
    .filter(l=>l.availability==="available")
    .filter(l=>l.type===requirement.type)
    .filter(l=>!requirement.budgetMax || l.priceInr<=requirement.budgetMax)
    .map(listing=>{
      let score=40; const reasons=[requirement.type==="buy"?"For sale, as required":"For rent, as required"];
      if (requirement.budgetMax) { score+=15; reasons.push("Within budget"); }
      if (requirement.budgetMin && listing.priceInr>=requirement.budgetMin) { score+=5; reasons.push("Inside budget range"); }
      if (areas.includes(listing.area.toLowerCase())) { score+=25; reasons.push(`In preferred area: ${listing.area}`); }
      if (requirement.bhk && listing.bhk===requirement.bhk) { score+=15; reasons.push(`${listing.bhk} BHK as required`); }
      else if (requirement.bhk && Math.abs(listing.bhk-requirement.bhk)===1) { score+=5; reasons.push(`Close on size: ${listing.bhk} BHK`); }
      if (requirement.furnishing!=="any" && listing.furnishing===requirement.furnishing) { score+=5; reasons.push("Furnishing matches"); }
      return { listing, score:Math.min(100,score), reasons };
    })
    .sort((a,b)=>b.score-a.score || a.listing.priceInr-b.listing.priceInr);
}
