import { describe, it, expect } from "vitest";
import { demoListings } from "./fixtures/listings-fixture";
import { listingsForBroker, getListingForBroker, updateListing, deleteListing, TenantIsolationError } from "../listings";
import { toPublicListing } from "../types";

describe("tenant isolation (Phase 1 acceptance: two brokers cannot see each other's data)", () => {
  it("broker A sees only broker A listings", () => {
    const a = listingsForBroker(demoListings, "broker-a");
    expect(a.length).toBeGreaterThan(0);
    expect(a.every(l => l.brokerId === "broker-a")).toBe(true);
    expect(a.some(l => l.id === "lst-b1")).toBe(false);
  });
  it("broker A cannot fetch broker B's listing by id", () => {
    expect(getListingForBroker(demoListings, "broker-a", "lst-b1")).toBeUndefined();
    expect(getListingForBroker(demoListings, "broker-b", "lst-b1")?.title).toContain("Broker B");
  });
  it("broker A cannot edit broker B's listing", () => {
    const b = demoListings.find(l => l.id === "lst-b1")!;
    expect(() => updateListing(demoListings, "broker-a", "lst-b1", { ...b, title: "Hacked" }, new Date().toISOString()))
      .toThrow(TenantIsolationError);
  });
  it("broker A cannot delete broker B's listing", () => {
    expect(() => deleteListing(demoListings, "broker-a", "lst-b1")).toThrow(TenantIsolationError);
  });
  it("client-facing listing never contains private owner fields", () => {
    const pub = toPublicListing(demoListings[0]) as unknown as Record<string, unknown>;
    expect(pub.ownerName).toBeUndefined();
    expect(pub.ownerPhone).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain(demoListings[0].ownerPhone);
  });
});
