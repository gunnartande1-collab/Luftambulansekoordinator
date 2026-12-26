// Foreløpig modell av brukerens PHT–AMBU-tekst. Ikke klinisk/operativ godkjenning.
export const H = 3600000;
export const M = 60000;

export function beregn(vakt, now = Date.now()) {
  const start = vakt.start;
  const raw = [...vakt.log, ...(vakt.active ? [{...vakt.active, b: now}] : [])];
  const clockError = !Number.isFinite(now) || now < start ||
    vakt.log.some(e => !Number.isFinite(e.a) || !Number.isFinite(e.b) || e.b > now || e.a < start || e.b <= e.a) ||
    (vakt.active && (vakt.active.a < start || vakt.active.a > now));
  const sorted = raw.map(e=>({...e,a:Math.max(start,e.a),b:Math.min(now,e.b)}))
    .filter(e=>Number.isFinite(e.a)&&Number.isFinite(e.b)&&e.b>e.a).sort((a,b)=>a.a-b.a);
  const movement = raw.some(e=>e.kind==="Forflytning");
  const overlap = sorted.some((e,i)=>i>0 && e.a<sorted[i-1].b);
  const uncertain = Boolean(clockError || movement || overlap);
  const busy = [];
  for(const e of sorted) {
    const last=busy.at(-1);
    if(last && e.a<=last.b) last.b=Math.max(last.b,e.b);
    else busy.push({a:e.a,b:e.b});
  }
  const segments=[]; let cursor=start;
  for(const e of busy) {
    if(e.a>cursor) segments.push({a:cursor,b:e.a,free:true});
    segments.push({...e,free:false});
    cursor=Math.max(cursor,e.b);
  }
  if(now>cursor) segments.push({a:cursor,b:now,free:true});
  // A qualifying 2h interval ending at q.b is still fully inside the 14h
  // window until q.b+12h inclusive. No qualifying gap: first check at start+14h.
  let q=null, four=null, alert=null, dutySince=start;
  const threshold=()=>Math.max(start+14*H,q?q.b+12*H+1:0);
  const historyEvents=[];
  const trigger=(at,reason)=>{
    if(!alert){alert={at,reason};historyEvents.push({at,kind:"alert",reason});}
  };
  const restEvents=[];
  for(const p of segments) {
    if(p.free) {
      const duration=p.b-p.a;
      // Check previous deadline until immediately before the new gap qualifies.
      if(Math.min(p.b,p.a+2*H-1)>=threshold()) trigger(threshold(),"14-timersregelen");
      if(duration>=2*H) {
        q={...p};
        // A qualifying gap resets the active mission counter only if no
        // four-hour rest requirement is still outstanding.
        if(!alert){
          dutySince=p.b;
          historyEvents.push({at:p.a+2*H,kind:"reset"});
        }
      }
      if(duration>=4*H) {
        if(alert)historyEvents.push({at:p.a+4*H,kind:"rest-complete",reason:alert.reason});
        four={...p}; alert=null; dutySince=p.b;
      }
      restEvents.push({...p,duration,ongoing:!vakt.active&&p.b===now});
    } else {
      const limits=[];
      if(p.b>=threshold()) limits.push({at:threshold(),reason:"14-timersregelen"});
      // Strictly more than 8 hours, after a completed 4-hour gap.
      if(vakt.type==="48" && four && p.b-p.a>8*H) limits.push({at:p.a+8*H+1,reason:"48-timersregelen"});
      limits.sort((a,b)=>a.at-b.at);
      if(limits.length)trigger(limits[0].at,limits[0].reason);
    }
  }
  const latestEnd=Math.max(start,...vakt.log.map(e=>e.b));
  const currentRest=vakt.active?0:Math.max(0,now-latestEnd);
  const currentBusy=vakt.active?Math.max(0,now-(busy.at(-1)?.a??vakt.active.a)):0;
  const left=Math.max(start,now-14*H);
  const recent=segments.map(p=>({...p,a:Math.max(left,p.a),b:Math.min(now,p.b)})).filter(p=>p.b>p.a);
  const longest=Math.max(0,...recent.filter(p=>p.free).map(p=>p.b-p.a));
  const used=Math.max(0,now-(q?.b??start));
  // Active duty is cumulative mission time since the last qualifying reset,
  // excluding all gaps. Preserve the whole-shift total separately.
  const activeDuty=sorted.filter(e=>e.kind==="Oppdrag").reduce((sum,e)=>sum+Math.max(0,e.b-Math.max(dutySince,e.a)),0);
  const deadline=threshold();
  const remaining=alert?0:Math.max(0,deadline-now);
  const eightRemaining=vakt.type==="48"&&four?Math.max(0,8*H-currentBusy):null;
  const projection=alert?0:Math.min(remaining,eightRemaining??Infinity);
  const projectedAt=now+projection;
  return {uncertain,clockError,movement,overlap,segments,recent,restEvents,historyEvents,q,four,alert,deadline,
    used,activeDuty,dutySince,remaining,projection,projectedAt,eightRemaining,currentRest,currentBusy,longest,
    total:sorted.filter(e=>e.kind==="Oppdrag").reduce((s,e)=>s+e.b-e.a,0),
    freeTotal:restEvents.reduce((s,e)=>s+e.duration,0),
    count:raw.filter(e=>e.kind==="Oppdrag").length,
    restRemaining:alert?Math.max(0,4*H-currentRest):null};
}