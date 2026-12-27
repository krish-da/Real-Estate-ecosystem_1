import { matchListings, type PropertyMatch } from "@/modules/crm/matching";
import type { ClientRequirement } from "@/modules/crm/types";
import type { Listing } from "@/lib/types";
/** matcher-agent — deterministic core built in Phase 3, conversational
 * delivery arrives Phase 5–6. Wraps modules/crm/matching: ONLY that broker's
 * available listings, buy/rent + budget hard rules, score + reasons.
 * No LLM, no WhatsApp yet; never invents a property. */
export interface AgentContext { brokerId:string; leadId?:string; }
export interface MatcherResult { status:"ok"; matches:PropertyMatch[]; }
export async function run(ctx:AgentContext, requirement:ClientRequirement, listings:Listing[]):Promise<MatcherResult>{
  if (requirement.brokerId!==ctx.brokerId) throw new Error("Requirement belongs to another broker");
  return { status:"ok", matches:matchListings(requirement,listings) };
}
