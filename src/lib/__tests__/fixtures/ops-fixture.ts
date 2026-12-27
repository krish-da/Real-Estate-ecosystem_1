import { defaultSettings } from "@/modules/ops/ops";
import type { OpsData } from "@/modules/ops/types";

export function demoOps(now = new Date()): OpsData {
  const iso = (minsAgo: number) => new Date(now.getTime() - minsAgo * 60000).toISOString();
  return {
    settings: [
      defaultSettings("broker-a", { businessName: "Sharma Properties",
        ownerName: "Amit Sharma", city: "Pune", phone: "9800000001" }, "pilot", iso(60 * 24)),
      defaultSettings("broker-b", { businessName: "Patil Realty",
        ownerName: "Sneha Patil", city: "Pune", phone: "9800000002" }, "growth", iso(60 * 24)),
    ],
    usageEvents: [
      { id: "use-a-llm1", brokerId: "broker-a", kind: "llm_call", quantity: 3, tokens: 4200,
        costInr: 1.85, leadId: "lead-a1", conversationId: "conv-a1",
        note: "Test LLM usage", createdAt: iso(180) },
      { id: "use-b-llm1", brokerId: "broker-b", kind: "llm_call", quantity: 1, tokens: 1400,
        costInr: 0.62, leadId: "lead-b1", conversationId: "conv-b1",
        note: "Test LLM usage", createdAt: iso(240) },
    ],
    auditEvents: [
      { id: "audit-a1", brokerId: "broker-a", actor: "agent", action: "agent_reply",
        entityType: "conversation", entityId: "conv-a1", leadId: "lead-a1",
        summary: "Agent qualified Rahul and sent matching property cards",
        details: { agent: "orchestrator" }, createdAt: iso(180) },
      { id: "audit-a2", brokerId: "broker-a", actor: "system", action: "escalation",
        entityType: "lead", entityId: "lead-a2", leadId: "lead-a2",
        summary: "Escalation opened: negotiation",
        details: { trigger: "negotiation" }, createdAt: iso(45) },
      { id: "audit-b1", brokerId: "broker-b", actor: "system", action: "escalation",
        entityType: "lead", entityId: "lead-b1", leadId: "lead-b1",
        summary: "Escalation opened: loan advice",
        details: { trigger: "loan_advice" }, createdAt: iso(20) },
    ],
    escalations: [
      { id: "esc-a1", brokerId: "broker-a", leadId: "lead-a2", conversationId: "conv-a2",
        trigger: "negotiation", reason: "Asked for final rent / discount — broker should close personally",
        priority: "high", status: "open", createdAt: iso(45), resolvedAt: null, slaMinutes: 30 },
      { id: "esc-b1", brokerId: "broker-b", leadId: "lead-b1", conversationId: "conv-b1",
        trigger: "loan_advice", reason: "Asked loan eligibility / EMI advice",
        priority: "normal", status: "open", createdAt: iso(20), resolvedAt: null, slaMinutes: 30 },
    ],
  };
}
