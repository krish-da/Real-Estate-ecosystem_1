import { LEAD_STAGES, type CrmData, type LeadStage } from "@/modules/crm/types";
import { currentRequirement } from "@/modules/crm/crm";
import { scoreLead } from "@/modules/crm/scoring";
import type { Appointment } from "@/modules/calendar/types";
import { addDaysKey, fmtIst, istDateKey, weekStartKey } from "@/modules/calendar/time";
import type { FollowupData } from "@/modules/followups/types";
import { formatPriceIndian } from "@/modules/conversation/cards";

export interface OwnerReport {
  id:string; brokerId:string; kind:"daily"|"weekly";
  /** IST date key the report covers (daily) / week-start Monday (weekly). */
  periodKey:string; generatedAt:string;
  newLeads:number; hot:number; warm:number; cold:number;
  visitsToday:number; visitsBookedUpcoming:number; visitsCompleted:number; noShows:number;
  followupsSent:number; followupsDue:number;
  pipeline:Record<LeadStage,number>; pipelineValueInr:number;
  topHot:{leadId:string;name:string;score:number;phone:string;reason:string}[];
  whatsappText:string; summarySource:"deterministic"|"llm";
}
export interface ReportInput { crm:CrmData; appointments:Appointment[]; followups:FollowupData;
  brokerId:string; brokerBusinessName:string; ownerName:string; now:Date; kind:"daily"|"weekly"; }
/** Deterministic owner report — every number from CRM/calendar/follow-up data.
 * LLM may reword the summary (server route) but never invents numbers. */
export function generateOwnerReport(input:ReportInput):OwnerReport{
  const {crm,appointments,followups,brokerId,now,kind}=input;
  const todayKey=istDateKey(now);
  const startKey=kind==="daily"?todayKey:weekStartKey(todayKey);
  const endKey=kind==="daily"?addDaysKey(todayKey,1):addDaysKey(startKey,7);
  const inPeriod=(iso:string)=>{const k=istDateKey(iso);return k>=startKey&&k<endKey;};
  const leads=crm.leads.filter(l=>l.brokerId===brokerId);
  const scored=leads.map(lead=>({lead,req:currentRequirement(crm,brokerId,lead.clientId),
    score:scoreLead(lead,currentRequirement(crm,brokerId,lead.clientId),now)}));
  const active=scored.filter(x=>x.lead.stage!=="won"&&x.lead.stage!=="lost");
  const appts=appointments.filter(a=>a.brokerId===brokerId);
  const visits=appts.filter(a=>a.kind==="site_visit");
  const fus=followups.followups.filter(f=>f.brokerId===brokerId);
  const pipeline=Object.fromEntries(LEAD_STAGES.map(s=>[s.id,
    leads.filter(l=>l.stage===s.id).length])) as Record<LeadStage,number>;
  const upcomingVisitLeadIds=new Set(visits.filter(a=>a.status==="scheduled"
    &&Date.parse(a.startsAt)>=now.getTime()).map(a=>a.leadId));
  const topHot=active.filter(x=>x.score.label==="hot"&&!upcomingVisitLeadIds.has(x.lead.id))
    .sort((a,b)=>b.score.score-a.score.score).slice(0,5).map(x=>{
      const client=crm.clients.find(c=>c.id===x.lead.clientId);
      return {leadId:x.lead.id,name:client?.name??"Client",score:x.score.score,
        phone:client?.phone??"",reason:x.score.reasons.slice(0,2).join("; ")};});
  const r:Omit<OwnerReport,"whatsappText">={
    id:`report-${brokerId}-${kind}-${startKey}`,brokerId,kind,periodKey:startKey,
    generatedAt:now.toISOString(),
    newLeads:leads.filter(l=>inPeriod(l.createdAt)).length,
    hot:active.filter(x=>x.score.label==="hot").length,
    warm:active.filter(x=>x.score.label==="warm").length,
    cold:active.filter(x=>x.score.label==="cold").length,
    visitsToday:visits.filter(a=>a.status==="scheduled"&&istDateKey(a.startsAt)===todayKey).length,
    visitsBookedUpcoming:visits.filter(a=>a.status==="scheduled"&&Date.parse(a.startsAt)>=now.getTime()).length,
    visitsCompleted:visits.filter(a=>a.status==="completed"&&inPeriod(a.startsAt)).length,
    noShows:visits.filter(a=>a.status==="no_show"&&inPeriod(a.startsAt)).length,
    followupsSent:fus.filter(f=>f.status==="sent"&&f.sentAt&&inPeriod(f.sentAt)).length,
    followupsDue:fus.filter(f=>f.status==="scheduled"&&Date.parse(f.dueAt)<=now.getTime()+86400000).length,
    pipeline,
    pipelineValueInr:active.reduce((s,x)=>s+(x.req?.budgetMax??0),0),
    topHot,summarySource:"deterministic"};
  const todayVisits=visits.filter(a=>a.status==="scheduled"&&istDateKey(a.startsAt)===todayKey)
    .sort((a,b)=>a.startsAt.localeCompare(b.startsAt));
  const lines=[
    `☀️ ${kind==="daily"?"Morning":"Weekly"} report — ${input.brokerBusinessName.replace(/\s*\(Demo\)\s*/,"")}`,
    `Namaste ${input.ownerName.split(" ")[0]} ji, ${kind==="daily"?"aaj ka":"is hafte ka"} summary:`,
    `• New leads: ${r.newLeads} · 🔥 Hot ${r.hot} · Warm ${r.warm} · Cold ${r.cold}`,
    `• Site visits today: ${r.visitsToday} · Upcoming booked: ${r.visitsBookedUpcoming} · Completed: ${r.visitsCompleted} · No-shows: ${r.noShows}`,
    `• Follow-ups sent: ${r.followupsSent} · Due in next 24h: ${r.followupsDue}`,
    `• Pipeline: ${LEAD_STAGES.map(s=>`${s.label} ${pipeline[s.id]}`).join(" · ")}`,
    `• Active pipeline value (sum of budgets): ${r.pipelineValueInr?formatPriceIndian(r.pipelineValueInr,"buy"):"—"}`,
    ...(todayVisits.length?[`🗓️ Today's visits:`,...todayVisits.map(a=>`  - ${fmtIst(a.startsAt)} · ${a.title}`)]:[]),
    ...(topHot.length?[`📞 Call these hot leads first:`,
      ...topHot.map((t,i)=>`  ${i+1}. ${t.name} (${t.score}) ${t.phone}`)]
      :[`📞 No hot lead is waiting without a visit. 👍`]),
  ];
  return {...r,whatsappText:lines.join("\n")};
}
export interface ReportData { reports:OwnerReport[]; }
export const reportsForBroker=(d:ReportData,b:string)=>
  d.reports.filter(r=>r.brokerId===b).sort((x,y)=>y.generatedAt.localeCompare(x.generatedAt));
/** Upsert by id (broker+kind+period) so regenerating never duplicates history. */
export function upsertReport(d:ReportData,report:OwnerReport):ReportData{
  return {reports:[...d.reports.filter(r=>r.id!==report.id),report]};
}
