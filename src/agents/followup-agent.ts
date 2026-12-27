/** followup-agent — Phase 7, REAL. Schedules Day1/3/7 nudges, visit
 * reminders (1d/1h), post-visit, no-show and reactivation jobs; the worker
 * (runDueFollowups / /api/jobs/run) sends them respecting opt-out, human
 * takeover, quiet hours IST, per-lead caps and stop-on-reply.
 * LLM never decides: templates + CRM/DB context only, no owner fields. */
export { planFollowups, runDueFollowups, clampToSendWindow, isQuietHours }
  from "@/modules/followups/followups";
export { renderFollowup, detectLanguage } from "@/modules/followups/templates";
