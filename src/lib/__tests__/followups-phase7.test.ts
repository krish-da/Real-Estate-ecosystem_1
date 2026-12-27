import { describe, expect, it } from "vitest";
import { demoCrm } from "./fixtures/crm-fixture";
import { demoInbox } from "./fixtures/inbox-fixture";
import { demoListings } from "./fixtures/listings-fixture";
import { demoAppointments } from "./fixtures/calendar-fixture";
import { istToIso, todayIstKey, addDaysKey } from "@/modules/calendar/time";
import { planFollowups, runDueFollowups, clampToSendWindow, isQuietHours,
  cancelFollowup, followupsForBroker } from "@/modules/followups/followups";
import { emptyFollowups, type Followup } from "@/modules/followups/types";
import { generateOwnerReport } from "@/modules/reports/report";

const at=(day:number,time:string)=>new Date(istToIso(addDaysKey(todayIstKey(),day),time));
const input=(now:Date,brokerId="broker-a")=>({crm:demoCrm,inbox:demoInbox,
  appointments:demoAppointments(),listings:demoListings,brokerId,
  brokerBusinessName:"Sharma Properties",now});
const job=(patch:Partial<Followup>):Followup=>({id:"fu-x",brokerId:"broker-a",leadId:"lead-a2",
  clientId:"cli-a2",conversationId:"conv-a2",appointmentId:null,listingId:null,
  kind:"nudge_day1",status:"scheduled",dueAt:at(0,"09:00").toISOString(),sentAt:null,
  language:"hinglish",body:"Namaste Priya ji…",dedupeKey:"test:fu-x",reason:"",
  createdAt:at(0,"14:00").toISOString(),updatedAt:at(0,"14:00").toISOString(),...patch});

describe("Phase 7 follow-ups + owner report",()=>{
  it("planner schedules Day1/3/7 + reminders idempotently",()=>{
    const now=at(0,"10:00");
    const first=planFollowups(emptyFollowups,input(now));
    expect(first.created.length).toBeGreaterThan(3);
    expect(first.created.some(f=>f.kind==="nudge_day1")).toBe(true);
    expect(first.created.some(f=>f.kind==="visit_reminder_1d")).toBe(true);
    expect(first.created.every(f=>f.brokerId==="broker-a")).toBe(true);
    const second=planFollowups(first.data,input(now));
    expect(second.created).toHaveLength(0); // idempotent — no duplicates
  });
  it("quiet hours clamp 11pm/5am IST to 8am, daytime unchanged",()=>{
    expect(isQuietHours(istToIso(todayIstKey(),"23:00"))).toBe(true);
    expect(isQuietHours(istToIso(todayIstKey(),"05:00"))).toBe(true);
    expect(clampToSendWindow(istToIso(todayIstKey(),"23:00")))
      .toBe(istToIso(addDaysKey(todayIstKey(),1),"08:00"));
    expect(clampToSendWindow(istToIso(todayIstKey(),"11:00")))
      .toBe(istToIso(todayIstKey(),"11:00"));
  });
  it("due job sends once into inbox + activity; rerun does not double-send",()=>{
    const now=at(0,"15:00");
    const data={followups:[job({})]};
    const r1=runDueFollowups(data,{...input(now),simulated:true});
    expect(r1.results[0].action).toBe("sent");
    expect(r1.inbox.messages.filter(m=>m.body.includes("Namaste Priya"))).toHaveLength(1);
    expect(r1.crm.activities.some(a=>a.body.includes("Follow-up sent"))).toBe(true);
    const r2=runDueFollowups(r1.followups,{...input(now),inbox:r1.inbox,crm:r1.crm,simulated:true});
    expect(r2.results).toHaveLength(0);
    expect(r2.inbox.messages.filter(m=>m.body.includes("Namaste Priya"))).toHaveLength(1);
  });
  it("opt-out and human takeover suppress sends",()=>{
    const now=at(0,"15:00");
    for(const flags of [{optedOut:true},{humanTakeover:true}]){
      const inbox={...demoInbox,conversations:demoInbox.conversations.map(c=>
        c.id==="conv-a2"?{...c,...flags}:c)};
      const r=runDueFollowups({followups:[job({})]},{...input(now),inbox,simulated:true});
      expect(r.results[0].action).toBe("suppressed");
      expect(r.inbox.messages.some(m=>m.body.includes("Namaste Priya ji…"))).toBe(false);
    }
  });
  it("stop-on-reply cancels pending nudge",()=>{
    const now=at(0,"15:00");
    const inbox={...demoInbox,messages:[...demoInbox.messages,
      {id:"msg-reply",brokerId:"broker-a",conversationId:"conv-a2",leadId:"lead-a2",
       direction:"inbound" as const,sender:"customer" as const,body:"Haan bhej dijiye",
       status:"received" as const,externalId:"",createdAt:at(0,"14:30").toISOString()}]};
    const r=runDueFollowups({followups:[job({})]},{...input(now),inbox,simulated:true});
    expect(r.results[0].action).toBe("cancelled_stop");
  });
  it("quiet-hours run defers to next 8am IST instead of sending",()=>{
    const now=at(0,"23:30");
    const r=runDueFollowups({followups:[job({dueAt:at(0,"22:30").toISOString()})]},
      {...input(now),simulated:true});
    expect(r.results[0].action).toBe("deferred_quiet_hours");
    expect(r.followups.followups[0].dueAt).toBe(istToIso(addDaysKey(todayIstKey(),1),"08:00"));
    expect(r.followups.followups[0].status).toBe("scheduled");
  });
  it("per-lead daily cap defers second job to tomorrow",()=>{
    const now=at(0,"15:00");
    const sent=job({id:"fu-sent",dedupeKey:"t:sent",status:"sent",sentAt:at(0,"09:00").toISOString()});
    const r=runDueFollowups({followups:[sent,job({})]},{...input(now),simulated:true});
    expect(r.results[0].action).toBe("capped");
    expect(r.followups.followups.find(f=>f.id==="fu-x")!.status).toBe("scheduled");
  });
  it("tenant isolation: broker B jobs invisible/uncancellable, run only own",()=>{
    const data={followups:[job({}),job({id:"fu-b",brokerId:"broker-b",leadId:"lead-b1",
      clientId:"cli-b1",conversationId:"conv-b1",dedupeKey:"t:b"})]};
    expect(followupsForBroker(data,"broker-a")).toHaveLength(1);
    expect(()=>cancelFollowup(data,"broker-a","fu-b",at(0,"15:00").toISOString())).toThrow();
    const r=runDueFollowups(data,{...input(at(0,"15:00")),simulated:true});
    expect(r.followups.followups.find(f=>f.id==="fu-b")!.status).toBe("scheduled");
  });
  it("visit reminder timing: 1d and 1h before tomorrow's visit",()=>{
    const now=at(0,"10:00");
    const {created}=planFollowups(emptyFollowups,input(now));
    const appt=demoAppointments().find(a=>a.id==="appt-a4")!; // tomorrow 11:00 IST
    const r1d=created.find(f=>f.appointmentId==="appt-a4"&&f.kind==="visit_reminder_1d");
    const r1h=created.find(f=>f.appointmentId==="appt-a4"&&f.kind==="visit_reminder_1h");
    expect(Date.parse(appt.startsAt)-Date.parse(r1d!.dueAt)).toBe(86400000);
    expect(Date.parse(appt.startsAt)-Date.parse(r1h!.dueAt)).toBe(3600000);
    expect(r1d!.body).not.toContain("9000000001"); // no owner phone leak
  });
  it("owner report numbers are deterministic from data",()=>{
    const now=at(0,"08:00");
    const r=generateOwnerReport({crm:demoCrm,appointments:demoAppointments(),
      followups:emptyFollowups,brokerId:"broker-a",brokerBusinessName:"Sharma Properties",
      ownerName:"Amit Sharma",now,kind:"daily"});
    expect(r.hot+r.warm+r.cold).toBe(3); // Amit's 3 active leads only
    expect(r.pipeline.qualified).toBe(1);
    expect(r.visitsBookedUpcoming).toBeGreaterThanOrEqual(2);
    expect(r.whatsappText).toContain("Morning report");
    expect(r.whatsappText).toContain("Hot");
    const w=generateOwnerReport({crm:demoCrm,appointments:demoAppointments(),
      followups:emptyFollowups,brokerId:"broker-b",brokerBusinessName:"Patil Realty",
      ownerName:"Sneha Patil",now,kind:"weekly"});
    expect(w.hot+w.warm+w.cold).toBe(1); // Sneha sees only her lead
    expect(w.whatsappText).toContain("Weekly report");
  });
});
