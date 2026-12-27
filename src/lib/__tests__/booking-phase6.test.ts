import { describe, expect, it } from "vitest";
import { processIncomingMessage, sendMatchesToLead } from "@/agents/orchestrator";
import { parseChoice, parseSlotRequest } from "@/modules/conversation/slot-parser";
import { formatMatches, formatPriceIndian } from "@/modules/conversation/cards";
import { demoCrm } from "./fixtures/crm-fixture";
import { demoInbox } from "./fixtures/inbox-fixture";
import { demoListings } from "./fixtures/listings-fixture";
import type { Appointment } from "@/modules/calendar/types";
import { istToIso } from "@/modules/calendar/time";
// Tuesday 22 Dec 2026, 10:00 IST
const NOW = new Date("2026-12-22T04:30:00.000Z");
const base = () => ({ crm: structuredClone(demoCrm), inbox: structuredClone(demoInbox),
  listings: structuredClone(demoListings), appointments: [] as Appointment[],
  brokerId: "broker-a", brokerBusinessName: "Sharma Properties (Demo)", now: NOW });
const ENQUIRY = "Hi, I want to buy a 3 BHK in Hinjewadi, budget 98 lakh tak, loan pre-approved, jaldi chahiye";
function enquiry() {
  return processIncomingMessage({ ...base(), leadId: "lead-a3", text: ENQUIRY });
}
describe("slot + choice parsing (English/Hinglish)", () => {
  it("parses numbered choices, not times", () => {
    expect(parseChoice("1", 3)).toBe(1);
    expect(parseChoice("option 2", 3)).toBe(2);
    expect(parseChoice("dusra wala", 3)).toBe(2);
    expect(parseChoice("11 baje", 4)).toBeNull();
    expect(parseChoice("5", 3)).toBeNull();
  });
  it("parses Sunday 11 baje / kal 4pm / parso shaam 5 in IST", () => {
    expect(parseSlotRequest("Sunday 11 baje", NOW)?.startsAt).toBe(istToIso("2026-12-27", "11:00"));
    expect(parseSlotRequest("kal 4pm visit book karo", NOW)?.startsAt).toBe(istToIso("2026-12-23", "16:00"));
    expect(parseSlotRequest("parso shaam 5 baje", NOW)?.startsAt).toBe(istToIso("2026-12-24", "17:00"));
    expect(parseSlotRequest("tomorrow at 12", NOW)?.startsAt).toBe(istToIso("2026-12-23", "12:00"));
    expect(parseSlotRequest("25 Dec 11am", NOW)?.startsAt).toBe(istToIso("2026-12-25", "11:00"));
    expect(parseSlotRequest("11 baje", NOW)).toBeNull(); // no day -> re-ask with options
  });
  it("formats Indian prices and cards without owner fields", () => {
    expect(formatPriceIndian(9500000, "buy")).toBe("₹95 lakh");
    expect(formatPriceIndian(18500000, "buy")).toBe("₹1.85 crore");
    expect(formatPriceIndian(28000, "rent")).toBe("₹28,000/month");
    const cards = formatMatches([{ listing: demoListings[0], score: 100, reasons: ["Within budget"] }], "en");
    expect(cards).toContain("₹95 lakh");
    expect(cards).not.toContain("Demo Owner");
    expect(cards).not.toContain("9000000001");
  });
});
describe("conversational booking flow", () => {
  it("enquiry -> cards -> pick 1 -> slot options -> pick slot -> booked", () => {
    const r1 = enquiry();
    expect(r1.bookingAction).toBe("offered_listings");
    expect(r1.reply).toContain("₹95 lakh");
    expect(r1.reply).not.toContain("Demo Owner");
    expect(r1.inbox.conversations.find(c => c.leadId === "lead-a3")?.bookingState?.stage)
      .toBe("awaiting_listing_choice");
    const r2 = processIncomingMessage({ ...base(), crm: r1.crm, inbox: r1.inbox,
      appointments: r1.appointments, leadId: "lead-a3", text: "1" });
    expect(r2.bookingAction).toBe("offered_slots");
    expect(r2.reply).toMatch(/1\. .*IST/);
    const r3 = processIncomingMessage({ ...base(), crm: r2.crm, inbox: r2.inbox,
      appointments: r2.appointments, leadId: "lead-a3", text: "2" });
    expect(r3.bookingAction).toBe("booked");
    expect(r3.reply).toContain("Site visit booked");
    expect(r3.reply).not.toContain("Demo Owner");
    expect(r3.appointments).toHaveLength(1);
    expect(r3.appointments[0]).toMatchObject({ kind: "site_visit", status: "scheduled",
      leadId: "lead-a3", listingId: "lst-a1", reminderMinutes: 60 });
    expect(r3.crm.leads.find(l => l.id === "lead-a3")?.stage).toBe("visit_booked");
    expect(r3.crm.activities.some(a => a.body.includes("Site visit booked in chat"))).toBe(true);
    expect(r3.inbox.conversations.find(c => c.leadId === "lead-a3")?.bookingState?.stage).toBe("booked");
  });
  it("explicit Hinglish time books directly: Sunday 11 baje", () => {
    const r1 = enquiry();
    const r2 = processIncomingMessage({ ...base(), crm: r1.crm, inbox: r1.inbox,
      appointments: r1.appointments, leadId: "lead-a3", text: "1" });
    const r3 = processIncomingMessage({ ...base(), crm: r2.crm, inbox: r2.inbox,
      appointments: r2.appointments, leadId: "lead-a3", text: "Sunday 11 baje" });
    expect(r3.bookingAction).toBe("booked");
    expect(r3.appointments[0].startsAt).toBe(istToIso("2026-12-27", "11:00"));
  });
  it("conflict offers alternatives instead of double-booking", () => {
    const clash: Appointment = { id: "appt-x", brokerId: "broker-a", kind: "meeting",
      status: "scheduled", title: "Owner meeting", leadId: null, clientId: null, listingId: null,
      startsAt: istToIso("2026-12-27", "11:00"), endsAt: istToIso("2026-12-27", "12:00"),
      location: "Office", notes: "", reminderMinutes: null,
      createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() };
    const r1 = processIncomingMessage({ ...base(), appointments: [clash], leadId: "lead-a3", text: ENQUIRY });
    const r2 = processIncomingMessage({ ...base(), crm: r1.crm, inbox: r1.inbox,
      appointments: r1.appointments, leadId: "lead-a3", text: "Sunday 11 baje visit book karo" });
    expect(r2.bookingAction).toBe("offered_slots");
    expect(r2.reply).toContain("not available");
    expect(r2.appointments.filter(a => a.kind === "site_visit")).toHaveLength(0);
  });
  it("reschedule then cancel in chat", () => {
    const r1 = enquiry();
    const r2 = processIncomingMessage({ ...base(), crm: r1.crm, inbox: r1.inbox,
      appointments: r1.appointments, leadId: "lead-a3", text: "kal 4pm visit book karo" });
    expect(r2.bookingAction).toBe("booked");
    expect(r2.appointments[0].startsAt).toBe(istToIso("2026-12-23", "16:00"));
    const r3 = processIncomingMessage({ ...base(), crm: r2.crm, inbox: r2.inbox,
      appointments: r2.appointments, leadId: "lead-a3", text: "reschedule" });
    expect(r3.bookingAction).toBe("offered_slots");
    const r4 = processIncomingMessage({ ...base(), crm: r3.crm, inbox: r3.inbox,
      appointments: r3.appointments, leadId: "lead-a3", text: "Sunday 11 baje" });
    expect(r4.bookingAction).toBe("rescheduled");
    expect(r4.appointments).toHaveLength(1);
    expect(r4.appointments[0].startsAt).toBe(istToIso("2026-12-27", "11:00"));
    const r5 = processIncomingMessage({ ...base(), crm: r4.crm, inbox: r4.inbox,
      appointments: r4.appointments, leadId: "lead-a3", text: "cancel visit" });
    expect(r5.bookingAction).toBe("cancelled");
    expect(r5.appointments[0].status).toBe("cancelled");
    expect(r5.crm.leads.find(l => l.id === "lead-a3")?.stage).toBe("qualified");
  });
  it("ambiguous reply re-asks; expired slot offer re-offers fresh times", () => {
    const r1 = enquiry();
    const r2 = processIncomingMessage({ ...base(), crm: r1.crm, inbox: r1.inbox,
      appointments: r1.appointments, leadId: "lead-a3", text: "1" });
    const r3 = processIncomingMessage({ ...base(), crm: r2.crm, inbox: r2.inbox,
      appointments: r2.appointments, leadId: "lead-a3", text: "yes" });
    expect(r3.bookingAction).toBe("reasked");
    expect(r3.appointments).toHaveLength(0);
    const later = new Date(NOW.getTime() + 25 * 3600_000); // offer TTL 24h passed
    const r4 = processIncomingMessage({ ...base(), crm: r2.crm, inbox: r2.inbox,
      appointments: r2.appointments, leadId: "lead-a3", text: "1", now: later });
    expect(r4.bookingAction).toBe("offered_slots");
    expect(r4.reply).toContain("expired");
    expect(r4.appointments).toHaveLength(0);
  });
  it("broker sends matches manually; customer pick continues to slots", () => {
    const sent = sendMatchesToLead({ ...base(), brokerBusinessName: "Sharma Properties (Demo)",
      leadId: "lead-a1" });
    expect(sent.bookingAction).toBe("offered_listings");
    expect(sent.reply).toContain("Hinjewadi");
    expect(sent.reply).not.toContain("Demo Owner");
    const r = processIncomingMessage({ ...base(), crm: sent.crm, inbox: sent.inbox,
      appointments: sent.appointments, leadId: "lead-a1", text: "option 1" });
    expect(r.bookingAction).toBe("offered_slots");
  });
  it("tenant isolation: broker A cannot book/send for broker B lead; B listing never offered", () => {
    expect(() => processIncomingMessage({ ...base(), leadId: "lead-b1", text: "1" })).toThrow();
    expect(() => sendMatchesToLead({ ...base(), leadId: "lead-b1" })).toThrow();
    const r = enquiry();
    expect(r.reply).not.toContain("Baner");
    expect(r.inbox.conversations.find(c => c.leadId === "lead-a3")?.bookingState?.offeredListingIds)
      .toEqual(["lst-a1"]);
  });
});
