import { describe, it, expect } from "vitest";
import { demoCrm } from "./fixtures/crm-fixture";
import { demoListings } from "./fixtures/listings-fixture";
import { TenantIsolationError } from "../listings";
import { leadsForBroker, clientsForBroker, getLeadForBroker, moveLeadStage, updateClient,
  addRequirement, currentRequirement, requirementsForClient } from "@/modules/crm/crm";
import { matchListings } from "@/modules/crm/matching";
import { scoreLead } from "@/modules/crm/scoring";

describe("Phase 3 CRM tenant isolation", () => {
  it("broker A sees only own leads/clients", () => {
    expect(leadsForBroker(demoCrm,"broker-a").every(l=>l.brokerId==="broker-a")).toBe(true);
    expect(clientsForBroker(demoCrm,"broker-a").some(c=>c.id==="cli-b1")).toBe(false);
    expect(getLeadForBroker(demoCrm,"broker-a","lead-b1")).toBeUndefined();
  });
  it("broker A cannot move stage / edit client / add requirement for broker B", () => {
    expect(()=>moveLeadStage(demoCrm,"broker-a","lead-b1","won",new Date().toISOString())).toThrow(TenantIsolationError);
    expect(()=>updateClient(demoCrm,"broker-a","cli-b1",{name:"Hacked"})).toThrow(TenantIsolationError);
    const req={...demoCrm.requirements.find(r=>r.id==="req-b1")!,id:"req-x"};
    expect(()=>addRequirement(demoCrm,"broker-a",req)).toThrow(TenantIsolationError);
  });
  it("stages move and activity is recorded", () => {
    const next=moveLeadStage(demoCrm,"broker-a","lead-a1","visit_booked","2026-12-22T10:00:00.000Z");
    expect(next.leads.find(l=>l.id==="lead-a1")?.stage).toBe("visit_booked");
    expect(next.activities.some(a=>a.kind==="stage_change"&&a.leadId==="lead-a1")).toBe(true);
  });
  it("requirement saved with client name; history kept, latest is current", () => {
    const client=demoCrm.clients.find(c=>c.id==="cli-a1")!;
    const cur=currentRequirement(demoCrm,"broker-a","cli-a1")!;
    expect(client.name).toContain("Rahul"); expect(cur.budgetMax).toBe(9800000);
    expect(requirementsForClient(demoCrm,"broker-a","cli-a1").length).toBe(2);
  });
});
describe("Phase 3 matching (deterministic, own listings only)", () => {
  it("matches Rahul to Amit's Hinjewadi listing, never Sneha's Baner listing", () => {
    const req=currentRequirement(demoCrm,"broker-a","cli-a1")!;
    const m=matchListings(req,demoListings);
    expect(m.map(x=>x.listing.id)).toEqual(["lst-a1"]);
    expect(m[0].reasons.join(" ")).toContain("Within budget");
  });
  it("respects buy/rent and budget hard rules", () => {
    const req=currentRequirement(demoCrm,"broker-a","cli-a2")!; // rent, max 30000
    expect(matchListings(req,demoListings).map(x=>x.listing.id)).toEqual(["lst-a2"]);
    const tight={...req,budgetMax:20000};
    expect(matchListings(tight,demoListings)).toEqual([]);
    const buy={...req,type:"buy" as const,budgetMax:99999999};
    expect(matchListings(buy,demoListings).every(x=>x.listing.type==="buy")).toBe(true);
  });
});
describe("Phase 3 scoring (rule-based, explainable)", () => {
  it("hot buyer scores hot with reasons; explorer scores cold", () => {
    const hot=scoreLead(demoCrm.leads[0],currentRequirement(demoCrm,"broker-a","cli-a1"),new Date("2026-12-22T12:00:00Z"));
    expect(hot.label).toBe("hot"); expect(hot.reasons.length).toBeGreaterThan(3);
    const cold=scoreLead(demoCrm.leads[2],currentRequirement(demoCrm,"broker-a","cli-a3"),new Date("2026-12-22T12:00:00Z"));
    expect(cold.label).toBe("cold");
  });
});
