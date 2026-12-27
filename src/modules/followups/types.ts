/** Phase 7 follow-up jobs. One row = one scheduled outbound touch.
 * Tenant isolation: brokerId on every row + RLS in Postgres.
 * dedupeKey makes planning + job runs idempotent (no double-send). */
export type FollowupKind = "nudge_day1"|"nudge_day3"|"nudge_day7"|"visit_reminder_1d"
  |"visit_reminder_1h"|"post_visit"|"no_show"|"reactivation";
export type FollowupStatus = "scheduled"|"sent"|"cancelled"|"suppressed"|"failed";
export interface Followup {
  id:string; brokerId:string; leadId:string; clientId:string;
  conversationId:string|null; appointmentId:string|null; listingId:string|null;
  kind:FollowupKind; status:FollowupStatus;
  /** ISO instant (UTC). Sends only 08:00–22:00 IST (quiet hours). */
  dueAt:string; sentAt:string|null; language:"en"|"hinglish";
  body:string; dedupeKey:string; reason:string;
  createdAt:string; updatedAt:string;
}
export interface FollowupData { followups:Followup[]; }
export const emptyFollowups:FollowupData={followups:[]};
export const FOLLOWUP_LABELS:Record<FollowupKind,string>={
  nudge_day1:"Day 1 nudge",nudge_day3:"Day 3 nudge",nudge_day7:"Day 7 nudge",
  visit_reminder_1d:"Visit reminder (1 day before)",visit_reminder_1h:"Visit reminder (1 hr before)",
  post_visit:"Post-visit follow-up",no_show:"No-show follow-up",reactivation:"Reactivation"};
export const MAX_FOLLOWUPS_PER_LEAD_PER_DAY=1;
export const MAX_NUDGES_PER_LEAD=3;
