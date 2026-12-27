export type LeadStage = "new"|"contacted"|"qualified"|"visit_booked"|"negotiation"|"won"|"lost";
export const LEAD_STAGES: {id:LeadStage;label:string}[] = [
  {id:"new",label:"New"},{id:"contacted",label:"Contacted"},{id:"qualified",label:"Qualified"},
  {id:"visit_booked",label:"Visit booked"},{id:"negotiation",label:"Negotiation"},
  {id:"won",label:"Won"},{id:"lost",label:"Lost"}];
export type LeadSource = "whatsapp"|"ads"|"portal"|"website"|"manual";
export type Timeline = "immediate"|"1_month"|"3_months"|"6_months"|"just_exploring";
export type LoanStatus = "pre_approved"|"applied"|"not_started"|"cash_buyer"|"unknown";
export interface Client { id:string; brokerId:string; name:string; phone:string; email:string; notes:string; createdAt:string; }
export interface ClientRequirement {
  id:string; brokerId:string; clientId:string; leadId:string|null;
  type:"buy"|"rent"; budgetMin:number; budgetMax:number; areas:string[];
  bhk:number|null; furnishing:"any"|"unfurnished"|"semi"|"fully";
  timeline:Timeline; loanStatus:LoanStatus; notes:string; createdAt:string;
}
export interface Lead {
  id:string; brokerId:string; clientId:string; source:LeadSource; stage:LeadStage;
  notes:string; createdAt:string; updatedAt:string; lastContactedAt:string|null;
}
export interface LeadActivity { id:string; brokerId:string; leadId:string; kind:"note"|"stage_change"|"call"|"message"|"system"; body:string; createdAt:string; }
export interface CrmTask { id:string; brokerId:string; leadId:string; title:string; dueDate:string; status:"open"|"done"; createdAt:string; }
export interface CrmData { clients:Client[]; leads:Lead[]; requirements:ClientRequirement[]; activities:LeadActivity[]; tasks:CrmTask[]; }
export type RequirementInput = Omit<ClientRequirement,"id"|"brokerId"|"createdAt">;
