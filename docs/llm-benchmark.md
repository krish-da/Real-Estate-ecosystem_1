# Choosing the LLM (benchmark step — provider deliberately not locked)

Phase 5 works fully offline with the deterministic qualifier/responder.
An LLM only improves understanding of messy Hindi/Hinglish and reply tone;
facts (listings, prices, matching, booking) always come from code + database.

## Before locking a provider/model
1. Collect 30–50 sample customer messages (English/Hindi/Hinglish, lakh/crore
   budgets, areas, timelines) with hand-labelled expected extraction JSON.
2. Shortlist 2–3 current small/fast models with OpenAI-compatible APIs.
   Check current per-million-token pricing on each provider's official page
   that week — prices/models change often, do not rely on old blog posts.
3. For each candidate, set `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` in
   `.env.local`, run the samples through `POST /api/agent/extract`, and score:
   field accuracy, latency, cost per 1,000 messages, failure behaviour.
4. Pick the cheapest model that clears your accuracy bar; keep the rule
   extractor as fallback (already wired: LLM errors fall back to rules).
5. Re-run the benchmark quarterly or when a provider retires a model.

Cost guardrails already in code: daily agent-reply cap per conversation,
reply length cap, extraction temperature 0, structured JSON only.
Set a hard monthly spend limit in the provider dashboard as well.
