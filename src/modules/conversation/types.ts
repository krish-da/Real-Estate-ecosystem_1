/** Phase 6 conversational booking state, persisted per conversation
 * (demo: localStorage inbox; Supabase: conversations.booking_state jsonb +
 * booking_offers rows). Pure data — transitions live in state-machine.ts. */
export type ConversationStage =
  | "idle"                      // qualifying / chatting, no open offer
  | "awaiting_listing_choice"   // property cards sent, customer picks 1/2/3
  | "awaiting_slot"             // listing chosen, slot options sent
  | "awaiting_reschedule_slot"  // booked visit, new slot options sent
  | "booked";                   // site visit confirmed in chat
export interface OfferedSlot { startsAt: string; endsAt: string; label: string; }
export interface BookingState {
  stage: ConversationStage;
  /** Listing ids in the order they were offered (customer replies "1"/"2"). */
  offeredListingIds: string[];
  selectedListingId: string | null;
  offeredSlots: OfferedSlot[];
  /** Slot the customer named before picking a listing, e.g. "Sunday 11 baje". */
  pendingSlot: OfferedSlot | null;
  appointmentId: string | null;
  /** Offers go stale: after this, a numbered pick re-offers fresh options. */
  expiresAt: string | null;
  updatedAt: string;
}
export const idleBookingState = (now: string): BookingState => ({
  stage: "idle", offeredListingIds: [], selectedListingId: null,
  offeredSlots: [], pendingSlot: null, appointmentId: null,
  expiresAt: null, updatedAt: now,
});
/** Offers are valid for 24 hours (and never past the slot itself). */
export const OFFER_TTL_MS = 24 * 3600_000;
export function isOfferExpired(state: BookingState, now: Date): boolean {
  if (state.expiresAt && Date.parse(state.expiresAt) <= now.getTime()) return true;
  return state.offeredSlots.length > 0 &&
    state.offeredSlots.every(s => Date.parse(s.startsAt) <= now.getTime());
}
