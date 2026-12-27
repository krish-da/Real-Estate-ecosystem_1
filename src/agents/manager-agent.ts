/** manager-agent — Phase 7, REAL. Daily owner morning report + weekly
 * summary, deterministic from CRM/calendar/follow-up data (new leads,
 * hot/warm/cold, visits, no-shows, follow-ups, pipeline, top hot leads).
 * Optional LLM rewording via server route; numbers never come from the LLM. */
export { generateOwnerReport } from "@/modules/reports/report";
export type { OwnerReport } from "@/modules/reports/report";
