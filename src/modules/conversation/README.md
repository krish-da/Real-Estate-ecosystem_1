# Conversation module (Phase 6)
Conversational booking + matching delivery. `types` = persisted booking
state per conversation; `state-machine` = pure transitions
(idle → awaiting_listing_choice → awaiting_slot → booked, reschedule/cancel);
`slot-parser` = deterministic English/Hindi/Hinglish choice + day/time parsing
(IST); `cards` = WhatsApp property cards / slot options / confirmations built
only from the broker's own listings (owner fields never read; exact location
only when the broker marked it public). Orchestration lives in
src/agents/orchestrator.ts; availability/booking decisions in
src/agents/booking-agent.ts + src/modules/calendar.
