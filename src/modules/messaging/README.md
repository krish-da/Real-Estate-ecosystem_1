# Messaging module (Phase 5)
WhatsApp-style conversations, messages and agent runs. Tenant isolation via
brokerId here and RLS in Postgres. Agent logic lives in src/agents/
(responder/qualifier/orchestrator); WhatsApp Cloud API client + webhook
parsing in src/lib/whatsapp/; LLM provider layer in src/lib/llm/.
Demo mode simulates sending; real sending needs Meta env vars (see README).
