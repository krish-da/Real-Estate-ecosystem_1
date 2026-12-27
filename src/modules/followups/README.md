# Follow-ups (Phase 7)
Job queue of outbound touches: Day1/3/7 nudges, visit reminders (1d/1h),
post-visit, no-show, reactivation. Planner is idempotent (dedupeKey);
runner leaves "scheduled" exactly once (no double-send), honours opt-out,
human takeover, quiet hours 22:00–08:00 IST, 1/lead/day + 3-nudge caps,
stop-on-reply/booking/won/lost. Demo: simulated sends land in Inbox.
Real: /api/jobs/run (CRON_SECRET) sends via WhatsApp Cloud API; outside the
24h window an approved template is required (stub noted in lib/whatsapp).
