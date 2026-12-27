# LeadAgent (placeholder name) — Real Estate Lead Agent, Phase 1–8

Real deliverable product (separate from the sales demo Space). Phase 1–4:
**broker-wise login + each broker's own buy/rent listings** (private owner
details, photo upload) **+ CRM: leads pipeline, clients, client requirements
saved with name/phone, rule-based scoring and property matching
+ Calendar: day/week/month/year appointments (IST), site visits, insights
+ WhatsApp inbox with AI responder/qualifier agents
+ conversational booking: property cards → customer picks a number →
free IST slot options → site visit booked on the calendar, with
reschedule/cancel in chat
+ follow-ups (Day 1/3/7 nudges, visit reminders, post-visit, reactivation)
and daily/weekly owner reports, human takeover queue, per-broker usage
caps with graceful degradation, settings, and sanitized audit/agent-run
views** (simulated sending and rule-based extraction
by default; real WhatsApp Cloud API + LLM activate via server env vars —
see "Go live" below). Approved 2026-12-22: Supabase for auth + database,
placeholder name, everything else deferred.

> **Live Supabase is NOT connected yet** (no project/credentials exist). The app
> runs immediately in clearly-labelled **LOCAL DEMO MODE** with two seeded
> brokers. Adding Supabase env vars switches it to real Auth + Postgres + Storage.
> **Live WhatsApp and live LLM are NOT connected** (no Meta/LLM credentials
> exist yet) — demo sends are simulated and extraction is rule-based offline.

## Run locally (full-screen in your browser)

Prerequisite: Node.js 20+ (check: `node -v`).

```bash
cd real-estate-lead-agent
npm install
npm run dev
```

Open **http://localhost:3000** — it redirects to the login screen.
(Port 3000; if busy, Next.js will offer another port — use the URL it prints.)

### Demo logins (local demo mode only)
| Broker | Email | Password | Sees |
|---|---|---|---|
| Sharma Properties | `amit@demo.in` | `demo1234` | 2 Pune listings (Hinjewadi buy, Wakad rent) |
| Patil Realty | `sneha@demo.in` | `demo1234` | 1 Baner listing only |

Try this first, in order:
1. Log in as Amit → dashboard → you see only Sharma listings.
2. **+ Add listing** → add a buy/rent listing with area, BHK, price, photo,
   and private owner name/phone → Save.
3. Search/filter by area, Buy/Rent, BHK, status.
4. Log out, log in as Sneha → Amit's listings are invisible. That is tenant
   isolation (also proven by `npm test`).
5. Owner name/phone appear only in the orange "Private (only you)" box on your
   own cards — never in client-facing views (`PublicListingPreview` cannot
   even receive those fields).
6. **CRM · Leads** (sidebar) → pipeline by stage (New → Won/Lost), search/filter
   by stage/source/hot-warm-cold, pipeline or list view, follow-up task list.
7. Click **Rahul Mehta (Demo)** → HOT score with reasons, requirement saved
   with his name (+ history), and matching properties from *your* listings
   only. Move his stage, add a note, add a follow-up task.
8. **+ Add lead** → manual lead entry: client name/phone + requirement
   (buy/rent, budget, areas, BHK, timeline, loan status) saved together.
   Source (WhatsApp/ads/portal/website/manual) is recorded only — live
   capture arrives Phase 5.
9. Log in as Sneha → Amit's leads/clients/requirements are invisible.
10. **📅 Calendar** (sidebar) → Day/Week/Month/Year views (all times IST),
    Prev/Today/Next. Seeded demo appointments sit around the current week.
    Insights on top: visits this week, upcoming, no-show rate, hot leads
    without a visit. **+ New appointment** → site visit/call/meeting/follow-up,
    link a lead + listing, set a reminder (stored; sending comes Phase 5/7).
    Overlapping a scheduled appointment shows a ⚠️ warning (Supabase mode
    blocks double-booking in the database itself).
11. Mark appointments Done / No-show / Cancel, or Edit to reschedule.
12. CRM → Rahul → **📅 Book visit** on a matching property (or + Book site
    visit) → booking moves him to "Visit booked", logs in his timeline, and
    appears on the calendar + dashboard "Upcoming appointments".

13. **💬 WhatsApp Inbox** (sidebar) → seeded threads for Rahul/Priya.
    Toggle **Human takeover** (agent pauses), mark opt-out, or reply manually
    as broker (simulated send in demo mode).
14. **Simulated incoming message tester** (bottom of Inbox): pick a lead (or
    a new WhatsApp lead), tap an Example (English/Hinglish/Hindi/human/STOP)
    or type as the customer → **Send as customer**. Watch the pipeline steps:
    qualifier extracts budget/area/BHK → CRM requirement + score + stage
    update → matcher searches YOUR listings → responder replies. Then check
    the thread above and the lead in CRM.
15. Try `STOP` (agent stops, no reply) and "talk to a human" (handoff +
    takeover switches on). Log in as Sneha — Amit's threads are invisible.
16. **Phase 6 full booking flow** (Inbox tester, use a *new WhatsApp lead*
    for the cleanest run): Example 1 (enquiry) → agent replies with numbered
    property cards (₹ lakh/crore, own listings only) → send `1` → agent
    offers free IST slot options → send a slot number or `Sunday 11 baje`
    (Example 3) → ✅ confirmation, appointment on **📅 Calendar**, lead stage
    **Visit booked**, activity in CRM timeline.
17. Then send `reschedule` → pick a new time; send `cancel visit` → visit
    cancelled and slot freed. Ambiguous replies ("yes") re-ask with numbered
    options; expired offers re-offer fresh times instead of booking stale.
18. Broker-side: CRM lead → **💬 Send matches on WhatsApp**, or Inbox thread
    → **🏠 Send matching properties**. The customer's numbered reply then
    continues into slot offers automatically.

19. **🔁 Follow-ups** (sidebar) → seeded jobs for Priya/Rahul. Press
    **▶ Run due follow-ups now** → due jobs send (simulated) and land in
    **💬 WhatsApp Inbox** + the lead's CRM timeline. Press **+1 day
    (simulated)** then Run again to see tomorrow's jobs fire. **🗓️ Schedule
    follow-ups for all leads** runs the idempotent planner (Day 1/3/7,
    reminders 1d/1h before visits, post-visit, no-show, reactivation).
    Cancel/reschedule any scheduled job. Rules: no sends 10pm–8am IST,
    max 1 follow-up/lead/day, stops on reply/booking/won/lost, opt-out and
    human takeover always suppress.
20. **☀️ Owner reports** (sidebar) → **Generate today's report** → new
    leads, hot/warm/cold, visits today/upcoming, no-shows, follow-ups
    sent/due, pipeline + value, top hot leads to call, and WhatsApp-ready
    text (📋 Copy). **Weekly summary** too; history is kept. Optional
    ✨ LLM summary rewords only — numbers are deterministic.

21. **Phase 8 takeover/caps/audit**: **🙋 Takeover queue** (sidebar) → seeded
    escalations for Priya (negotiation, SLA timer) — **Take over chat** pauses
    the agent (visit reminders still send per Settings), handover brief shows
    requirement/score/matches/last messages/next action; **Hand back to agent**
    resumes. In **💬 WhatsApp Inbox** tester try Example 10
    ("Final price batao, discount chahiye…") or Example 11 (angry/fraud) →
    auto-escalation + takeover. Lead detail also has one-tap takeover.
22. **⚙️ Settings & caps** → usage meters + estimated agent spend per broker,
    Pilot/Growth placeholder presets, custom caps (agent replies, follow-ups,
    LLM calls/tokens/₹, WhatsApp — daily/monthly, IST reset), working/quiet
    hours, takeover preferences, connection status (env presence only).
    Try setting Agent replies/day to 1, save, send two tester messages:
    second gets a template acknowledgement + cap escalation, never silence.
23. **🧾 Audit & agent runs** → filter by agent/lead/action, see model/tokens/
    estimated cost/latency/steps, export CSV. Owner name/phone and secrets
    are stripped before recording and export. Dashboard shows escalation
    alerts + today's usage vs caps.

Demo-mode data is saved in your browser (localStorage), not a server. Clearing
browser storage resets to the seeded listings.

## Connect real Supabase (when ready — you create the account)
1. Create a free project at https://supabase.com (your account; nothing here
   creates accounts or spends money for you).
2. In Supabase → SQL Editor, paste and run
   `supabase/migrations/202612220001_phase1_2_brokers_listings.sql` then
   `supabase/migrations/202612220002_phase3_crm.sql` (clients, leads,
   client_requirements, lead_activities, tasks — broker_id RLS on all), then
   `supabase/migrations/202612220003_phase4_calendar.sql` (appointments —
   broker_id RLS + database no-double-booking constraint), then
   `supabase/migrations/202612220004_phase5_messaging.sql` (conversations,
   messages, agent_runs, broker_whatsapp_config — broker_id RLS on all), then
   `supabase/migrations/202612220005_phase6_conversational_booking.sql`
   (conversations.booking_state, booking_offers audit table with RLS,
   listings.public_location/location_is_public opt-in), then
   `supabase/migrations/202612220006_phase7_followups_reports.sql`
   (followups job queue + owner_reports, broker_id RLS, due/status indexes),
   then `supabase/migrations/202612220007_phase8_takeover_caps_audit.sql`
   (broker_settings, usage_events, audit_events, escalations + takeover/
   origin/agent-run metric columns, broker_id RLS on all)
   (or with the Supabase CLI: `supabase link` then `supabase db push`).
   This creates `brokers`, `profiles`, `listings`, Row-Level-Security policies
   (`broker_id` isolation), a `public_listings` view without owner fields, and
   the private `listing-photos` storage bucket with per-broker folder policies.
3. Supabase → Project Settings → API: copy Project URL + anon public key.
4. `cp .env.example .env.local` and fill:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
   ```
   Never put the service-role key in browser code or commit real keys.
5. Restart `npm run dev`. The login screen now shows SUPABASE MODE and a
   "New broker? Create workspace" sign-up. Each sign-up creates that broker's
   workspace via the `create_broker_workspace` RPC; RLS keeps brokers apart
   in Postgres itself.
6. Optional: Supabase → Authentication → turn email confirmation on/off to
   taste for pilots.

## Go live: WhatsApp + LLM (you supply the accounts/keys)
Nothing here creates accounts or spends money for you. To connect for real:
1. **Supabase first** (above), including the Phase 5 migration, and set
   `SUPABASE_SERVICE_ROLE_KEY` in server env only (Vercel/host env, never browser).
2. **Meta WhatsApp**: create a Meta developer app + WhatsApp Business Account
   (direct Cloud API) OR sign up with a BSP (e.g. an Indian WhatsApp provider)
   if you want managed onboarding/templates/billing. Get a business phone
   number, permanent access token, phone_number_id, and app secret.
3. Set server env: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
   `WHATSAPP_VERIFY_TOKEN` (invent a long random string),
   `WHATSAPP_APP_SECRET`. In Meta app → WhatsApp → Configuration, set webhook
   URL `https://<your-domain>/api/whatsapp/webhook` with the same verify token,
   subscribe to `messages`.
4. In Supabase, insert a `broker_whatsapp_config` row mapping that
   `phone_number_id` → the broker's id (this is how incoming messages find
   the right broker; no secrets are stored in this table).
5. **LLM (optional)**: benchmark 2–3 small models first (`docs/llm-benchmark.md`),
   then set `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` in server env.
   Without it, the rule-based qualifier/responder keeps working.
6. Create/approve WhatsApp message templates in Meta Business Manager for
   messages outside the 24-hour window (follow-ups, Phase 7).
   Note Meta per-message pricing for India and opt-in/opt-out rules; the
   agent already honours STOP and caps replies per conversation per day.

## Deploy (outline, not done yet)
- Push this folder to a GitHub repo.
- Import it in Vercel (framework preset: Next.js), set the two
  `NEXT_PUBLIC_SUPABASE_*` env vars in Vercel, deploy. Add your domain later
  when the product name is decided.
- **Cron worker (Phase 7)**: set `CRON_SECRET` in host env, then schedule
  `POST /api/jobs/run` every 10 min. Vercel: add `vercel.json` with
  `{"crons":[{"path":"/api/jobs/run","schedule":"*/10 * * * *"}]}` —
  Vercel sends `Authorization: Bearer $CRON_SECRET` automatically.
  Railway/Render/external cron: call the URL with that header.
  Without `CRON_SECRET` + Supabase service env the route returns
  `not_configured` and sends nothing. It claims each due job once
  (no double-send), defers in quiet hours, suppresses opt-out/takeover,
  sends free-form text inside the 24h window and the approved template
  (`WHATSAPP_FOLLOWUP_TEMPLATE`) outside it.

## Project structure (multi-file; every agent in its own file)
```
src/app/                 pages: login, dashboard, listings/*, crm, crm/leads/*, calendar, inbox, followups, reports, takeover, audit, settings
src/app/api/             whatsapp/webhook, whatsapp/send, agent/extract, jobs/run (cron), reports/summary, ops/status (env presence only)
src/components/          DashboardShell, Listing*, crm/, calendar/ (AppointmentForm)
src/modules/crm/         types, crm (tenant isolation), scoring, matching, demo-crm-data
src/modules/calendar/    types, time (IST), calendar (isolation/overlap/insights), demo data
src/modules/messaging/   conversations/messages/agent-runs types, isolation, demo threads
src/modules/conversation/ booking state machine, slot parser (EN/Hindi/Hinglish), property cards
src/lib/whatsapp/        Cloud API client + template stub + signature check, webhook parser
src/lib/llm/             OpenAI-compatible provider layer (server-only), rules fallback
src/lib/                 types, listings (tenant-isolation logic), demo-data, store
src/lib/supabase/        client + listings & CRM repositories (real mode)
src/modules/followups/   job queue, planner/runner, EN/Hinglish templates, quiet hours
src/modules/reports/     deterministic daily/weekly owner report + WhatsApp text
src/modules/ops/         takeover/escalations, usage caps + degradation, settings, sanitized audit
src/agents/              matcher (3), booking (4+6), responder + qualifier +
                         orchestrator (5+6), followup + manager (7) — all real
src/modules/             billing (Phase 9) placeholder
supabase/migrations/     SQL: tables, RLS, storage policies
src/lib/__tests__/       tenant-isolation tests
```

## Tests
```bash
npm test          # 54 tests: + takeover suppression/hand-back, escalation triggers, cap degradation/reset, usage isolation, audit sanitization/export
npm run typecheck # TypeScript
npm run build     # production build
```

## NOT yet connected (do not promise these to clients yet)
Live WhatsApp number + live LLM (code is built and env-gated; needs your
Meta/LLM accounts and keys above — demo mode simulates the full Phase 6
booking + follow-up conversations; real sends need Meta templates/keys),
billing/Razorpay (Phase 9), public deployment, and a real
Supabase project (until you add your keys).
The sales demo Space remains the visual/pitch layer with sample data.
