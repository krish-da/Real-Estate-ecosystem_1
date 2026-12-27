import { TenantIsolationError } from "@/lib/listings";
import type { Listing } from "@/lib/types";
import type { CrmData } from "@/modules/crm/types";
import { currentRequirement, getClientForBroker, getLeadForBroker } from "@/modules/crm/crm";
import { matchListings } from "@/modules/crm/matching";
import { scoreLead } from "@/modules/crm/scoring";
import { fmtIst, istDateKey } from "@/modules/calendar/time";
import type { Appointment } from "@/modules/calendar/types";
import type { FollowupData } from "@/modules/followups/types";
import type { Conversation, InboxData } from "@/modules/messaging/types";
import { PLAN_PRESETS, type AuditEvent, type BrokerSettings, type Escalation,
  type EscalationTrigger, type OpsData, type PlanPreset, type UsageEvent, type UsageKind } from "./types";

let seq = 0;
const uid = (p: string, now: string) =>
  `${p}_${now.replace(/[^a-zA-Z0-9_-]/g, "_")}_${++seq}`;

/* ---------------- settings ---------------- */
export function defaultSettings(brokerId: string, profile?: Partial<BrokerSettings["profile"]>,
  plan: PlanPreset = "pilot", now = new Date().toISOString()): BrokerSettings {
  return { brokerId, plan, caps: { ...PLAN_PRESETS[plan].caps },
    profile: { businessName: profile?.businessName ?? "", ownerName: profile?.ownerName ?? "",
      city: profile?.city ?? "", phone: profile?.phone ?? "" },
    workingHours: { start: "09:00", end: "20:00", quietStart: "22:00", quietEnd: "08:00" },
    takeover: { autoEscalate: true, visitRemindersDuringTakeover: true, slaMinutes: 30 },
    updatedAt: now };
}
export function settingsForBroker(ops: OpsData, brokerId: string,
  profile?: Partial<BrokerSettings["profile"]>): BrokerSettings {
  return ops.settings.find(s => s.brokerId === brokerId) ?? defaultSettings(brokerId, profile);
}
export function updateSettings(ops: OpsData, brokerId: string,
  patch: Partial<Omit<BrokerSettings, "brokerId">>, now = new Date().toISOString()): OpsData {
  const cur = settingsForBroker(ops, brokerId);
  const next: BrokerSettings = { ...cur, ...patch, brokerId,
    caps: { ...cur.caps, ...(patch.caps ?? {}) },
    profile: { ...cur.profile, ...(patch.profile ?? {}) },
    workingHours: { ...cur.workingHours, ...(patch.workingHours ?? {}) },
    takeover: { ...cur.takeover, ...(patch.takeover ?? {}) }, updatedAt: now };
  // Clamp caps to sane non-negative integers (0 = feature paused by broker).
  for (const k of Object.keys(next.caps) as (keyof BrokerSettings["caps"])[])
    next.caps[k] = Math.max(0, Math.floor(Number(next.caps[k]) || 0));
  return { ...ops, settings: [...ops.settings.filter(s => s.brokerId !== brokerId), next] };
}
export function applyPlanPreset(ops: OpsData, brokerId: string, plan: PlanPreset,
  now = new Date().toISOString()): OpsData {
  return updateSettings(ops, brokerId, { plan, caps: { ...PLAN_PRESETS[plan].caps } }, now);
}

/* ---------------- audit (sanitized: no owner-private fields, no secrets) ---------------- */
const SECRET_RE = /\b(sk-[A-Za-z0-9_-]{8,}|[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{12,}|Bearer\s+\S+|api[_-]?key\s*[:=]\s*\S+|token\s*[:=]\s*\S+)/gi;
export function sanitizeAuditText(text: string, privateValues: string[] = [], maxLen = 2000): string {
  let out = String(text ?? "").replace(SECRET_RE, "[redacted]");
  for (const v of privateValues) {
    const val = (v ?? "").trim();
    if (val.length >= 3) out = out.split(val).join("[private]");
  }
  return out.slice(0, maxLen);
}
export function privateValuesOf(listings: Listing[], brokerId: string): string[] {
  return listings.filter(l => l.brokerId === brokerId)
    .flatMap(l => [l.ownerName, l.ownerPhone]).filter(Boolean);
}
export function recordAudit(ops: OpsData, e: Omit<AuditEvent, "id" | "createdAt"> & { createdAt?: string },
  privateValues: string[] = []): OpsData {
  const createdAt = e.createdAt ?? new Date().toISOString();
  const details: AuditEvent["details"] = {};
  for (const [k, v] of Object.entries(e.details ?? {})) {
    if (/owner|secret|token|api[_-]?key|password/i.test(k)) continue;
    details[k] = typeof v === "string" ? sanitizeAuditText(v, privateValues) : v;
  }
  const ev: AuditEvent = { ...e, id: uid("audit", createdAt), createdAt, details,
    summary: sanitizeAuditText(e.summary, privateValues, 600) };
  return { ...ops, auditEvents: [...ops.auditEvents, ev] };
}
export function auditForBroker(ops: OpsData, brokerId: string): AuditEvent[] {
  return ops.auditEvents.filter(a => a.brokerId === brokerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export interface AuditFilter { action?: string; leadId?: string; from?: string; to?: string; q?: string }
export function filterAudit(ops: OpsData, brokerId: string, f: AuditFilter = {}): AuditEvent[] {
  return auditForBroker(ops, brokerId).filter(a =>
    (!f.action || a.action === f.action) && (!f.leadId || a.leadId === f.leadId) &&
    (!f.from || a.createdAt >= f.from) && (!f.to || a.createdAt <= f.to) &&
    (!f.q || `${a.action} ${a.summary}`.toLowerCase().includes(f.q.toLowerCase())));
}
const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
export function auditToCsv(events: AuditEvent[], privateValues: string[] = []): string {
  const rows = [["created_at_ist", "actor", "action", "entity_type", "entity_id", "lead_id", "summary", "details"]];
  for (const a of events) rows.push([fmtIst(a.createdAt), a.actor, a.action, a.entityType,
    a.entityId, a.leadId ?? "", sanitizeAuditText(a.summary, privateValues),
    sanitizeAuditText(JSON.stringify(a.details), privateValues)]);
  return rows.map(r => r.map(csvCell).join(",")).join("\n");
}
export function agentRunsToCsv(inbox: InboxData, brokerId: string,
  filter: { agent?: string; leadId?: string; from?: string; to?: string } = {},
  privateValues: string[] = []): string {
  const runs = filterAgentRuns(inbox, brokerId, filter);
  const rows = [["created_at_ist", "agent", "status", "lead_id", "model", "tokens_in", "tokens_out",
    "cost_inr_est", "latency_ms", "input_summary", "output_summary", "tool_actions"]];
  for (const r of runs) rows.push([fmtIst(r.createdAt), r.agent, r.status, r.leadId, r.model ?? "",
    String(r.tokensIn ?? ""), String(r.tokensOut ?? ""), String(r.costInr ?? ""),
    String(r.latencyMs ?? ""), sanitizeAuditText(r.inputSummary ?? "", privateValues),
    sanitizeAuditText(r.outputSummary ?? r.summary, privateValues),
    sanitizeAuditText((r.toolActions ?? []).join("; "), privateValues)]);
  return rows.map(r => r.map(csvCell).join(",")).join("\n");
}
export function filterAgentRuns(inbox: InboxData, brokerId: string,
  f: { agent?: string; leadId?: string; from?: string; to?: string; status?: string } = {}) {
  return inbox.agentRuns.filter(r => r.brokerId === brokerId &&
    (!f.agent || r.agent === f.agent) && (!f.leadId || r.leadId === f.leadId) &&
    (!f.status || r.status === f.status) &&
    (!f.from || r.createdAt >= f.from) && (!f.to || r.createdAt <= f.to))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* ---------------- usage + caps ---------------- */
export interface UsageSummary {
  dayKey: string; monthKey: string;
  agentRepliesToday: number; agentRepliesMonth: number;
  followupSendsToday: number; followupSendsMonth: number;
  whatsappToday: number; whatsappMonth: number;
  llmCallsToday: number; llmCallsMonth: number;
  llmTokensMonth: number; llmCostMonthInr: number;
  whatsappCostMonthInrEst: number; totalCostMonthInrEst: number;
}
/** WhatsApp service-message list rate India used for estimates (₹/message).
 * Estimate only — Meta/BSP billing is authoritative. */
export const WHATSAPP_SERVICE_INR_EST = 0.115;
export function usageSummary(args: { ops: OpsData; inbox: InboxData; followups?: FollowupData;
  brokerId: string; now?: Date }): UsageSummary {
  const now = args.now ?? new Date(); const dayKey = istDateKey(now);
  const monthKey = dayKey.slice(0, 7); const b = args.brokerId;
  const inDay = (iso: string) => istDateKey(iso) === dayKey;
  const inMonth = (iso: string) => istDateKey(iso).startsWith(monthKey);
  const msgs = args.inbox.messages.filter(m => m.brokerId === b && m.direction === "outbound"
    && m.status !== "failed");
  const agentMsgs = msgs.filter(m => m.sender === "agent" && m.origin !== "followup");
  const fuJobs = (args.followups?.followups ?? []).filter(f => f.brokerId === b
    && f.status === "sent" && f.sentAt);
  const fuMsgs = msgs.filter(m => m.origin === "followup");
  const fuCount = (pred: (iso: string) => boolean) => fuJobs.length
    ? fuJobs.filter(f => pred(f.sentAt!)).length
    : fuMsgs.filter(m => pred(m.createdAt)).length;
  const llmEvents = args.ops.usageEvents.filter(e => e.brokerId === b && e.kind === "llm_call");
  const llmRuns = args.inbox.agentRuns.filter(r => r.brokerId === b
    && ((r.tokensIn ?? 0) + (r.tokensOut ?? 0) > 0 || r.model));
  const llmCalls = (pred: (iso: string) => boolean) => llmEvents.length
    ? llmEvents.filter(e => pred(e.createdAt)).reduce((n, e) => n + e.quantity, 0)
    : llmRuns.filter(r => pred(r.createdAt)).length;
  const llmTokensMonth = llmEvents.length
    ? llmEvents.filter(e => inMonth(e.createdAt)).reduce((n, e) => n + e.tokens, 0)
    : llmRuns.filter(r => inMonth(r.createdAt))
        .reduce((n, r) => n + (r.tokensIn ?? 0) + (r.tokensOut ?? 0), 0);
  const llmCostMonthInr = llmEvents.length
    ? llmEvents.filter(e => inMonth(e.createdAt)).reduce((n, e) => n + e.costInr, 0)
    : llmRuns.filter(r => inMonth(r.createdAt)).reduce((n, r) => n + (r.costInr ?? 0), 0);
  const whatsappMonth = msgs.filter(m => inMonth(m.createdAt)).length;
  const whatsappCostMonthInrEst = Math.round(whatsappMonth * WHATSAPP_SERVICE_INR_EST * 100) / 100;
  return { dayKey, monthKey,
    agentRepliesToday: agentMsgs.filter(m => inDay(m.createdAt)).length,
    agentRepliesMonth: agentMsgs.filter(m => inMonth(m.createdAt)).length,
    followupSendsToday: fuCount(inDay), followupSendsMonth: fuCount(inMonth),
    whatsappToday: msgs.filter(m => inDay(m.createdAt)).length, whatsappMonth,
    llmCallsToday: llmCalls(inDay), llmCallsMonth: llmCalls(inMonth),
    llmTokensMonth, llmCostMonthInr: Math.round(llmCostMonthInr * 100) / 100,
    whatsappCostMonthInrEst,
    totalCostMonthInrEst: Math.round((llmCostMonthInr + whatsappCostMonthInrEst) * 100) / 100 };
}
export type CapKind = "agent_reply" | "followup" | "whatsapp" | "llm";
export interface CapDecision { status: "ok" | "degraded" | "blocked"; reasons: string[];
  /** what the system should do instead — never silence, never surprise spend */
  fallback: string }
export function checkCap(settings: BrokerSettings, u: UsageSummary, kind: CapKind): CapDecision {
  const c = settings.caps; const reasons: string[] = [];
  const hit = (used: number, cap: number, label: string) => {
    if (cap > 0 && used >= cap) reasons.push(`${label} cap reached (${used}/${cap})`);
    if (cap === 0) reasons.push(`${label} paused by broker (cap 0)`);
  };
  if (kind === "agent_reply") { hit(u.agentRepliesToday, c.agentRepliesDaily, "Daily agent replies");
    hit(u.agentRepliesMonth, c.agentRepliesMonthly, "Monthly agent replies"); }
  if (kind === "followup") { hit(u.followupSendsToday, c.followupSendsDaily, "Daily follow-up sends");
    hit(u.followupSendsMonth, c.followupSendsMonthly, "Monthly follow-up sends"); }
  if (kind === "whatsapp") { hit(u.whatsappToday, c.whatsappDaily, "Daily WhatsApp messages");
    hit(u.whatsappMonth, c.whatsappMonthly, "Monthly WhatsApp messages"); }
  if (kind === "llm") { hit(u.llmCallsToday, c.llmCallsDaily, "Daily LLM calls");
    hit(u.llmTokensMonth, c.llmTokensMonthly, "Monthly LLM tokens");
    if (c.llmCostMonthlyInr > 0 && u.llmCostMonthInr >= c.llmCostMonthlyInr)
      reasons.push(`Monthly LLM cost cap reached (₹${u.llmCostMonthInr}/₹${c.llmCostMonthlyInr})`); }
  if (!reasons.length) return { status: "ok", reasons, fallback: "" };
  if (kind === "llm") return { status: "degraded", reasons,
    fallback: "Use rule-based extraction/replies (no LLM spend); broker alerted in audit." };
  if (kind === "agent_reply") return { status: "degraded", reasons,
    fallback: "Send one short template acknowledgement, escalate to broker queue; no full agent reply." };
  return { status: "blocked", reasons,
    fallback: "Queue for next IST day and alert broker; do not send beyond cap." };
}
export function recordUsage(ops: OpsData, e: Omit<UsageEvent, "id" | "createdAt"> & { createdAt?: string }): OpsData {
  const createdAt = e.createdAt ?? new Date().toISOString();
  return { ...ops, usageEvents: [...ops.usageEvents, { ...e, id: uid("use", createdAt), createdAt }] };
}

/* ---------------- escalation detection (expanded Phase 5 triggers) ---------------- */
export function detectEscalation(text: string):
  { trigger: EscalationTrigger; reason: string; priority: Escalation["priority"] } | null {
  const t = text.toLowerCase();
  if (/\b(angry|furious|worst|fraud|cheat|scam|dhokha|gussa|bakwas|complaint karunga|consumer court)\b/.test(t)
    || /!{3,}/.test(text))
    return { trigger: "angry", reason: "Customer sounds angry / alleges fraud", priority: "urgent" };
  if (/\b(legal|lawyer|vakil|court|rera complaint|agreement|stamp duty|registration|notice bhej|police)\b/.test(t))
    return { trigger: "legal", reason: "Legal / agreement / RERA question", priority: "high" };
  if (/\b(token amount|advance payment|refund|payment kar diya|paisa wapas|booking amount|cheque|neft|upi kar)\b/.test(t))
    return { trigger: "payment", reason: "Payment / token / refund involved", priority: "urgent" };
  if (/\b(final price|best price|discount|negotiat\w*|kam karo|rate kam|last rate|offer de do|deal pakki)\b/.test(t))
    return { trigger: "negotiation", reason: "Price negotiation — broker should close personally", priority: "high" };
  if (/\b(loan eligibility|interest rate|emi kitni|loan milega|credit score|cibil|loan advice|bank loan process)\b/.test(t))
    return { trigger: "loan_advice", reason: "Loan/EMI advice requested", priority: "normal" };
  if (/\b(complaint|shikayat|service kharab|no response|reply nahi|koi jawab nahi|disappointed)\b/.test(t))
    return { trigger: "complaint", reason: "Service complaint / no-response grievance", priority: "high" };
  if (/\b(talk to (a )?(human|person|broker|agent)|human se baat|broker se baat|agent se baat|insaan se|call me|call karo|phone karo|real person|owner se baat)\b/.test(t))
    return { trigger: "human_request", reason: "Customer asked for a human", priority: "high" };
  return null;
}
export function openEscalations(ops: OpsData, brokerId: string, now = new Date()): (Escalation & {
  ageMinutes: number; slaBreached: boolean })[] {
  return ops.escalations.filter(e => e.brokerId === brokerId && e.status !== "resolved")
    .map(e => { const ageMinutes = Math.max(0, Math.round((now.getTime() - Date.parse(e.createdAt)) / 60000));
      return { ...e, ageMinutes, slaBreached: ageMinutes > e.slaMinutes }; })
    .sort((a, b) => Number(b.slaBreached) - Number(a.slaBreached)
      || b.ageMinutes - a.ageMinutes);
}
export function addEscalation(ops: OpsData, e: Omit<Escalation, "id" | "status" | "resolvedAt">):
  { ops: OpsData; escalation: Escalation; created: boolean } {
  const existing = ops.escalations.find(x => x.brokerId === e.brokerId && x.leadId === e.leadId
    && x.trigger === e.trigger && x.status !== "resolved");
  if (existing) return { ops, escalation: existing, created: false };
  const escalation: Escalation = { ...e, id: uid("esc", e.createdAt), status: "open", resolvedAt: null };
  return { ops: { ...ops, escalations: [...ops.escalations, escalation] }, escalation, created: true };
}
export function setEscalationStatus(ops: OpsData, brokerId: string, id: string,
  status: Escalation["status"], now = new Date().toISOString()): OpsData {
  const e = ops.escalations.find(x => x.id === id);
  if (!e || e.brokerId !== brokerId)
    throw new TenantIsolationError("Escalation not found in this broker workspace");
  return { ...ops, escalations: ops.escalations.map(x => x.id === id
    ? { ...x, status, resolvedAt: status === "resolved" ? now : x.resolvedAt } : x) };
}

/* ---------------- takeover / hand-back ---------------- */
function assertConversation(inbox: InboxData, brokerId: string, conversationId: string): Conversation {
  const c = inbox.conversations.find(x => x.id === conversationId);
  if (!c || c.brokerId !== brokerId)
    throw new TenantIsolationError("Conversation not found in this broker workspace");
  return c;
}
export function takeoverConversation(args: { inbox: InboxData; ops: OpsData; brokerId: string;
  conversationId: string; reason: string; now?: Date; privateValues?: string[] }):
  { inbox: InboxData; ops: OpsData } {
  const now = (args.now ?? new Date()).toISOString();
  const conv = assertConversation(args.inbox, args.brokerId, args.conversationId);
  const inbox = { ...args.inbox, conversations: args.inbox.conversations.map(c =>
    c.id === conv.id ? { ...c, humanTakeover: true, takeoverReason: args.reason,
      takeoverAt: now, takeoverBy: "broker" } : c) };
  let ops = recordAudit(args.ops, { brokerId: args.brokerId, actor: "broker",
    action: "takeover", entityType: "conversation", entityId: conv.id, leadId: conv.leadId,
    summary: `Broker took over chat: ${args.reason}`, details: { reason: args.reason },
    createdAt: now }, args.privateValues);
  ops = { ...ops, escalations: ops.escalations.map(e =>
    e.brokerId === args.brokerId && e.leadId === conv.leadId && e.status === "open"
      ? { ...e, status: "acknowledged" as const } : e) };
  return { inbox, ops };
}
export function handBackToAgent(args: { inbox: InboxData; ops: OpsData; brokerId: string;
  conversationId: string; now?: Date }): { inbox: InboxData; ops: OpsData } {
  const now = (args.now ?? new Date()).toISOString();
  const conv = assertConversation(args.inbox, args.brokerId, args.conversationId);
  const inbox = { ...args.inbox, conversations: args.inbox.conversations.map(c =>
    c.id === conv.id ? { ...c, humanTakeover: false, takeoverReason: undefined,
      takeoverAt: undefined, takeoverBy: undefined } : c) };
  let ops = recordAudit(args.ops, { brokerId: args.brokerId, actor: "broker",
    action: "handback", entityType: "conversation", entityId: conv.id, leadId: conv.leadId,
    summary: "Broker handed chat back to agent", details: {}, createdAt: now });
  ops = { ...ops, escalations: ops.escalations.map(e =>
    e.brokerId === args.brokerId && e.leadId === conv.leadId && e.status !== "resolved"
      ? { ...e, status: "resolved" as const, resolvedAt: now } : e) };
  return { inbox, ops };
}

/** Broker-facing handover brief. Never includes owner name/phone. */
export function handoverSummary(args: { crm: CrmData; inbox: InboxData; listings: Listing[];
  appointments?: Appointment[]; brokerId: string; leadId: string; now?: Date }): string {
  const lead = getLeadForBroker(args.crm, args.brokerId, args.leadId);
  if (!lead) throw new TenantIsolationError("Lead not found in this broker workspace");
  const client = getClientForBroker(args.crm, args.brokerId, lead.clientId);
  const req = currentRequirement(args.crm, args.brokerId, lead.clientId);
  const score = scoreLead(lead, req, args.now);
  const matches = req ? matchListings(req, args.listings).slice(0, 3) : [];
  const conv = args.inbox.conversations.find(c => c.brokerId === args.brokerId && c.leadId === lead.id);
  const last = args.inbox.messages.filter(m => m.brokerId === args.brokerId && m.leadId === lead.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-3);
  const nextAppt = (args.appointments ?? []).filter(a => a.brokerId === args.brokerId
    && a.leadId === lead.id && a.status === "scheduled")
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const lines = [
    `Client: ${client?.name ?? "Unknown"} · ${client?.phone ?? ""} · stage ${lead.stage.replace(/_/g, " ")}`,
    `Score: ${score.score}/100 (${score.label.toUpperCase()}) — ${score.reasons.slice(0, 3).join("; ")}`,
    req ? `Requirement: ${req.type} ${req.bhk ?? "?"} BHK in ${req.areas.join(", ") || "area TBD"}, budget up to ₹${req.budgetMax.toLocaleString("en-IN")}, ${req.furnishing}, timeline ${req.timeline.replace(/_/g, " ")}, loan ${req.loanStatus.replace(/_/g, " ")}`
        : "Requirement: not captured yet",
    matches.length ? `Matches (your listings): ${matches.map(m => `${m.listing.title} (${m.score}%)`).join("; ")}`
      : "Matches: none in your current listings",
    nextAppt ? `Next appointment: ${nextAppt.title} · ${fmtIst(nextAppt.startsAt)}` : "Next appointment: none booked",
    conv?.humanTakeover ? `Takeover: ON since ${conv.takeoverAt ? fmtIst(conv.takeoverAt) : "—"} (${conv.takeoverReason ?? "broker"})`
      : "Takeover: off (agent active)",
    "Last messages:",
    ...last.map(m => `  ${m.sender}: ${m.body.slice(0, 160)}`),
    `Suggested next action: ${score.label === "hot" && !nextAppt ? "Call now and book a site visit"
      : conv?.humanTakeover ? "Reply personally, then hand back to agent when resolved"
      : "Let agent qualify further; check requirement gaps"}`,
  ];
  return sanitizeAuditText(lines.join("\n"), privateValuesOf(args.listings, args.brokerId));
}
