import type { BookingState, OfferedSlot } from "./types";
import { idleBookingState, OFFER_TTL_MS } from "./types";
/** Conversation booking state machine (Phase 6) — pure transitions.
 * idle ──cards sent──▶ awaiting_listing_choice ──pick──▶ awaiting_slot
 * awaiting_slot ──pick/time──▶ booked ──reschedule──▶ awaiting_reschedule_slot
 * awaiting_reschedule_slot ──pick/time──▶ booked;  booked ──cancel──▶ idle.
 * Human takeover / opt-out override every stage (enforced in orchestrator).
 * Offers expire after OFFER_TTL_MS; an expired pick re-offers, never books. */
const expiry = (now: Date) => new Date(now.getTime() + OFFER_TTL_MS).toISOString();
export function offerListings(now: Date, listingIds: string[], pendingSlot: OfferedSlot | null = null,
  appointmentId: string | null = null): BookingState {
  return { stage: "awaiting_listing_choice", offeredListingIds: listingIds.slice(0, 3),
    selectedListingId: null, offeredSlots: [], pendingSlot, appointmentId,
    expiresAt: expiry(now), updatedAt: now.toISOString() };
}
export function offerSlots(now: Date, prev: BookingState, listingId: string, slots: OfferedSlot[]): BookingState {
  return { ...prev, stage: prev.appointmentId ? "awaiting_reschedule_slot" : "awaiting_slot",
    selectedListingId: listingId, offeredSlots: slots, pendingSlot: null,
    expiresAt: expiry(now), updatedAt: now.toISOString() };
}
export function markBooked(now: Date, prev: BookingState, listingId: string, appointmentId: string): BookingState {
  return { stage: "booked", offeredListingIds: [], selectedListingId: listingId,
    offeredSlots: [], pendingSlot: null, appointmentId,
    expiresAt: null, updatedAt: now.toISOString() };
}
export function markCancelled(now: Date): BookingState { return idleBookingState(now.toISOString()); }
export function beginReschedule(now: Date, prev: BookingState, slots: OfferedSlot[]): BookingState {
  return { ...prev, stage: "awaiting_reschedule_slot", offeredSlots: slots,
    expiresAt: expiry(now), updatedAt: now.toISOString() };
}
export const isAwaitingChoice = (s: BookingState) =>
  s.stage === "awaiting_listing_choice" || s.stage === "awaiting_slot" ||
  s.stage === "awaiting_reschedule_slot";
