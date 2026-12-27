import { describe, expect, it } from "vitest";
import { demoAppointments } from "./fixtures/calendar-fixture";
import { appointmentsForBroker, calendarInsights, createAppointment, findConflicts,
  getAppointmentForBroker, setAppointmentStatus, updateAppointment } from "@/modules/calendar/calendar";
import { istInputToIso, istToIso, isoToIstInput } from "@/modules/calendar/time";
import { proposeSlots } from "@/agents/booking-agent";
import { demoCrm } from "./fixtures/crm-fixture";
import { addActivity, moveLeadStage } from "@/modules/crm/crm";
import type { AppointmentInput } from "@/modules/calendar/types";

const input = (patch: Partial<AppointmentInput> = {}): AppointmentInput => ({
  kind: "site_visit", status: "scheduled", title: "Visit", leadId: "lead-a1", clientId: "cli-a1",
  listingId: "lst-a1", startsAt: istToIso("2026-12-27", "11:00"),
  endsAt: istToIso("2026-12-27", "12:00"), location: "Hinjewadi", notes: "", reminderMinutes: 60, ...patch });

describe("Phase 4 calendar", () => {
  it("IST conversion round-trips (11:00 IST = 05:30 UTC)", () => {
    expect(istToIso("2026-12-27", "11:00")).toBe("2026-12-27T05:30:00.000Z");
    expect(isoToIstInput("2026-12-27T05:30:00.000Z")).toBe("2026-12-27T11:00");
    expect(istInputToIso("2026-12-27T11:00")).toBe("2026-12-27T05:30:00.000Z");
  });
  it("tenant isolation: A cannot see/edit/cancel B's appointments", () => {
    const all = demoAppointments(new Date("2026-12-22T04:00:00Z"));
    expect(appointmentsForBroker(all, "broker-a").every(a => a.brokerId === "broker-a")).toBe(true);
    expect(getAppointmentForBroker(all, "broker-a", "appt-b1")).toBeUndefined();
    expect(() => updateAppointment(all, "broker-a", "appt-b1", input(), "2026-12-22T00:00:00Z")).toThrow();
    expect(() => setAppointmentStatus(all, "broker-a", "appt-b1", "cancelled", "2026-12-22T00:00:00Z")).toThrow();
  });
  it("overlap detection: same broker only, scheduled only, touching edges OK", () => {
    let all = createAppointment([], "broker-a", input(), "x1", "2026-12-22T00:00:00Z");
    all = createAppointment(all, "broker-b", input({ leadId: "lead-b1" }), "x2", "2026-12-22T00:00:00Z");
    // overlapping 11:30–12:30 IST conflicts for A (not B's identical slot counted twice)
    expect(findConflicts(all, "broker-a", istToIso("2026-12-27", "11:30"), istToIso("2026-12-27", "12:30"))).toHaveLength(1);
    // back-to-back 12:00–13:00 is fine
    expect(findConflicts(all, "broker-a", istToIso("2026-12-27", "12:00"), istToIso("2026-12-27", "13:00"))).toHaveLength(0);
    // cancelled appointments free the slot
    all = setAppointmentStatus(all, "broker-a", "x1", "cancelled", "2026-12-22T01:00:00Z");
    expect(findConflicts(all, "broker-a", istToIso("2026-12-27", "11:30"), istToIso("2026-12-27", "12:30"))).toHaveLength(0);
    // invalid range rejected
    expect(() => createAppointment(all, "broker-a", input({ endsAt: istToIso("2026-12-27", "10:00") }), "x3", "2026-12-22T00:00:00Z")).toThrow();
  });
  it("insights: visits this week, no-show rate, hot leads without visit, busiest day", () => {
    const now = new Date("2026-12-23T04:00:00Z"); // Wed 23 Dec 2026 IST
    const all = demoAppointments(now);
    const ins = calendarInsights(all, "broker-a", ["lead-a1", "lead-a9"], now);
    expect(ins.completed).toBe(1); expect(ins.noShows).toBe(1);
    expect(ins.noShowRate).toBe(50); expect(ins.completionRate).toBe(50);
    expect(ins.visitsThisWeek).toBeGreaterThanOrEqual(2);
    expect(ins.hotLeadsWithoutVisit).toBe(1); // lead-a1 has visits, lead-a9 does not
    expect(ins.busiestDay).not.toBeNull();
  });
  it("booking a site visit creates lead activity + moves stage (store integration logic)", () => {
    const now = "2026-12-22T10:00:00.000Z";
    let crm = addActivity(demoCrm, "broker-a", { id: "act-test", brokerId: "broker-a", leadId: "lead-a1",
      kind: "system", body: "site visit booked: Visit · Sun 27 Dec", createdAt: now });
    crm = moveLeadStage(crm, "broker-a", "lead-a1", "visit_booked", now);
    expect(crm.activities.some(a => a.id === "act-test")).toBe(true);
    expect(crm.leads.find(l => l.id === "lead-a1")?.stage).toBe("visit_booked");
  });
  it("booking-agent proposes only free IST slots", () => {
    const all = createAppointment([], "broker-a", input(), "x1", "2026-12-22T00:00:00Z");
    const slots = proposeSlots({ brokerId: "broker-a" }, all, "2026-12-27", 60);
    expect(slots.map(s => s.labelIst)).not.toContain("11:00 IST");
    expect(slots.map(s => s.labelIst)).toContain("12:00 IST");
    expect(slots).toHaveLength(8); // 10:00–19:00 hourly minus the booked 11:00
  });
});
