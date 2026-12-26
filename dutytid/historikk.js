// Periods are sorted by their end time, with event markers at exact timestamps.
export function buildHistory(vakt,calc,now,filter="all",includeRuleEvents=true){
  const rows=[];
  if(filter!=="rest"){
    for(const e of vakt.log) rows.push({kind:"mission",at:e.b,entry:e,ongoing:false});
    if(vakt.active)rows.push({kind:"mission",at:now,entry:{...vakt.active,b:now},ongoing:true});
  }
  if(filter!=="mission"){
    for(const p of calc.restEvents)rows.push({kind:"rest",at:p.b,period:p});
    if(includeRuleEvents&&!calc.uncertain)for(const e of calc.historyEvents)rows.push({kind:"event",at:e.at,event:e});
  }
  return rows.sort((a,b)=>b.at-a.at||Number(b.kind==="event")-Number(a.kind==="event"));
}