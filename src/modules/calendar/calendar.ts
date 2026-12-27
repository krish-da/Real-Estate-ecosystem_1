import { TenantIsolationError } from "@/lib/listings";
import type { Appointment, AppointmentInput, AppointmentStatus, CalendarInsights } from "./types";
import { addDaysKey, istDateKey, istParts, weekStartKey } from "./time";
/** Tenant isolation + booking rules for calendar. Pure functions, no LLM. */
export const appointmentsForBroker = (all: Appointment[], b: string) =>
  all.filter(a => a.brokerId === b).sort((x, y) => x.startsAt.localeCompare(y.startsAt));
export const getAppointmentForBroker = (all: Appointment[], b: string, id: string) =>
  all.find(a => a.id === id && a.brokerId === b);
export const appointmentsForLead = (all: Appointment[], b: string, leadId: string) =>
  appointmentsForBroker(all, b).filter(a => a.leadId === leadId);
function assertOwn(all: Appointment[], brokerId: string, id: string): Appointment {
  const row = all.find(a => a.id === id);
  if (!row) throw new TenantIsolationError("appointment not found");
  if (row.brokerId !== brokerId) throw new TenantIsolationError("Broker cannot access another broker's appointment");
  return row;
}
export function validateAppointment(input: AppointmentInput): string | null {
  if (!input.title.trim()) return "Title is required.";
  if (isNaN(Date.parse(input.startsAt)) || isNaN(Date.parse(input.endsAt))) return "Start/end time is invalid.";
  if (Date.parse(input.endsAt) <= Date.parse(input.startsAt)) return "End time must be after start time.";
  return null;
}
/** Scheduled appointments of the SAME broker overlapping [startsAt, endsAt). */
export function findConflicts(all: Appointment[], brokerId: string, startsAt: string, endsAt: string, excludeId?: string): Appointment[] {
  const s = Date.parse(startsAt), e = Date.parse(endsAt);
  return appointmentsForBroker(all, brokerId).filter(a =>
    a.id !== excludeId && a.status === "scheduled" &&
    Date.parse(a.startsAt) < e && s < Date.parse(a.endsAt));
}
export function createAppointment(all: Appointment[], brokerId: string, input: AppointmentInput, id: string, now: string): Appointment[] {
  const err = validateAppointment(input); if (err) throw new Error(err);
  return [...all, { ...input, id, brokerId, createdAt: now, updatedAt: now }];
}
export function updateAppointment(all: Appointment[], brokerId: string, id: string, input: AppointmentInput, now: string): Appointment[] {
  assertOwn(all, brokerId, id);
  const err = validateAppointment(input); if (err) throw new Error(err);
  return all.map(a => a.id === id ? { ...a, ...input, id: a.id, brokerId: a.brokerId, updatedAt: now } : a);
}
export function setAppointmentStatus(all: Appointment[], brokerId: string, id: string, status: AppointmentStatus, now: string): Appointment[] {
  assertOwn(all, brokerId, id);
  return all.map(a => a.id === id ? { ...a, status, updatedAt: now } : a);
}
export const upcomingAppointments = (all: Appointment[], b: string, now = new Date(), limit = 5) =>
  appointmentsForBroker(all, b).filter(a => a.status === "scheduled" && Date.parse(a.endsAt) >= now.getTime()).slice(0, limit);
/** Deterministic insights. hotLeadIds supplied by CRM scoring (caller computes). */
export function calendarInsights(all: Appointment[], brokerId: string, hotLeadIds: string[] = [], now = new Date()): CalendarInsights {
  const mine = appointmentsForBroker(all, brokerId);
  const wk = weekStartKey(istDateKey(now)); const wkEnd = addDaysKey(wk, 7);
  const inWeek = mine.filter(a => { const k = istDateKey(a.startsAt); return k >= wk && k < wkEnd && a.status !== "cancelled"; });
  const finished = mine.filter(a => a.status === "completed" || a.status === "no_show");
  const completed = mine.filter(a => a.status === "completed").length;
  const noShows = mine.filter(a => a.status === "no_show").length;
  const withVisit = new Set(mine.filter(a => a.kind === "site_visit" && a.status !== "cancelled" && a.leadId).map(a => a.leadId));
  const byDow = new Map<number, number>();
  for (const a of mine) if (a.status !== "cancelled") { const d = istParts(a.startsAt).dow; byDow.set(d, (byDow.get(d) ?? 0) + 1); }
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  let busiestDay: string | null = null, busiestDayCount = 0;
  for (const [d, c] of byDow) if (c > busiestDayCount) { busiestDay = days[d]; busiestDayCount = c; }
  return {
    visitsThisWeek: inWeek.filter(a => a.kind === "site_visit").length,
    appointmentsThisWeek: inWeek.length,
    upcoming: mine.filter(a => a.status === "scheduled" && Date.parse(a.endsAt) >= now.getTime()).length,
    completed, noShows,
    completionRate: finished.length ? Math.round((completed / finished.length) * 100) : null,
    noShowRate: finished.length ? Math.round((noShows / finished.length) * 100) : null,
    hotLeadsWithoutVisit: hotLeadIds.filter(id => !withVisit.has(id)).length,
    busiestDay, busiestDayCount,
  };
}
