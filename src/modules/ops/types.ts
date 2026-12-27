/** Phase 8 ops: human takeover, usage caps, audit. Tenant isolation:
 * brokerId on every row, enforced here and by RLS in Postgres. */
export type PlanPreset = "pilot" | "growth";
export interface UsageCaps {
  agentRepliesDaily: number; agentRepliesMonthly: number;
  followupSendsDaily: number; followupSendsMonthly: number;
  llmCallsDaily: number; llmTokensMonthly: number; llmCostMonthlyInr: number;
  whatsappDaily: number; whatsappMonthly: number;
}
export interface BrokerSettings {
  brokerId: string; plan: PlanPreset; caps: UsageCaps;
  profile: { businessName: string; ownerName: string; city: string; phone: string };
  workingHours: { start: string; end: string; quietStart: string; quietEnd: string };
  takeover: { autoEscalate: boolean; visitRemindersDuringTakeover: boolean; slaMinutes: number };
  updatedAt: string;
}
export type UsageKind = "agent_reply" | "followup_send" | "whatsapp_message" | "llm_call" | "manual_send";
export interface UsageEvent {
  id: string; brokerId: string; kind: UsageKind; quantity: number;
  tokens: number; costInr: number; leadId: string | null; conversationId: string | null;
  note: string; createdAt: string;
}
export interface AuditEvent {
  id: string; brokerId: string; actor: "agent" | "broker" | "system";
  action: string; entityType: string; entityId: string; leadId: string | null;
  summary: string; details: Record<string, string | number | boolean | null>;
  createdAt: string;
}
export type EscalationTrigger = "human_request" | "angry" | "legal" | "negotiation" |
  "loan_advice" | "complaint" | "payment" | "sensitive" | "cap_hit" | "manual";
export interface Escalation {
  id: string; brokerId: string; leadId: string; conversationId: string | null;
  trigger: EscalationTrigger; reason: string; priority: "normal" | "high" | "urgent";
  status: "open" | "acknowledged" | "resolved";
  createdAt: string; resolvedAt: string | null; slaMinutes: number;
}
export interface OpsData {
  settings: BrokerSettings[]; usageEvents: UsageEvent[];
  auditEvents: AuditEvent[]; escalations: Escalation[];
}
export const emptyOps: OpsData = { settings: [], usageEvents: [], auditEvents: [], escalations: [] };
export const PLAN_PRESETS: Record<PlanPreset, { label: string; caps: UsageCaps }> = {
  pilot: { label: "Pilot (placeholder)", caps: {
    agentRepliesDaily: 100, agentRepliesMonthly: 2000,
    followupSendsDaily: 50, followupSendsMonthly: 1000,
    llmCallsDaily: 100, llmTokensMonthly: 2_000_000, llmCostMonthlyInr: 1000,
    whatsappDaily: 200, whatsappMonthly: 4000 } },
  growth: { label: "Growth (placeholder)", caps: {
    agentRepliesDaily: 500, agentRepliesMonthly: 10000,
    followupSendsDaily: 300, followupSendsMonthly: 6000,
    llmCallsDaily: 500, llmTokensMonthly: 10_000_000, llmCostMonthlyInr: 5000,
    whatsappDaily: 1000, whatsappMonthly: 20000 } },
};
