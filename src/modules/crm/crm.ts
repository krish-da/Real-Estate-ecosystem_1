import { TenantIsolationError } from "@/lib/listings";
import type { Client, ClientRequirement, CrmData, CrmTask, Lead, LeadActivity, LeadStage } from "./types";
/** Tenant isolation for CRM: every read/write is scoped by brokerId. */
export const clientsForBroker=(d:CrmData,b:string)=>d.clients.filter(c=>c.brokerId===b);
export const leadsForBroker=(d:CrmData,b:string)=>d.leads.filter(l=>l.brokerId===b);
export const getLeadForBroker=(d:CrmData,b:string,id:string)=>d.leads.find(l=>l.id===id&&l.brokerId===b);
export const getClientForBroker=(d:CrmData,b:string,id:string)=>d.clients.find(c=>c.id===id&&c.brokerId===b);
export const requirementsForClient=(d:CrmData,b:string,clientId:string)=>
  d.requirements.map((r,i)=>({r,i})).filter(x=>x.r.brokerId===b&&x.r.clientId===clientId)
    .sort((x,y)=>y.r.createdAt.localeCompare(x.r.createdAt)||y.i-x.i).map(x=>x.r);
export const currentRequirement=(d:CrmData,b:string,clientId:string)=>requirementsForClient(d,b,clientId)[0];
export const activitiesForLead=(d:CrmData,b:string,leadId:string)=>
  d.activities.filter(a=>a.brokerId===b&&a.leadId===leadId).sort((x,y)=>y.createdAt.localeCompare(x.createdAt));
export const tasksForBroker=(d:CrmData,b:string)=>d.tasks.filter(t=>t.brokerId===b)
  .sort((x,y)=>(x.status===y.status?x.dueDate.localeCompare(y.dueDate):x.status==="open"?-1:1));
function assertOwn<T extends {brokerId:string}>(row:T|undefined,brokerId:string,what:string):T{
  if(!row) throw new TenantIsolationError(`${what} not found`);
  if(row.brokerId!==brokerId) throw new TenantIsolationError(`Broker cannot access another broker's ${what}`);
  return row;
}
export function moveLeadStage(d:CrmData,brokerId:string,leadId:string,stage:LeadStage,now:string):CrmData{
  const lead=assertOwn(d.leads.find(l=>l.id===leadId),brokerId,"lead");
  return {...d,
    leads:d.leads.map(l=>l.id===leadId?{...l,stage,updatedAt:now,lastContactedAt:now}:l),
    activities:[...d.activities,{id:`act-${now}-${leadId}`,brokerId,leadId,kind:"stage_change",
      body:`Stage moved ${lead.stage.replace("_"," ")} → ${stage.replace("_"," ")}`,createdAt:now}]};
}
export function updateClient(d:CrmData,brokerId:string,clientId:string,patch:Partial<Client>):CrmData{
  assertOwn(d.clients.find(c=>c.id===clientId),brokerId,"client");
  return {...d,clients:d.clients.map(c=>c.id===clientId?{...c,...patch,id:c.id,brokerId:c.brokerId}:c)};
}
export function addRequirement(d:CrmData,brokerId:string,req:ClientRequirement):CrmData{
  assertOwn(d.clients.find(c=>c.id===req.clientId),brokerId,"client");
  if(req.brokerId!==brokerId) throw new TenantIsolationError("Requirement broker mismatch");
  return {...d,requirements:[...d.requirements,req]};
}
export function addActivity(d:CrmData,brokerId:string,act:LeadActivity):CrmData{
  assertOwn(d.leads.find(l=>l.id===act.leadId),brokerId,"lead");
  return {...d,activities:[...d.activities,{...act,brokerId}]};
}
export function addTask(d:CrmData,brokerId:string,task:CrmTask):CrmData{
  assertOwn(d.leads.find(l=>l.id===task.leadId),brokerId,"lead");
  return {...d,tasks:[...d.tasks,{...task,brokerId}]};
}
export function toggleTask(d:CrmData,brokerId:string,taskId:string):CrmData{
  assertOwn(d.tasks.find(t=>t.id===taskId),brokerId,"task");
  return {...d,tasks:d.tasks.map(t=>t.id===taskId?{...t,status:t.status==="open"?"done":"open"}:t)};
}
export interface LeadFilter { q?:string; stage?:LeadStage|"all"; source?:string; label?:string; }
