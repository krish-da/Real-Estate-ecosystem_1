import { describe, expect, it } from "vitest";
import { demoCrm } from "./fixtures/crm-fixture";
import { demoInbox } from "./fixtures/inbox-fixture";
import { demoListings } from "./fixtures/listings-fixture";
import { demoAppointments } from "./fixtures/calendar-fixture";
import { addDaysKey, istToIso, todayIstKey } from "@/modules/calendar/time";
import { processIncomingMessage } from "@/agents/orchestrator";
import { runDueFollowups } from "@/modules/followups/followups";
import type { Followup } from "@/modules/followups/types";
import { demoOps } from "./fixtures/ops-fixture";
import { auditToCsv, checkCap, detectEscalation, filterAudit, handBackToAgent,
  applyPlanPreset, handoverSummary, openEscalations, privateValuesOf, recordAudit, settingsForBroker,
  takeoverConversation, updateSettings, usageSummary } from "@/modules/ops/ops";
import { emptyOps } from "@/modules/ops/types";

const at = (day: number, time: string) => new Date(istToIso(addDaysKey(todayIstKey(), day), time));
const base = (now: Date, ops = demoOps(now)) => ({ crm: demoCrm, inbox: demoInbox,
  listings: demoListings, appointments: demoAppointments(), brokerId: "broker-a",
  brokerBusinessName: "Sharma Properties", leadId: "lead-a1", now, ops,
  followups: { followups: [] } });

describe("Phase 8 takeover, caps, audit", () => {
  it("takeover pauses agent + follow-ups; hand-back resumes and resolves escalation", () => {
    const now = at(0, "11:00");
    const t = takeoverConversation({ inbox: demoInbox, ops: demoOps(now), brokerId: "broker-a",
      conversationId: "conv-a1", reason: "Negotiation", now });
    expect(t.inbox.conversations.find(c => c.id === "conv-a1")?.humanTakeover).toBe(true);
    expect(t.ops.auditEvents.some(a => a.action === "takeover")).toBe(true);
    const r = processIncomingMessage({ ...base(now, t.ops), inbox: t.inbox,
      text: "Hinjewadi 3 BHK budget 98 lakh" });
    expect(r.status).toBe("paused_takeover"); expect(r.reply).toBeNull();
    const job: Followup = { id: "fu-t", brokerId: "broker-a", leadId: "lead-a1", clientId: "cli-a1",
      conversationId: "conv-a1", appointmentId: null, listingId: null, kind: "nudge_day1",
      status: "scheduled", dueAt: at(0, "10:00").toISOString(), sentAt: null, language: "en",
      body: "Nudge", dedupeKey: "t:fu-t", reason: "", createdAt: at(0, "09:00").toISOString(),
      updatedAt: at(0, "09:00").toISOString() };
    const fu = runDueFollowups({ followups: [job] }, { crm: demoCrm, inbox: t.inbox,
      appointments: demoAppointments(), listings: demoListings, brokerId: "broker-a",
      brokerBusinessName: "Sharma Properties", now, simulated: true, ops: t.ops });
    expect(fu.results[0].action).toBe("suppressed");
    // Visit reminders still send during takeover when configured (default on).
    const reminder = { ...job, id: "fu-r", kind: "visit_reminder_1h" as const, dedupeKey: "t:fu-r" };
    const fu2 = runDueFollowups({ followups: [reminder] }, { crm: demoCrm, inbox: t.inbox,
      appointments: demoAppointments(), listings: demoListings, brokerId: "broker-a",
      brokerBusinessName: "Sharma Properties", now, simulated: true, ops: t.ops });
    expect(fu2.results[0].action).toBe("sent");
    const back = handBackToAgent({ inbox: t.inbox, ops: t.ops, brokerId: "broker-a",
      conversationId: "conv-a1", now });
    const r2 = processIncomingMessage({ ...base(now, back.ops), inbox: back.inbox,
      text: "Hinjewadi 3 BHK budget 98 lakh, jaldi chahiye" });
    expect(r2.reply).toBeTruthy();
    expect(back.ops.auditEvents.some(a => a.action === "handback")).toBe(true);
  });

  it("escalation triggers: angry/legal/negotiation/loan/payment/human + queue SLA", () => {
    expect(detectEscalation("I am angry, ye fraud hai")?.trigger).toBe("angry");
    expect(detectEscalation("stamp duty aur agreement ka legal process?")?.trigger).toBe("legal");
    expect(detectEscalation("final price batao, discount chahiye")?.trigger).toBe("negotiation");
    expect(detectEscalation("loan eligibility aur EMI kitni hogi?")?.trigger).toBe("loan_advice");
    expect(detectEscalation("token amount refund kab milega?")?.trigger).toBe("payment");
    expect(detectEscalation("talk to a human broker please")?.trigger).toBe("human_request");
    expect(detectEscalation("3 BHK Hinjewadi 98 lakh") ).toBeNull();
    const now = at(0, "11:00");
    const r = processIncomingMessage({ ...base(now),
      text: "Final price batao, discount chahiye, deal pakki karni hai" });
    expect(r.status).toBe("handoff");
    expect(r.inbox.conversations.find(c => c.leadId === "lead-a1")?.humanTakeover).toBe(true);
    const q = openEscalations(r.ops!, "broker-a", new Date(now.getTime() + 45 * 60000));
    expect(q.some(e => e.trigger === "negotiation" && e.slaBreached)).toBe(true);
    expect(openEscalations(r.ops!, "broker-b", now).every(e => e.brokerId === "broker-b")).toBe(true);
  });

  it("agent-reply cap degrades to template ack + escalation, never silence or full reply", () => {
    const now = at(0, "11:00");
    let ops = updateSettings(demoOps(now), "broker-a",
      { caps: { ...settingsForBroker(demoOps(now), "broker-a").caps, agentRepliesDaily: 1 } }, now.toISOString());
    // Seed one agent reply today (IST) so cap is already reached.
    const inbox = { ...demoInbox, messages: [...demoInbox.messages,
      { id: "msg-cap", brokerId: "broker-a", conversationId: "conv-a1", leadId: "lead-a1",
        direction: "outbound" as const, sender: "agent" as const, origin: "responder" as const,
        body: "Earlier reply", status: "simulated" as const, externalId: "",
        createdAt: at(0, "10:00").toISOString() }] };
    const r = processIncomingMessage({ ...base(now, ops), inbox,
      text: "Wakad mein 2 BHK rent 30k tak" , leadId: "lead-a2" });
    expect(r.status).toBe("capped");
    expect(r.reply).toContain("personally");
    expect(r.ops!.escalations.some(e => e.trigger === "cap_hit")).toBe(true);
    expect(r.ops!.auditEvents.some(a => a.action === "cap_hit")).toBe(true);
    // Next IST day the daily cap resets.
    const usageTomorrow = usageSummary({ ops: r.ops!, inbox: r.inbox, brokerId: "broker-a",
      now: at(1, "11:00") });
    expect(usageTomorrow.agentRepliesToday).toBe(0);
    expect(checkCap(settingsForBroker(r.ops!, "broker-a"), usageTomorrow, "agent_reply").status).toBe("ok");
  });

  it("LLM cap degrades to rules; follow-up cap queues to tomorrow with audit", () => {
    const now = at(0, "11:00");
    const settings = settingsForBroker(demoOps(now), "broker-a");
    const usage = usageSummary({ ops: demoOps(now), inbox: demoInbox, brokerId: "broker-a", now });
    const capped = { ...settings, caps: { ...settings.caps, llmCallsDaily: 0 } };
    const d = checkCap(capped, usage, "llm");
    expect(d.status).toBe("degraded"); expect(d.fallback).toContain("rule-based");
    let ops = updateSettings(demoOps(now), "broker-a",
      { caps: { ...settings.caps, followupSendsDaily: 0 } }, now.toISOString());
    const job: Followup = { id: "fu-c", brokerId: "broker-a", leadId: "lead-a2", clientId: "cli-a2",
      conversationId: "conv-a2", appointmentId: null, listingId: null, kind: "nudge_day1",
      status: "scheduled", dueAt: at(0, "10:00").toISOString(), sentAt: null, language: "hinglish",
      body: "Nudge", dedupeKey: "t:fu-c", reason: "", createdAt: at(0, "14:00").toISOString(),
      updatedAt: at(0, "14:00").toISOString() };
    const fu = runDueFollowups({ followups: [job] }, { crm: demoCrm, inbox: demoInbox,
      appointments: demoAppointments(), listings: demoListings, brokerId: "broker-a",
      brokerBusinessName: "Sharma Properties", now: at(0, "15:00"), simulated: true, ops });
    expect(fu.results[0].action).toBe("capped");
    expect(fu.followups.followups[0].status).toBe("scheduled"); // queued, not lost
    expect(fu.ops!.auditEvents.some(a => a.action === "cap_hit")).toBe(true);
  });

  it("usage aggregation is per-broker isolated with estimated spend", () => {
    const now = at(0, "12:00"); const ops = demoOps(now);
    const a = usageSummary({ ops, inbox: demoInbox, brokerId: "broker-a", now });
    const b = usageSummary({ ops, inbox: demoInbox, brokerId: "broker-b", now });
    expect(a.llmCallsMonth).toBe(3); expect(b.llmCallsMonth).toBe(1);
    expect(a.llmTokensMonth).toBe(4200); expect(b.llmTokensMonth).toBe(1400);
    expect(a.totalCostMonthInrEst).toBeGreaterThan(0);
    // Settings isolation: broker B cannot be changed via broker A update.
    const next = applyPlanPreset(ops, "broker-a", "growth", now.toISOString());
    expect(settingsForBroker(next, "broker-b").plan).toBe("growth"); // seeded growth, untouched caps
    expect(settingsForBroker(next, "broker-a").caps.agentRepliesDaily).toBe(500);
  });

  it("audit filtering/export strips owner-private fields and secrets; handover has no owner leak", () => {
    const now = at(0, "12:00"); const priv = privateValuesOf(demoListings, "broker-a");
    expect(priv).toContain("Demo Owner A1");
    let ops = recordAudit(emptyOps, { brokerId: "broker-a", actor: "broker", action: "manual_send",
      entityType: "conversation", entityId: "conv-a1", leadId: "lead-a1",
      summary: "Called Demo Owner A1 on 9000000001 with key sk-abcdefgh12345678",
      details: { ownerPhone: "9000000001", note: "token=supersecretvalue123" },
      createdAt: now.toISOString() }, priv);
    const csv = auditToCsv(filterAudit(ops, "broker-a", { action: "manual_send" }), priv);
    expect(csv).not.toContain("Demo Owner A1"); expect(csv).not.toContain("9000000001");
    expect(csv).not.toContain("sk-abcdefgh"); expect(csv).not.toContain("supersecretvalue");
    expect(filterAudit(ops, "broker-b")).toHaveLength(0);
    const brief = handoverSummary({ crm: demoCrm, inbox: demoInbox, listings: demoListings,
      appointments: demoAppointments(), brokerId: "broker-a", leadId: "lead-a1", now });
    expect(brief).toContain("Rahul"); expect(brief).toContain("Suggested next action");
    expect(brief).not.toContain("Demo Owner"); expect(brief).not.toContain("9000000001");
    expect(() => handoverSummary({ crm: demoCrm, inbox: demoInbox, listings: demoListings,
      brokerId: "broker-b", leadId: "lead-a1", now })).toThrow();
  });
});
