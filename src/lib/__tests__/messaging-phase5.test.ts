import { describe, expect, it } from "vitest";
import { extractRequirement, isOptOut } from "@/agents/qualifier-agent";
import { processIncomingMessage } from "@/agents/orchestrator";
import { demoCrm } from "./fixtures/crm-fixture";
import { demoInbox } from "./fixtures/inbox-fixture";
import { conversationsForBroker, setHumanTakeover } from "@/modules/messaging/messaging";
import { demoListings } from "./fixtures/listings-fixture";
import { parseWebhookPayload, normalizePhone } from "@/lib/whatsapp/parser";
import { currentRequirement } from "@/modules/crm/crm";
const base = { crm: structuredClone(demoCrm), inbox: structuredClone(demoInbox),
  listings: demoListings, brokerId: "broker-a", brokerBusinessName: "Sharma Properties (Demo)" };
describe("qualifier extraction", () => {
  it("parses lakh, BHK, area, loan, timeline (English)", () => {
    const x = extractRequirement("Hi, I want to buy a 3 BHK in Hinjewadi, budget up to 98 lakh, loan pre-approved, need immediately");
    expect(x.type).toBe("buy"); expect(x.bhk).toBe(3); expect(x.budgetMax).toBe(9800000);
    expect(x.areas).toContain("Hinjewadi"); expect(x.loanStatus).toBe("pre_approved");
    expect(x.timeline).toBe("immediate");
  });
  it("parses crore range and Hinglish", () => {
    const x = extractRequirement("Mera naam Rohit hai, Baner mein 4 BHK chahiye, budget 1.5 crore se 1.8 crore tak, cash buyer");
    expect(x.name).toBe("Rohit"); expect(x.bhk).toBe(4);
    expect(x.budgetMin).toBe(15000000); expect(x.budgetMax).toBe(18000000);
    expect(x.loanStatus).toBe("cash_buyer"); expect(x.areas).toContain("Baner");
  });
  it("parses rent in k and Hinglish furnishing", () => {
    const x = extractRequirement("Namaste, Wakad mein 2 BHK rent par chahiye, fully furnished, 30k tak");
    expect(x.type).toBe("rent"); expect(x.budgetMax).toBe(30000);
    expect(x.furnishing).toBe("fully"); expect(x.bhk).toBe(2);
  });
  it("parses Hindi script area/budget words", () => {
    const x = extractRequirement("मुझे तीन BHK चाहिए, बजट 90 लाख तक, Hinjewadi में");
    expect(x.bhk).toBe(3); expect(x.budgetMax).toBe(9000000);
  });
});
describe("agent pipeline", () => {
  it("qualifier updates requirement, score and stage; responder uses own listings only, no owner leak", () => {
    const r = processIncomingMessage({ ...base, leadId: "lead-a3",
      text: "Hi, I want to buy a 3 BHK in Hinjewadi, budget 95 lakh, loan pre-approved, jaldi chahiye" });
    expect(r.status).toBe("replied");
    const req = currentRequirement(r.crm, "broker-a", "cli-a3");
    expect(req?.budgetMax).toBe(9500000); expect(req?.areas).toContain("Hinjewadi");
    expect(r.crm.leads.find(l => l.id === "lead-a3")?.stage).toBe("qualified");
    expect(r.reply).toContain("Hinjewadi Phase 2");
    expect(r.reply).not.toContain("Demo Owner");
    expect(r.reply).not.toContain("9000000001");
    expect(r.reply).not.toContain("Baner"); // Broker B listing never suggested
  });
  it("opt-out stops agent and sends no reply", () => {
    expect(isOptOut("STOP")).toBe(true);
    const r = processIncomingMessage({ ...base, leadId: "lead-a1", text: "STOP" });
    expect(r.status).toBe("opted_out"); expect(r.reply).toBeNull();
    expect(r.inbox.conversations.find(c => c.id === "conv-a1")?.optedOut).toBe(true);
    const r2 = processIncomingMessage({ ...base, inbox: r.inbox, crm: r.crm,
      leadId: "lead-a1", text: "hello?" });
    expect(r2.status).toBe("opted_out"); expect(r2.reply).toBeNull();
  });
  it("human takeover pauses the agent", () => {
    const inbox = setHumanTakeover(structuredClone(demoInbox), "broker-a", "conv-a1", true);
    const r = processIncomingMessage({ ...base, inbox, leadId: "lead-a1",
      text: "Any update on the Hinjewadi flat?" });
    expect(r.status).toBe("paused_takeover"); expect(r.reply).toBeNull();
    // customer message still saved for the broker
    expect(r.inbox.messages.some(m => m.body.includes("Any update"))).toBe(true);
  });
  it("human request hands off and switches takeover on", () => {
    const r = processIncomingMessage({ ...base, leadId: "lead-a2",
      text: "Please call me, I want to talk to a human broker" });
    expect(r.status).toBe("handoff");
    expect(r.inbox.conversations.find(c => c.id === "conv-a2")?.humanTakeover).toBe(true);
  });
  it("tenant isolation: broker A cannot process broker B lead or see B conversations", () => {
    expect(conversationsForBroker(demoInbox, "broker-a").every(c => c.brokerId === "broker-a")).toBe(true);
    expect(() => processIncomingMessage({ ...base, leadId: "lead-b1", text: "hi" })).toThrow();
    expect(() => setHumanTakeover(structuredClone(demoInbox), "broker-a", "conv-b1", true)).toThrow();
  });
});
describe("whatsapp webhook parsing", () => {
  it("parses Meta payload and maps phone_number_id + sender", () => {
    const msgs = parseWebhookPayload({ entry: [{ changes: [{ value: {
      metadata: { phone_number_id: "1234567890" },
      contacts: [{ wa_id: "919811111111", profile: { name: "Rahul" } }],
      messages: [{ from: "919811111111", id: "wamid.1", type: "text",
        text: { body: "3 BHK Hinjewadi 95 lakh" }, timestamp: "1798000000" }],
    } }] }] });
    expect(msgs).toHaveLength(1);
    expect(msgs[0].phoneNumberId).toBe("1234567890");
    expect(msgs[0].contactName).toBe("Rahul");
    expect(normalizePhone(msgs[0].fromPhone)).toBe("9811111111");
    // extraction on the parsed text (webhook -> lead creation path)
    expect(extractRequirement(msgs[0].text).budgetMax).toBe(9500000);
  });
});
