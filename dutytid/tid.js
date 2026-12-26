export const VAKTTYPER=Object.freeze({
  "7.5":"7,5-timersvakt","12":"12-timersvakt","24":"24-timersvakt","48":"48-timersvakt"
});
export const typeLabel=t=>VAKTTYPER[t]||"Ukjent vakttype";
export const isVaktType=t=>Object.hasOwn(VAKTTYPER,t);
export const ruleSupported=t=>t==="24"||t==="48";
export const shiftEnd=v=>v.start+Number(v.type)*3600000;
export function parts(t) {
  const d=new Date(t),p=n=>String(n).padStart(2,"0");
  return {date:`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`,time:`${p(d.getHours())}:${p(d.getMinutes())}`};
}
export function parseParts(date,time) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return NaN;
  const timestamp=new Date(date+"T"+time+":00").getTime();
  if(!Number.isFinite(timestamp))return NaN;
  const check=parts(timestamp);
  return check.date===date&&check.time===time?timestamp:NaN;
}
export function keepExact(original,date,time) {
  if(Number.isFinite(original)){
    const p=parts(original);
    if(p.date===date&&p.time===time)return original;
  }
  return parseParts(date,time);
}
export function formatHuman(ms) {
  const n=Math.max(0,Math.floor(ms/60000)),hours=Math.floor(n/60),minutes=n%60;
  return `${hours} t ${minutes} min`;
}