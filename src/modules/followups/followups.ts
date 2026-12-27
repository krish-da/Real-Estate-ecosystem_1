import { TenantIsolationError } from "@/lib/listings";
import type { Listing } from "@/lib/types";
import type { CrmData } from "@/modules/crm/types";
import { currentRequirement } from "@/modules/crm/crm";
import { scoreLead } from "@/modules/crm/scoring";
import { matchListings } from "@/modules/crm/matching";
import type { Appointment } from "@/modules/calendar/types";
import { addDaysKey, fmtIst, istDateKey, istParts, istToIso } from "@/modules/calendar/time";
import type { InboxData } from "@/modules/messaging/types";
import { detectLanguage, renderFollowup } from "./templates";
import type { OpsData } from "@/modules/ops/types";
import { checkCap, recordAudit, settingsForBroker, usageSummary } from "@/modules/ops/ops";
import { MAX_FOLLOWUPS_PER_LEAD_PER_DAY, MAX_NUDGES_PER_LEAD,
  type Followup, type FollowupData, type FollowupKind } from "./types";

export const followupsForBroker=(d:FollowupData,b:string)=>
  d.followups.filter(f=>f.brokerId===b).sort((x,y)=>x.dueAt.localeCompare(y.dueAt));
export const followupsForLead=(d:FollowupData,b:string,leadId:string)=>
  followupsForBroker(d,b).filter(f=>f.leadId===leadId);
function assertOwn(d:FollowupData,b:string,id:string):Followup{
  const f=d.followups.find(x=>x.id===id);
  if(!f) throw new TenantIsolationError("follow-up not found");
  if(f.brokerId!==b) throw new TenantIsolationError("Broker cannot access another broker's follow-up");
  return f;
}
export function cancelFollowup(d:FollowupData,b:string,id:string,now:string):FollowupData{
  assertOwn(d,b,id);
  return {followups:d.followups.map(f=>f.id===id&&f.status==="scheduled"
    ?{...f,status:"cancelled",reason:"Cancelled by broker",updatedAt:now}:f)};
}
export function rescheduleFollowup(d:FollowupData,b:string,id:string,dueAt:string,now:string):FollowupData{
  assertOwn(d,b,id);
  return {followups:d.followups.map(f=>f.id===id&&f.status==="scheduled"
    ?{...f,dueAt:clampToSendWindow(dueAt),reason:"Rescheduled by broker",updatedAt:now}:f)};
}
/** Quiet hours IST: no sends 22:00–08:00. Clamp an instant into 08:00–22:00 IST. */
export function isQuietHours(iso:string):boolean{ const h=istParts(iso).hh; return h>=22||h<8; }
export function clampToSendWindow(iso:string):string{
  const p=istParts(iso); if(p.hh>=8&&p.hh<22) return iso;
  const key=istDateKey(iso);
  return istToIso(p.hh>=22?addDaysKey(key,1):key,"08:00");
}
const plusDays=(iso:string,d:number)=>new Date(Date.parse(iso)+d*86400000).toISOString();
const atIst=(iso:string,days:number,hhmm:string)=>istToIso(addDaysKey(istDateKey(iso),days),hhmm);

export interface PlanInput { crm:CrmData; inbox:InboxData; appointments:Appointment[];
  listings:Listing[]; brokerId:string; brokerBusinessName:string; now:Date; }
/** Idempotent planner: creates Day1/3/7 nudges, visit reminders, post-visit,
 * no-show and reactivation jobs that don't already exist (dedupeKey).
 * Safe to run every cron tick / button press — never duplicates. */
export function planFollowups(data:FollowupData,input:PlanInput):{data:FollowupData;created:Followup[]}{
  const {crm,inbox,appointments,listings,brokerId,now}=input;
  const nowIso=now.toISOString(); const created:Followup[]=[];
  const existing=new Set(data.followups.map(f=>f.dedupeKey));
  const push=(f:Omit<Followup,"id"|"brokerId"|"status"|"sentAt"|"createdAt"|"updatedAt">)=>{
    if(existing.has(f.dedupeKey)) return; existing.add(f.dedupeKey);
    created.push({...f,id:`fu-${f.dedupeKey.replace(/[^a-z0-9]+/gi,"-")}`,brokerId,
      status:"scheduled",sentAt:null,createdAt:nowIso,updatedAt:nowIso});
  };
  for(const lead of crm.leads.filter(l=>l.brokerId===brokerId)){
    if(lead.stage==="won"||lead.stage==="lost") continue;
    const client=crm.clients.find(c=>c.id===lead.clientId&&c.brokerId===brokerId); if(!client) continue;
    const conv=inbox.conversations.find(c=>c.brokerId===brokerId&&c.leadId===lead.id);
    const req=currentRequirement(crm,brokerId,client.id);
    const match=req?matchListings(req,listings)[0]:undefined;
    const lastInbound=[...inbox.messages.filter(m=>m.brokerId===brokerId&&m.leadId===lead.id
      &&m.direction==="inbound")].sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0];
    const lang=detectLanguage(lastInbound?.body??"");
    const ctx={name:client.name,business:input.brokerBusinessName.replace(/\s*\(Demo\)\s*/,""),
      area:req?.areas[0],bhk:req?.bhk,type:req?.type,listingTitle:match?.listing.title};
    const base=lastInbound?.createdAt??lead.createdAt;
    const mk=(kind:FollowupKind,dueAt:string,dedupeKey:string,apptId:string|null=null,
      listingId:string|null=match?.listing.id??null,visitWhen?:string)=>
      push({leadId:lead.id,clientId:client.id,conversationId:conv?.id??null,appointmentId:apptId,
        listingId,kind,dueAt:clampToSendWindow(dueAt),language:lang,
        body:renderFollowup(kind,lang,{...ctx,visitWhen}),dedupeKey,reason:"Scheduled by follow-up agent"});
    // Day 1/3/7 nudges for warm/cold/no-reply leads (not once visit booked).
    if(lead.stage!=="visit_booked"){
      const label=scoreLead(lead,req,now).label;
      if(label!=="hot"||!lastInbound){
        mk("nudge_day1",atIst(base,1,"10:00"),`${brokerId}:${lead.id}:nudge_day1:${istDateKey(base)}`);
        mk("nudge_day3",atIst(base,3,"10:00"),`${brokerId}:${lead.id}:nudge_day3:${istDateKey(base)}`);
        mk("nudge_day7",atIst(base,7,"10:00"),`${brokerId}:${lead.id}:nudge_day7:${istDateKey(base)}`);
      }
      // Reactivation: stale 14+ days since last contact/inbound, weekly key.
      const staleBase=lead.lastContactedAt??base;
      if(now.getTime()-Date.parse(staleBase)>=14*86400000)
        mk("reactivation",atIst(nowIso,0,"10:00"),
          `${brokerId}:${lead.id}:reactivation:${istDateKey(plusDays(nowIso,-(now.getUTCDay())))}`);
    }
    for(const a of appointments.filter(x=>x.brokerId===brokerId&&x.leadId===lead.id&&x.kind==="site_visit")){
      const listing=listings.find(l=>l.id===a.listingId&&l.brokerId===brokerId);
      const when=fmtIst(a.startsAt);
      if(a.status==="scheduled"&&Date.parse(a.startsAt)>now.getTime()){
        mk("visit_reminder_1d",plusDays(a.startsAt,-1),`${brokerId}:${a.id}:reminder_1d`,a.id,a.listingId,when);
        mk("visit_reminder_1h",new Date(Date.parse(a.startsAt)-3600000).toISOString(),
          `${brokerId}:${a.id}:reminder_1h`,a.id,a.listingId,when);
        // refresh listing title in reminder body if matched listing differs
        for(const f of created) if(f.appointmentId===a.id&&listing)
          f.body=renderFollowup(f.kind,lang,{...ctx,listingTitle:listing.title,visitWhen:when});
      }
      if(a.status==="completed")
        mk("post_visit",atIst(a.endsAt,1,"10:00"),`${brokerId}:${a.id}:post_visit`,a.id,a.listingId,when);
      if(a.status==="no_show")
        mk("no_show",atIst(a.startsAt,1,"10:00"),`${brokerId}:${a.id}:no_show`,a.id,a.listingId,when);
    }
  }
  return {data:{followups:[...data.followups,...created]},created};
}

export interface RunResult { followupId:string; action:"sent"|"suppressed"|"deferred_quiet_hours"|"capped"|"cancelled_stop";
  reason:string; }
export interface RunOutput { followups:FollowupData; inbox:InboxData; crm:CrmData; results:RunResult[]; ops?:OpsData; }
/** Process due jobs for one broker at `now`. Pure + idempotent: a job leaves
 * "scheduled" exactly once, so re-running never double-sends. Simulated send
 * lands in inbox as agent message; real mode caller sends via WhatsApp client
 * for jobs returned as "sent" (see /api/jobs/run). */
export function runDueFollowups(data:FollowupData,input:PlanInput & {simulated:boolean; ops?:OpsData}):RunOutput{
  let ops=input.ops;
  const settings=ops?settingsForBroker(ops,input.brokerId,{businessName:input.brokerBusinessName}):null;
  const {crm,inbox,brokerId,now}=input; const nowIso=now.toISOString();
  let followups=data.followups.map(f=>({...f}));
  let messages=[...inbox.messages]; let conversations=inbox.conversations.map(c=>({...c}));
  let activities=[...crm.activities]; const results:RunResult[]=[];
  const sentToday=new Map<string,number>();
  for(const f of followups) if(f.status==="sent"&&f.sentAt&&istDateKey(f.sentAt)===istDateKey(nowIso))
    sentToday.set(f.leadId,(sentToday.get(f.leadId)??0)+1);
  const nudgesSent=(leadId:string)=>followups.filter(f=>f.leadId===leadId&&f.status==="sent"
    &&f.kind.startsWith("nudge_")).length;
  const due=followups.filter(f=>f.brokerId===brokerId&&f.status==="scheduled"&&f.dueAt<=nowIso)
    .sort((a,b)=>a.dueAt.localeCompare(b.dueAt));
  for(const job of due){
    const f=followups.find(x=>x.id===job.id)!;
    const lead=crm.leads.find(l=>l.id===f.leadId&&l.brokerId===brokerId);
    const conv=conversations.find(c=>c.brokerId===brokerId&&c.leadId===f.leadId);
    const suppress=(status:Followup["status"],action:RunResult["action"],reason:string)=>{
      f.status=status; f.reason=reason; f.updatedAt=nowIso; results.push({followupId:f.id,action,reason}); };
    if(!lead){ suppress("cancelled","cancelled_stop","Lead no longer exists"); continue; }
    if(lead.stage==="won"||lead.stage==="lost"){ suppress("cancelled","cancelled_stop",`Lead ${lead.stage} — follow-ups stop`); continue; }
    if(f.kind.startsWith("nudge_")&&lead.stage==="visit_booked"){
      suppress("cancelled","cancelled_stop","Visit booked — nudges stop"); continue; }
    if(conv?.optedOut){ suppress("suppressed","suppressed","Customer opted out (STOP)"); continue; }
    if(conv?.humanTakeover && !(settings?.takeover.visitRemindersDuringTakeover
      && f.kind.startsWith("visit_reminder_"))){
      suppress("suppressed","suppressed","Human takeover — agent paused"); continue; }
    // Stop-on-reply: customer replied after this job was scheduled.
    const replied=messages.some(m=>m.brokerId===brokerId&&m.leadId===f.leadId
      &&m.direction==="inbound"&&m.createdAt>f.createdAt
      &&(f.kind.startsWith("nudge_")||f.kind==="reactivation"));
    if(replied){ suppress("cancelled","cancelled_stop","Customer replied — follow-up no longer needed"); continue; }
    if(isQuietHours(nowIso)){
      f.dueAt=clampToSendWindow(nowIso); f.reason="Deferred: quiet hours IST (10pm–8am)"; f.updatedAt=nowIso;
      results.push({followupId:f.id,action:"deferred_quiet_hours",reason:f.reason}); continue; }
    if((sentToday.get(f.leadId)??0)>=MAX_FOLLOWUPS_PER_LEAD_PER_DAY){
      f.dueAt=atIst(nowIso,1,"10:00"); f.reason="Per-lead daily cap — moved to tomorrow 10am IST"; f.updatedAt=nowIso;
      results.push({followupId:f.id,action:"capped",reason:f.reason}); continue; }
    if(f.kind.startsWith("nudge_")&&nudgesSent(f.leadId)>=MAX_NUDGES_PER_LEAD){
      suppress("suppressed","capped",`Nudge cap reached (${MAX_NUDGES_PER_LEAD})`); continue; }
    // Phase 8 broker caps: queue to tomorrow + audit alert, never overspend.
    if(ops&&settings){
      const usage=usageSummary({ops,inbox:{conversations,messages,agentRuns:inbox.agentRuns},
        followups:{followups},brokerId,now});
      const cap=checkCap(settings,usage,"followup");
      const wa=checkCap(settings,usage,"whatsapp");
      if(cap.status!=="ok"||wa.status==="blocked"){
        const reasons=[...cap.reasons,...wa.reasons].join("; ");
        f.dueAt=atIst(nowIso,1,"10:00"); f.reason=`Broker cap reached (${reasons}) — queued tomorrow, broker alerted`;
        f.updatedAt=nowIso; results.push({followupId:f.id,action:"capped",reason:f.reason});
        ops=recordAudit(ops,{brokerId,actor:"system",action:"cap_hit",entityType:"followup",
          entityId:f.id,leadId:f.leadId,summary:`Follow-up cap hit: ${reasons}`,
          details:{kind:"followup"},createdAt:nowIso});
        continue;
      }
    }
    // Send (simulated here; real WhatsApp send happens in cron route).
    const convId=conv?.id??`conv-${f.leadId}`;
    if(!conv) conversations.push({id:convId,brokerId,leadId:f.leadId,clientId:f.clientId,
      channel:"whatsapp",customerPhone:crm.clients.find(c=>c.id===f.clientId)?.phone??"",
      humanTakeover:false,optedOut:false,bookingState:null,lastMessageAt:nowIso,createdAt:nowIso});
    messages.push({id:`msg-${f.id}`,brokerId,conversationId:convId,leadId:f.leadId,
      direction:"outbound",sender:"agent",origin:"followup",body:f.body,
      status:input.simulated?"simulated":"queued",externalId:"",createdAt:nowIso});
    conversations=conversations.map(c=>c.id===convId?{...c,lastMessageAt:nowIso}:c);
    activities.push({id:`act-${f.id}`,brokerId,leadId:f.leadId,kind:"message",
      body:`Follow-up sent (${f.kind.replace(/_/g," ")}): ${f.body.slice(0,120)}`,createdAt:nowIso});
    f.status="sent"; f.sentAt=nowIso; f.reason=input.simulated
      ?"Sent (simulated — no WhatsApp connected)":"Queued for WhatsApp send"; f.updatedAt=nowIso;
    sentToday.set(f.leadId,(sentToday.get(f.leadId)??0)+1);
    results.push({followupId:f.id,action:"sent",reason:f.reason});
  }
  const agentRuns=results.length?[...inbox.agentRuns,{id:`run_fu_${nowIso.replace(/[^a-zA-Z0-9_-]/g,"_")}_${brokerId}`,brokerId,
    conversationId:conversations.find(c=>c.brokerId===brokerId)?.id??"",leadId:due[0]?.leadId??"",
    agent:"followup" as const,status:"ok" as const,
    summary:`Follow-up run: ${results.filter(r=>r.action==="sent").length} sent, ${results.length} processed`,
    createdAt:nowIso}]:inbox.agentRuns;
  return {followups:{followups},inbox:{conversations,messages,agentRuns},
    crm:{...crm,activities},results,ops};
}
