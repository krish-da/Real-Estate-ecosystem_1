import type { ClientRequirement, Lead } from "./types";
export interface LeadScore { score:number; label:"hot"|"warm"|"cold"; reasons:string[]; }
/** Rule-based, explainable scoring. No LLM. Every point has a visible reason. */
export function scoreLead(lead:Lead, req:ClientRequirement|undefined, now=new Date()): LeadScore {
  let score=0; const reasons:string[]=[];
  const add=(pts:number,why:string)=>{score+=pts;reasons.push(`+${pts} ${why}`);};
  if (req) {
    if (req.budgetMax>0) add(15,"Budget shared");
    if (req.areas.length) add(10,`Area clear (${req.areas.join(", ")})`);
    if (req.bhk) add(10,`${req.bhk} BHK clear`);
    if (req.timeline==="immediate") add(25,"Timeline: immediate");
    else if (req.timeline==="1_month") add(18,"Timeline: within 1 month");
    else if (req.timeline==="3_months") add(10,"Timeline: within 3 months");
    else if (req.timeline==="6_months") add(4,"Timeline: within 6 months");
    else reasons.push("+0 Just exploring");
    if (req.loanStatus==="pre_approved"||req.loanStatus==="cash_buyer") add(20,req.loanStatus==="cash_buyer"?"Cash buyer":"Loan pre-approved");
    else if (req.loanStatus==="applied") add(10,"Loan applied");
  } else reasons.push("+0 No requirement saved yet");
  const stagePts:Record<string,number>={new:0,contacted:5,qualified:10,visit_booked:15,negotiation:15,won:0,lost:0};
  if (stagePts[lead.stage]) add(stagePts[lead.stage],`Stage: ${lead.stage.replace("_"," ")}`);
  if (lead.lastContactedAt) {
    const days=(now.getTime()-new Date(lead.lastContactedAt).getTime())/86400000;
    if (days<=2) add(5,"Contacted in last 2 days");
    else if (days>14 && lead.stage!=="won" && lead.stage!=="lost") { score-=10; reasons.push("-10 No contact in 14+ days"); }
  }
  score=Math.max(0,Math.min(100,score));
  return { score, label: score>=65?"hot":score>=35?"warm":"cold", reasons };
}
