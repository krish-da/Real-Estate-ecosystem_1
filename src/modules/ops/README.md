# Ops module (Phase 8)

Human takeover workflow, per-broker usage caps with graceful degradation,
escalation queue with SLA timers, broker settings, and sanitized audit views.

- `types.ts` — settings/caps/usage/audit/escalation types + Pilot/Growth presets (placeholders).
- `ops.ts` — settings, usage aggregation (IST day/month), cap checks, escalation
  detection, takeover/hand-back, handover summary, audit record/filter/CSV.
  Audit text is sanitized: owner name/phone and secret-shaped strings never appear.
- `demo-ops-data.ts` — seeded demo settings/usage/audit/escalations for both brokers.

Caps never cause silence or surprise spend: LLM cap → rule-based fallback;
agent-reply cap → one template acknowledgement + broker escalation;
follow-up/WhatsApp cap → queue to next IST day + broker alert.
