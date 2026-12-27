import { findConflicts } from "@/modules/calendar/calendar";
import { addDaysKey, fmtIst, istDateKey, istToIso } from "@/modules/calendar/time";
import type { Appointment } from "@/modules/calendar/types";
import type { OfferedSlot } from "@/modules/conversation/types";
/** booking-agent — deterministic calendar core (Phase 4) + conversational
 * slot offers (Phase 6). Offers genuinely-free slots and validates bookings
 * over modules/calendar. The LLM/customer text is parsed deterministically;
 * this code decides availability — a slot is never offered if it clashes. */
export interface AgentContext { brokerId: string; leadId?: string; }
export interface Slot { startsAt: string; endsAt: string; labelIst: string; }
/** Free slots on an IST date within working hours (default 10:00–19:00 IST). */
export function proposeSlots(ctx: AgentContext, appointments: Appointment[], dateKey: string,
  durationMin = 60, startHour = 10, endHour = 19): Slot[] {
  const slots: Slot[] = [];
  for (let h = startHour; h + durationMin / 60 <= endHour; h++) {
    const hh = String(h).padStart(2, "0");
    const startsAt = istToIso(dateKey, `${hh}:00`);
    const endsAt = new Date(Date.parse(startsAt) + durationMin * 60000).toISOString();
    if (findConflicts(appointments, ctx.brokerId, startsAt, endsAt).length === 0)
      slots.push({ startsAt, endsAt, labelIst: `${hh}:00 IST` });
  }
  return slots;
}
export const slotLabel = (startsAt: string) => fmtIst(startsAt);
export const toOfferedSlot = (startsAt: string, endsAt: string): OfferedSlot =>
  ({ startsAt, endsAt, label: slotLabel(startsAt) });
/** Concrete visit options for chat: next `count` free slots over the coming
 * week at customer-friendly IST hours (11am / 4pm first), at least 2 hours
 * from now, never clashing with the broker's calendar. */
export function proposeVisitSlots(ctx: AgentContext, appointments: Appointment[],
  now = new Date(), count = 4, durationMin = 60, excludeAppointmentId?: string): OfferedSlot[] {
  const preferred = [11, 16, 12, 17, 10, 18, 15, 13, 14, 19];
  const out: OfferedSlot[] = []; const todayKey = istDateKey(now);
  for (let offset = 0; offset <= 7 && out.length < count; offset++) {
    const dateKey = addDaysKey(todayKey, offset);
    const perDay: OfferedSlot[] = [];
    for (const h of preferred) {
      const startsAt = istToIso(dateKey, `${String(h).padStart(2, "0")}:00`);
      const endsAt = new Date(Date.parse(startsAt) + durationMin * 60000).toISOString();
      if (Date.parse(startsAt) < now.getTime() + 2 * 3600_000) continue;
      if (findConflicts(appointments, ctx.brokerId, startsAt, endsAt, excludeAppointmentId).length) continue;
      perDay.push(toOfferedSlot(startsAt, endsAt));
      if (perDay.length >= 2) break; // spread across days
    }
    out.push(...perDay.slice(0, count - out.length));
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, count);
}
export function checkBooking(ctx: AgentContext, appointments: Appointment[], startsAt: string, endsAt: string, excludeId?: string) {
  const conflicts = findConflicts(appointments, ctx.brokerId, startsAt, endsAt, excludeId);
  return { ok: conflicts.length === 0, conflicts };
}
export async function run(ctx: AgentContext, appointments: Appointment[], dateKey: string) {
  return { status: "ok" as const, slots: proposeSlots(ctx, appointments, dateKey),
    message: "Free IST slots from your calendar; conversational booking (Phase 6) offers these in chat." };
}
