import type { Listing } from "@/lib/types";
import { TenantIsolationError } from "@/lib/listings";
import type { CrmData } from "@/modules/crm/types";
import { addActivity, addRequirement, currentRequirement, getClientForBroker, getLeadForBroker, moveLeadStage, updateClient } from "@/modules/crm/crm";
import { matchListings, type PropertyMatch } from "@/modules/crm/matching";
import { scoreLead } from "@/modules/crm/scoring";
import type { InboxData } from "@/modules/messaging/types";
import { agentRepliesToday, appendMessage, MAX_AGENT_REPLIES_PER_DAY } from "@/modules/messaging/messaging";
import type { Appointment } from "@/modules/calendar/types";
import { createAppointment, setAppointmentStatus, updateAppointment } from "@/modules/calendar/calendar";
import { fmtIst, istParts } from "@/modules/calendar/time";
import type { BookingState, OfferedSlot } from "@/modules/conversation/types";
import { idleBookingState, isOfferExpired } from "@/modules/conversation/types";
import { isAffirmative, parseChoice, parseSlotRequest, wantsCancelVisit, wantsMatches, wantsReschedule, wantsVisit } from "@/modules/conversation/slot-parser";
import { formatBookingConfirmation, formatMatches, formatSlotOptions, publicLocationOf } from "@/modules/conversation/cards";
import { beginReschedule, isAwaitingChoice, markBooked, markCancelled, offerListings, offerSlots } from "@/modules/conversation/state-machine";
import { checkBooking, proposeVisitSlots, toOfferedSlot } from "./booking-agent";
import { extractRequirement, isOptOut, isSensitiveOrComplex, mergeRequirement, wantsHuman, type ExtractedRequirement } from "./qualifier-agent";
import type { FollowupData } from "@/modules/followups/types";
import type { OpsData } from "@/modules/ops/types";
import { addEscalation, checkCap, detectEscalation, privateValuesOf, recordAudit,
  recordUsage, settingsForBroker, usageSummary } from "@/modules/ops/ops";
import { detectLanguage, draftReply, stripPrivateFields } from "./responder-agent";
/** orchestrator — Phase 5 qualifier/responder + Phase 6 conversational
 * booking. Coordinates qualifier → CRM → matcher (property cards) →
 * customer picks listing → booking-agent slot offers → customer picks/types
 * a time → appointment + Visit booked stage + confirmation. Cancel and
 * reschedule work in chat. Guardrails: opt-out stops everything, human
 * takeover pauses, sensitive topics hand off, daily cap, only the broker's
 * own listings, never private owner fields, expired offers re-offer instead
 * of booking stale slots, conflicts offer alternatives. Pure over state so
 * demo mode, tests and the server webhook share it. */
export type BookingAction = "offered_listings" | "offered_slots" | "booked" |
  "rescheduled" | "cancelled" | "reasked" | null;
export interface PipelineResult {
  crm: CrmData; inbox: InboxData; appointments: Appointment[]; steps: string[];
  reply: string | null;
  status: "replied" | "paused_takeover" | "opted_out" | "handoff" | "capped";
  extracted: ExtractedRequirement; scoreLabel?: string;
  bookingAction: BookingAction; appointmentId?: string | null;
  /** Phase 8 ops state after caps/audit/escalation recording (if supplied) */
  ops?: OpsData;
}
let seq = 0;
const uid = (p: string, now: string) =>
  `${p}_${now.replace(/[^a-zA-Z0-9_-]/g, "_")}_${++seq}`;
export function processIncomingMessage(args: {
  crm: CrmData; inbox: InboxData; listings: Listing[]; appointments?: Appointment[];
  brokerId: string; brokerBusinessName: string; leadId: string;
  text: string; now?: Date; extractedOverride?: ExtractedRequirement;
  replyOverride?: string; simulated?: boolean;
  /** Phase 8: when supplied, broker caps/audit/escalations are enforced+recorded */
  ops?: OpsData; followups?: FollowupData;
  llmUsage?: { model: string; tokensIn: number; tokensOut: number; costInr: number; latencyMs?: number };
}): PipelineResult {
  const now = args.now ?? new Date(); const nowIso = now.toISOString();
  const steps: string[] = []; let { crm, inbox } = args;
  let appointments = args.appointments ?? [];
  let ops: OpsData | undefined = args.ops;
  const settings = ops ? settingsForBroker(ops, args.brokerId,
    { businessName: args.brokerBusinessName }) : null;
  const priv = privateValuesOf(args.listings, args.brokerId);
  const audit = (action: string, summary: string, actor: "agent"|"broker"|"system" = "agent",
    details: Record<string, string|number|boolean|null> = {}) => {
    if (ops) ops = recordAudit(ops, { brokerId: args.brokerId, actor, action,
      entityType: "conversation", entityId: convId, leadId: args.leadId, summary,
      details, createdAt: nowIso }, priv);
  };
  const lang = detectLanguage(args.text);
  const lead = getLeadForBroker(crm, args.brokerId, args.leadId);
  if (!lead) throw new TenantIsolationError("Lead not found in this broker workspace");
  const client = getClientForBroker(crm, args.brokerId, lead.clientId);
  let conv = inbox.conversations.find(c => c.brokerId === args.brokerId && c.leadId === args.leadId);
  if (!conv) {
    conv = { id: uid("conv", nowIso), brokerId: args.brokerId, leadId: args.leadId, clientId: lead.clientId,
      channel: "whatsapp", customerPhone: client?.phone ?? "", humanTakeover: false, optedOut: false,
      bookingState: idleBookingState(nowIso), lastMessageAt: nowIso, createdAt: nowIso };
    inbox = { ...inbox, conversations: [...inbox.conversations, conv] };
    steps.push("Created WhatsApp conversation for this lead");
  }
  const convId = conv.id;
  let state: BookingState = conv.bookingState ?? idleBookingState(nowIso);
  inbox = appendMessage(inbox, args.brokerId, { id: uid("msg", nowIso), brokerId: args.brokerId,
    conversationId: convId, leadId: args.leadId, direction: "inbound", sender: "customer",
    body: args.text, status: "received", externalId: "", createdAt: nowIso });
  steps.push("Saved incoming customer message");
  const setState = (s: BookingState) => { state = s;
    inbox = { ...inbox, conversations: inbox.conversations.map(c =>
      c.id === convId ? { ...c, bookingState: s } : c) }; };
  const logRun = (status: PipelineResult["status"] | "ok", summary: string) => {
    inbox = { ...inbox, agentRuns: [...inbox.agentRuns, { id: uid("run", nowIso), brokerId: args.brokerId,
      conversationId: convId, leadId: args.leadId, agent: "orchestrator",
      status: status === "replied" ? "ok" : status, summary, createdAt: nowIso,
      model: args.llmUsage?.model ?? "rules (no LLM)", tokensIn: args.llmUsage?.tokensIn ?? 0,
      tokensOut: args.llmUsage?.tokensOut ?? 0, costInr: args.llmUsage?.costInr ?? 0,
      latencyMs: args.llmUsage?.latencyMs,
      inputSummary: args.text.slice(0, 160), outputSummary: summary,
      toolActions: steps.slice(-4) }] };
    if (ops && args.llmUsage) ops = recordUsage(ops, { brokerId: args.brokerId, kind: "llm_call",
      quantity: 1, tokens: args.llmUsage.tokensIn + args.llmUsage.tokensOut,
      costInr: args.llmUsage.costInr, leadId: args.leadId, conversationId: convId,
      note: `LLM ${args.llmUsage.model} (estimated cost)`, createdAt: nowIso });
  };
  const activity = (body: string) => {
    crm = addActivity(crm, args.brokerId, { id: uid("act", nowIso), brokerId: args.brokerId,
      leadId: args.leadId, kind: "message", body, createdAt: nowIso });
  };
  const done = (reply: string | null, status: PipelineResult["status"],
    extracted: ExtractedRequirement, bookingAction: BookingAction = null,
    scoreLabel?: string): PipelineResult => {
    if (reply) {
      const clean = stripPrivateFields(reply, args.listings);
      inbox = appendMessage(inbox, args.brokerId, { id: uid("msg", nowIso), brokerId: args.brokerId,
        conversationId: convId, leadId: args.leadId, direction: "outbound", sender: "agent",
        body: clean, status: args.simulated === false ? "queued" : "simulated",
        externalId: "", createdAt: nowIso,
        origin: status === "capped" ? "template_ack" : "responder" });
      if (status === "handoff")
        inbox = { ...inbox, conversations: inbox.conversations.map(c =>
          c.id === convId ? { ...c, humanTakeover: true,
            takeoverReason: "Auto-escalation: customer needs a human",
            takeoverAt: nowIso, takeoverBy: "agent" } : c) };
      logRun(status, `Phase 6 pipeline: ${bookingAction ?? status}; stage=${state.stage}.`);
      audit(status === "handoff" ? "escalation_reply" : "agent_reply",
        `Agent reply sent (${bookingAction ?? status})`, "agent", { status });
      return { crm, inbox, appointments, steps, reply: clean, status, extracted,
        scoreLabel, bookingAction, appointmentId: state.appointmentId, ops };
    }
    logRun(status, `No reply: ${status}.`);
    audit("agent_no_reply", `Agent sent no reply: ${status}`, "system", { status });
    return { crm, inbox, appointments, steps, reply: null, status, extracted,
      scoreLabel, bookingAction, appointmentId: state.appointmentId, ops };
  };
  // Guardrails first: opt-out, human takeover, daily cap (override booking)
  if (isOptOut(args.text) || conv.optedOut) {
    if (!conv.optedOut) {
      inbox = { ...inbox, conversations: inbox.conversations.map(c => c.id === convId ? { ...c, optedOut: true } : c) };
      steps.push("Opt-out detected — agent stopped, no reply sent");
      activity("Customer opted out (STOP). Agent stopped; do not message unless they write again and opt in.");
    } else steps.push("Conversation is opted out — agent stayed silent");
    return done(null, "opted_out", { found: [] });
  }
  if (conv.humanTakeover) {
    steps.push("Human takeover is ON — agent paused, broker replies manually");
    return done(null, "paused_takeover", { found: [] });
  }
  if (agentRepliesToday(inbox, convId, now) >= MAX_AGENT_REPLIES_PER_DAY) {
    steps.push(`Daily agent reply cap (${MAX_AGENT_REPLIES_PER_DAY}) reached — handed to broker`);
    return done(null, "capped", { found: [] });
  }
  // Phase 8 broker-level caps: graceful degradation, never silence/surprise.
  if (ops && settings) {
    const usage = usageSummary({ ops, inbox, followups: args.followups,
      brokerId: args.brokerId, now });
    const llmCap = checkCap(settings, usage, "llm");
    if (llmCap.status !== "ok") {
      steps.push(`LLM cap: ${llmCap.reasons.join("; ")} — ${llmCap.fallback}`);
      audit("cap_hit", `LLM cap hit: ${llmCap.reasons.join("; ")}`, "system", { kind: "llm" });
      // Rule-based pipeline below continues; no LLM spend beyond cap.
    }
    const replyCap = checkCap(settings, usage, "agent_reply");
    const waCap = checkCap(settings, usage, "whatsapp");
    if (replyCap.status !== "ok" || waCap.status === "blocked") {
      const reasons = [...replyCap.reasons, ...waCap.reasons].join("; ");
      steps.push(`Broker usage cap reached (${reasons}) — template acknowledgement + broker escalation`);
      audit("cap_hit", `Usage cap hit: ${reasons}`, "system", { kind: "agent_reply" });
      const esc = addEscalation(ops, { brokerId: args.brokerId, leadId: args.leadId,
        conversationId: convId, trigger: "cap_hit",
        reason: `Agent cap reached (${reasons}) — broker to reply personally`,
        priority: "high", createdAt: nowIso, slaMinutes: settings.takeover.slaMinutes });
      ops = esc.ops;
      const ackAlready = inbox.messages.some(m => m.conversationId === convId
        && m.origin === "template_ack"
        && m.createdAt.slice(0, 10) === nowIso.slice(0, 10));
      if (waCap.status === "blocked" || ackAlready) return done(null, "capped", { found: [] });
      return done(lang === "en"
        ? `Thanks for your message — our team will reply personally shortly. (${args.brokerBusinessName})`
        : `Dhanyavaad — hamari team jald hi personally reply karegi. (${args.brokerBusinessName})`,
        "capped", { found: [] });
    }
  }
  const ownListing = (id: string | null) =>
    args.listings.find(l => l.id === id && l.brokerId === args.brokerId);
  const bookedAppt = () => {
    const byId = state.appointmentId
      ? appointments.find(a => a.id === state.appointmentId && a.brokerId === args.brokerId
          && a.status === "scheduled") : undefined;
    return byId ?? appointments.filter(a => a.brokerId === args.brokerId && a.leadId === args.leadId
      && a.kind === "site_visit" && a.status === "scheduled" && Date.parse(a.startsAt) > now.getTime())
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  };
  const slotReq = parseSlotRequest(args.text, now);
  const explicitSlot: OfferedSlot | null = slotReq ? toOfferedSlot(slotReq.startsAt, slotReq.endsAt) : null;

  const offerSlotOptions = (listing: Listing, prefix?: string): PipelineResult => {
    const slots = proposeVisitSlots({ brokerId: args.brokerId, leadId: args.leadId },
      appointments, now, 4, 60, state.appointmentId ?? undefined);
    if (!slots.length) {
      steps.push("No free visit slots in the next week — handed to broker");
      return done(lang === "en"
        ? "I don't see a free visit slot this week. Our team will confirm a time with you personally."
        : "Is hafte koi free visit slot nahi dikh raha. Hamari team aapko personally time confirm karegi.",
        "handoff", { found: [] }, "reasked");
    }
    setState(state.appointmentId && state.stage !== "awaiting_slot"
      ? beginReschedule(now, { ...state, selectedListingId: listing.id }, slots)
      : offerSlots(now, state, listing.id, slots));
    steps.push(`Booking agent offered ${slots.length} free IST slots (no calendar clashes)`);
    const body = formatSlotOptions(slots, lang, listing.title);
    return done(prefix ? `${prefix}\n\n${body}` : body, "replied", { found: [] }, "offered_slots");
  };
  const bookAt = (listing: Listing, slot: OfferedSlot): PipelineResult => {
    const existing = state.appointmentId ? bookedAppt() : undefined;
    const hourIst = istParts(slot.startsAt).hh;
    const conflict = !checkBooking({ brokerId: args.brokerId }, appointments,
      slot.startsAt, slot.endsAt, existing?.id).ok;
    if (Date.parse(slot.startsAt) <= now.getTime() || hourIst < 9 || hourIst > 19 || conflict) {
      steps.push(conflict
        ? "Chosen slot clashes with the broker calendar — offering alternatives (no double-booking)"
        : "Chosen time is past/outside visit hours — offering alternatives");
      return offerSlotOptions(listing, lang === "en"
        ? `Sorry, ${slot.label} is not available. Here are the nearest free times:`
        : `Sorry, ${slot.label} available nahi hai. Ye nearest free time hain:`);
    }
    const input = { kind: "site_visit" as const, status: "scheduled" as const,
      title: `Site visit — ${client?.name ?? "client"} · ${listing.title}`,
      leadId: args.leadId, clientId: lead.clientId, listingId: listing.id,
      startsAt: slot.startsAt, endsAt: slot.endsAt,
      location: publicLocationOf(listing), notes: "Booked conversationally on WhatsApp (Phase 6).",
      reminderMinutes: 60 };
    let apptId: string; const rescheduled = Boolean(existing);
    if (existing) {
      appointments = updateAppointment(appointments, args.brokerId, existing.id, input, nowIso);
      apptId = existing.id;
      steps.push(`Appointment rescheduled to ${slot.label} (IST), reminder stored (60 min)`);
      activity(`Site visit rescheduled in chat: ${listing.title} · ${fmtIst(slot.startsAt)} · ${input.location}`);
    } else {
      apptId = uid("appt", nowIso);
      appointments = createAppointment(appointments, args.brokerId, input, apptId, nowIso);
      steps.push(`Appointment created: ${slot.label} (IST), reminder stored (60 min)`);
      activity(`Site visit booked in chat: ${listing.title} · ${fmtIst(slot.startsAt)} · ${input.location}`);
    }
    const fresh = getLeadForBroker(crm, args.brokerId, args.leadId)!;
    if (["new", "contacted", "qualified"].includes(fresh.stage)) {
      crm = moveLeadStage(crm, args.brokerId, args.leadId, "visit_booked", nowIso);
      steps.push("Lead stage → Visit booked");
    }
    setState(markBooked(now, state, listing.id, apptId));
    return done(formatBookingConfirmation({ listing, startsAt: slot.startsAt,
      clientName: client?.name ?? "", lang, rescheduled }),
      "replied", { found: [] }, rescheduled ? "rescheduled" : "booked");
  };

  // --- Cancel / reschedule intents (booked state) ---
  if (wantsCancelVisit(args.text)) {
    const appt = bookedAppt();
    if (!appt) return done(lang === "en"
      ? "You don't have a site visit booked with us right now. Tell me your budget, area and BHK and I'll suggest options."
      : "Abhi aapki koi site visit booked nahi hai. Budget, area aur BHK bata dijiye, main options bhej dunga.",
      "replied", { found: [] }, "reasked");
    appointments = setAppointmentStatus(appointments, args.brokerId, appt.id, "cancelled", nowIso);
    const fresh = getLeadForBroker(crm, args.brokerId, args.leadId)!;
    if (fresh.stage === "visit_booked")
      crm = moveLeadStage(crm, args.brokerId, args.leadId, "qualified", nowIso);
    activity(`Site visit cancelled in chat: ${appt.title} · ${fmtIst(appt.startsAt)}`);
    steps.push("Appointment cancelled, slot freed, lead stage back to Qualified");
    setState(markCancelled(now));
    return done(lang === "en"
      ? `Done — your site visit on ${fmtIst(appt.startsAt)} is cancelled. Whenever you're ready, reply and I'll suggest fresh options and times.`
      : `Done — ${fmtIst(appt.startsAt)} wali site visit cancel kar di hai. Jab ready hon, reply kijiye, main fresh options aur time bhej dunga.`,
      "replied", { found: [] }, "cancelled");
  }
  if (wantsReschedule(args.text)) {
    const appt = bookedAppt();
    if (!appt) return done(lang === "en"
      ? "There's no booked visit to reschedule yet. Share your requirement and I'll suggest properties and times."
      : "Reschedule karne ke liye abhi koi visit booked nahi hai. Requirement bata dijiye, main properties aur time bhej dunga.",
      "replied", { found: [] }, "reasked");
    const listing = ownListing(appt.listingId ?? state.selectedListingId);
    setState({ ...state, stage: "awaiting_reschedule_slot", appointmentId: appt.id,
      selectedListingId: listing?.id ?? state.selectedListingId, updatedAt: nowIso });
    steps.push("Reschedule requested — keeping the same property, offering new times");
    if (explicitSlot && listing) return bookAt(listing, explicitSlot);
    if (listing) return offerSlotOptions(listing, lang === "en"
      ? `No problem — your current visit is ${fmtIst(appt.startsAt)}. Pick a new time:`
      : `Koi baat nahi — abhi visit ${fmtIst(appt.startsAt)} par hai. Naya time chuniye:`);
  }

  // --- Awaiting a slot pick ---
  if (state.stage === "awaiting_slot" || state.stage === "awaiting_reschedule_slot") {
    const listing = ownListing(state.selectedListingId);
    if (!listing || listing.availability !== "available") {
      steps.push("Selected listing is no longer available — re-offering matches");
      setState({ ...idleBookingState(nowIso), appointmentId: state.appointmentId });
    } else if (explicitSlot) {
      steps.push(`Customer named a time: ${explicitSlot.label}`);
      return bookAt(listing, explicitSlot);
    } else {
      const pick = parseChoice(args.text, state.offeredSlots.length);
      if (pick && isOfferExpired(state, now)) {
        steps.push("Offered slots expired — re-offering fresh times instead of booking a stale slot");
        return offerSlotOptions(listing, lang === "en"
          ? "Those times have expired — here are fresh options:"
          : "Wo time options expire ho gaye — ye fresh options hain:");
      }
      if (pick) {
        const slot = state.offeredSlots[pick - 1];
        steps.push(`Customer picked slot ${pick}: ${slot.label}`);
        return bookAt(listing, slot);
      }
      if (isAffirmative(args.text) || wantsVisit(args.text)) {
        steps.push("Ambiguous reply while awaiting slot — re-asking with numbered options");
        return done(formatSlotOptions(state.offeredSlots, lang, listing.title),
          "replied", { found: [] }, "reasked");
      }
      // otherwise fall through: customer may be changing requirement
    }
  }
  // --- Awaiting a listing pick ---
  if (state.stage === "awaiting_listing_choice" && !wantsMatches(args.text)) {
    const pick = parseChoice(args.text, state.offeredListingIds.length);
    const byName = state.offeredListingIds.map(id => ownListing(id)).find(l =>
      l && (args.text.toLowerCase().includes(l.area.toLowerCase())
        || args.text.toLowerCase().includes(l.title.toLowerCase().slice(0, 18))));
    const chosen = pick ? ownListing(state.offeredListingIds[pick - 1]) : byName
      ?? ((explicitSlot || wantsVisit(args.text) || isAffirmative(args.text))
        && state.offeredListingIds.length === 1
        ? ownListing(state.offeredListingIds[0]) : undefined);
    if (chosen && chosen.availability === "available") {
      if (pick && isOfferExpired(state, now) && !explicitSlot) {
        steps.push("Listing offer expired — confirming the property is still available before slots");
      }
      steps.push(`Customer picked property: ${chosen.title}`);
      const slot = explicitSlot ?? state.pendingSlot;
      setState({ ...state, selectedListingId: chosen.id, pendingSlot: null, updatedAt: nowIso });
      if (slot) return bookAt(chosen, slot);
      return offerSlotOptions(chosen, lang === "en"
        ? `Great choice — *${chosen.title}*.` : `Badhaai ho, achha option chuna — *${chosen.title}*.`);
    }
    if (pick || isAffirmative(args.text)) {
      steps.push("Ambiguous/out-of-range property pick — re-asking with numbered cards");
      const req0 = currentRequirement(crm, args.brokerId, lead.clientId);
      const ms = req0 ? matchListings(req0, args.listings).slice(0, 3) : [];
      if (ms.length) {
        setState(offerListings(now, ms.map(m => m.listing.id), explicitSlot, state.appointmentId));
        return done((lang === "en" ? "Sorry, I didn't catch that. " : "Sorry, samajh nahi aaya. ")
          + formatMatches(ms, lang), "replied", { found: [] }, "reasked");
      }
    }
    // fall through to qualifier (new/changed requirement)
  }

  // --- Qualifier (Phase 5) ---
  const ownAreas = args.listings.filter(l => l.brokerId === args.brokerId).map(l => l.area);
  const extracted = args.extractedOverride ?? extractRequirement(args.text, ownAreas);
  steps.push(extracted.found.length
    ? `Qualifier extracted: ${extracted.found.join(", ")}`
    : "Qualifier found no requirement fields in this message");
  if (extracted.name && client && /whatsapp lead|unknown/i.test(client.name)) {
    crm = updateClient(crm, args.brokerId, client.id, { name: extracted.name });
    steps.push(`Saved client name: ${extracted.name}`);
  }
  const current = currentRequirement(crm, args.brokerId, lead.clientId);
  const merged = mergeRequirement(current, extracted,
    { brokerId: args.brokerId, clientId: lead.clientId, leadId: args.leadId });
  if (merged) {
    const reqAt = current && current.createdAt >= nowIso
      ? new Date(new Date(current.createdAt).getTime() + 1000).toISOString() : nowIso;
    crm = addRequirement(crm, args.brokerId, { id: uid("req", nowIso), ...merged, createdAt: reqAt });
    steps.push("Saved updated client requirement in CRM (with name)");
  } else steps.push("Requirement unchanged — no new CRM row");
  const req = currentRequirement(crm, args.brokerId, lead.clientId);
  const early = ["new", "contacted"].includes(lead.stage);
  if (early && req?.budgetMax && req.areas.length && req.bhk) {
    crm = moveLeadStage(crm, args.brokerId, args.leadId, "qualified", nowIso);
    steps.push("Lead stage → Qualified (budget + area + BHK known)");
  } else if (lead.stage === "new") {
    crm = moveLeadStage(crm, args.brokerId, args.leadId, "contacted", nowIso);
    steps.push("Lead stage → Contacted");
  }
  const freshLead = getLeadForBroker(crm, args.brokerId, args.leadId)!;
  const score = scoreLead(freshLead, req, now);
  steps.push(`Lead score: ${score.score}/100 (${score.label.toUpperCase()})`);
  const escalation = settings?.takeover.autoEscalate === false ? null : detectEscalation(args.text);
  const handoff = wantsHuman(args.text) || isSensitiveOrComplex(args.text) || Boolean(escalation);
  if (handoff) {
    steps.push(`Human handoff triggered (${escalation?.trigger ?? "customer asked / sensitive topic"}) — broker notified via takeover queue`);
    if (ops && settings) {
      const esc = addEscalation(ops, { brokerId: args.brokerId, leadId: args.leadId,
        conversationId: convId, trigger: escalation?.trigger ?? "sensitive",
        reason: escalation?.reason ?? "Sensitive/complex topic — broker to handle personally",
        priority: escalation?.priority ?? "high", createdAt: nowIso,
        slaMinutes: settings.takeover.slaMinutes });
      ops = esc.ops;
      audit("escalation", `Escalation opened: ${escalation?.trigger ?? "sensitive"}`, "system",
        { trigger: escalation?.trigger ?? "sensitive" });
    }
    const reply = stripPrivateFields(args.replyOverride ?? draftReply({
      brokerBusinessName: args.brokerBusinessName, clientName: client?.name ?? "",
      incomingText: args.text, requirement: req, matches: [], handoff }), args.listings);
    activity(`WhatsApp agent replied + human handoff flagged. Score ${score.score} (${score.label}).`);
    steps.push("Human takeover switched ON so the broker continues personally");
    return done(reply, "handoff", extracted, null, score.label);
  }
  const matches: PropertyMatch[] = req ? matchListings(req, args.listings) : [];
  if (req) steps.push(matches.length
    ? `Matcher found ${matches.length} of YOUR listings (never invented)`
    : "Matcher found no matching listing in your database");

  // Already booked + no new requirement: remind, don't re-sell
  const existing = bookedAppt();
  if (existing && (state.stage === "booked" || state.stage === "idle")
      && !extracted.found.length && !wantsMatches(args.text)) {
    if (state.stage !== "booked")
      setState(markBooked(now, state, existing.listingId ?? state.selectedListingId ?? "", existing.id));
    const listing = ownListing(existing.listingId ?? state.selectedListingId);
    steps.push("Visit already booked — sending reminder summary with reschedule/cancel options");
    return done(lang === "en"
      ? `Your site visit${listing ? ` for *${listing.title}*` : ""} is confirmed for ${fmtIst(existing.startsAt)}${existing.location ? ` at ${existing.location}` : ""}. Reply "reschedule" to change the time or "cancel visit" to cancel.`
      : `Aapki site visit${listing ? ` *${listing.title}* ke liye` : ""} ${fmtIst(existing.startsAt)} par confirm hai${existing.location ? `, ${existing.location}` : ""}. Time badalna ho to "reschedule", cancel karna ho to "cancel visit" likhiye.`,
      "replied", extracted, null, score.label);
  }
  // Direct visit request
  if ((wantsVisit(args.text) || explicitSlot) && matches.length === 1) {
    const listing = matches[0].listing;
    setState({ ...state, selectedListingId: listing.id, updatedAt: nowIso });
    if (explicitSlot) return bookAt(listing, explicitSlot);
    return offerSlotOptions(listing);
  }
  // Offer property cards (max 3) and await the pick
  if (matches.length && (extracted.found.length || wantsMatches(args.text) || wantsVisit(args.text)
      || explicitSlot || state.stage === "idle")) {
    setState(offerListings(now, matches.slice(0, 3).map(m => m.listing.id),
      explicitSlot, state.appointmentId));
    steps.push(`Sent ${Math.min(3, matches.length)} property cards — awaiting customer's number pick`);
    const reply = args.replyOverride ?? draftReply({
      brokerBusinessName: args.brokerBusinessName, clientName: client?.name ?? "",
      incomingText: args.text, requirement: req, matches, handoff: false });
    activity(`WhatsApp agent sent matching property cards. Score ${score.score} (${score.label}).`);
    return done(reply, "replied", extracted, "offered_listings", score.label);
  }
  const reply = args.replyOverride ?? draftReply({
    brokerBusinessName: args.brokerBusinessName, clientName: client?.name ?? "",
    incomingText: args.text, requirement: req, matches, handoff: false });
  activity(`WhatsApp agent replied. Score ${score.score} (${score.label}).`);
  return done(reply, "replied", extracted, null, score.label);
}

/** Broker manually sends matching property cards from lead detail / inbox.
 * Sets the conversation to awaiting_listing_choice so the customer's
 * numbered reply continues into slot offers. Simulated in demo mode. */
export function sendMatchesToLead(args: {
  crm: CrmData; inbox: InboxData; listings: Listing[]; appointments?: Appointment[];
  brokerId: string; brokerBusinessName: string; leadId: string; now?: Date;
  simulated?: boolean;
}): PipelineResult {
  const now = args.now ?? new Date(); const nowIso = now.toISOString();
  const lead = getLeadForBroker(args.crm, args.brokerId, args.leadId);
  if (!lead) throw new TenantIsolationError("Lead not found in this broker workspace");
  const client = getClientForBroker(args.crm, args.brokerId, lead.clientId);
  const req = currentRequirement(args.crm, args.brokerId, lead.clientId);
  const matches = req ? matchListings(req, args.listings).slice(0, 3) : [];
  if (!matches.length) throw new Error("No matching listings to send — add a listing that fits this requirement first.");
  let inbox = args.inbox;
  let conv = inbox.conversations.find(c => c.brokerId === args.brokerId && c.leadId === args.leadId);
  if (!conv) {
    conv = { id: uid("conv", nowIso), brokerId: args.brokerId, leadId: args.leadId,
      clientId: lead.clientId, channel: "whatsapp", customerPhone: client?.phone ?? "",
      humanTakeover: false, optedOut: false, bookingState: idleBookingState(nowIso),
      lastMessageAt: nowIso, createdAt: nowIso };
    inbox = { ...inbox, conversations: [...inbox.conversations, conv] };
  }
  if (conv.optedOut) throw new Error("Customer opted out — do not message until they opt in again.");
  const body = stripPrivateFields(formatMatches(matches, "en"), args.listings);
  inbox = appendMessage(inbox, args.brokerId, { id: uid("msg", nowIso), brokerId: args.brokerId,
    conversationId: conv.id, leadId: args.leadId, direction: "outbound", sender: "human",
    body, status: args.simulated === false ? "queued" : "simulated",
    externalId: "", createdAt: nowIso });
  const state = offerListings(now, matches.map(m => m.listing.id), null,
    conv.bookingState?.appointmentId ?? null);
  inbox = { ...inbox, conversations: inbox.conversations.map(c =>
    c.id === conv!.id ? { ...c, bookingState: state } : c) };
  const crm = addActivity(args.crm, args.brokerId, { id: uid("act", nowIso),
    brokerId: args.brokerId, leadId: args.leadId, kind: "message",
    body: `Broker sent ${matches.length} matching property cards on WhatsApp.`, createdAt: nowIso });
  return { crm, inbox, appointments: args.appointments ?? [],
    steps: [`Sent ${matches.length} property cards — awaiting customer's number pick`],
    reply: body, status: "replied", extracted: { found: [] },
    bookingAction: "offered_listings", appointmentId: state.appointmentId };
}
