import type { Listing, ListingInput } from "./types";
export class TenantIsolationError extends Error {}
/** Tenant isolation: a broker only ever receives their own listings. */
export function listingsForBroker(all: Listing[], brokerId: string): Listing[] {
  return all.filter(l => l.brokerId === brokerId);
}
export function getListingForBroker(all: Listing[], brokerId: string, id: string): Listing | undefined {
  return all.find(l => l.id === id && l.brokerId === brokerId);
}
export function createListing(all: Listing[], brokerId: string, input: ListingInput, id: string, now: string): Listing[] {
  return [...all, { ...input, id, brokerId, createdAt: now, updatedAt: now }];
}
export function updateListing(all: Listing[], brokerId: string, id: string, input: ListingInput, now: string): Listing[] {
  const existing = all.find(l => l.id === id);
  if (!existing) throw new TenantIsolationError("Listing not found");
  if (existing.brokerId !== brokerId) throw new TenantIsolationError("Broker cannot edit another broker's listing");
  return all.map(l => l.id === id ? { ...l, ...input, brokerId: l.brokerId, updatedAt: now } : l);
}
export function deleteListing(all: Listing[], brokerId: string, id: string): Listing[] {
  const existing = all.find(l => l.id === id);
  if (existing && existing.brokerId !== brokerId) throw new TenantIsolationError("Broker cannot delete another broker's listing");
  return all.filter(l => !(l.id === id && l.brokerId === brokerId));
}
export interface ListingFilter { q?: string; type?: "all"|"buy"|"rent"; bhk?: number; availability?: string; maxPrice?: number; }
export function filterListings(list: Listing[], f: ListingFilter): Listing[] {
  return list.filter(l =>
    (!f.q || `${l.title} ${l.area} ${l.city} ${l.description}`.toLowerCase().includes(f.q.toLowerCase())) &&
    (!f.type || f.type === "all" || l.type === f.type) &&
    (!f.bhk || l.bhk === f.bhk) &&
    (!f.availability || f.availability === "all" || l.availability === f.availability) &&
    (!f.maxPrice || l.priceInr <= f.maxPrice));
}
export function formatInr(n: number): string {
  if (n >= 10000000) return `₹${(n/10000000).toFixed(2).replace(/\.00$/,"")} Cr`;
  if (n >= 100000) return `₹${(n/100000).toFixed(1).replace(/\.0$/,"")} L`;
  return `₹${n.toLocaleString("en-IN")}`;
}
