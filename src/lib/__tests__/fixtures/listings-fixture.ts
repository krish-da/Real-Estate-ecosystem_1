import type { Broker, Listing } from "@/lib/types";

export const demoBrokers: Broker[] = [
  { id: "broker-a", businessName: "Sharma Properties (Demo)", ownerName: "Amit Sharma", email: "amit@demo.in", city: "Pune" },
  { id: "broker-b", businessName: "Patil Realty (Demo)", ownerName: "Sneha Patil", email: "sneha@demo.in", city: "Pune" },
];
const now = "2026-12-22T09:00:00.000Z";
export const demoListings: Listing[] = [
  { id: "lst-a1", brokerId: "broker-a", title: "3 BHK near Hinjewadi Phase 2", type: "buy", area: "Hinjewadi", city: "Pune", bhk: 3, priceInr: 9500000, furnishing: "semi", availability: "available", description: "East-facing, 12th floor, clubhouse, 1 covered parking. Owner open to quick registration.", photoUrl: "", ownerName: "Demo Owner A1", ownerPhone: "9000000001", createdAt: now, updatedAt: now },
  { id: "lst-a2", brokerId: "broker-a", title: "2 BHK rental, Wakad", type: "rent", area: "Wakad", city: "Pune", bhk: 2, priceInr: 28000, furnishing: "fully", availability: "available", description: "Fully furnished, family preferred, immediate possession.", photoUrl: "", ownerName: "Demo Owner A2", ownerPhone: "9000000002", createdAt: now, updatedAt: now },
  { id: "lst-b1", brokerId: "broker-b", title: "4 BHK Baner (Broker B only)", type: "buy", area: "Baner", city: "Pune", bhk: 4, priceInr: 18500000, furnishing: "fully", availability: "available", description: "Broker B listing — Broker A must never see this.", photoUrl: "", ownerName: "Demo Owner B1", ownerPhone: "9000000003", createdAt: now, updatedAt: now },
];
