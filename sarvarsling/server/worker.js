import { DurableObject } from 'cloudflare:workers';

const VERSION='4.1.3-beta', DAY=86400000;

const origins=['https://gunnartande1-collab.github.io'];

const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});

const fail=(error,status=400)=>json({error},status);

const token=()=>crypto.randomUUID()+crypto.randomUUID();

const fields=new Set('healthTg BAPS sarTg resourceId registration callsign pilotName pilotPhone rescuerName rescuerPhone doctorName doctorPhone fromLocation toLocation plannedRoute departureTime etaTime observations'.split(' '));
const items=new Set('v1 v2 k1 k2 k3 k4 k5 k6 h1 h2 h3 h4 h5 h6 h7 d3 d4'.split(' '));
const str=x=>typeof x==='string'&&x.length<=12000;
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const answer=x=>x===null||x==='Ja'||x==='Nei';
function events(x,keys){
  return Array.isArray(x)&&x.length<=200&&new Set(x.map(e=>e?.id)).size===x.length&&x.every(e=>
    obj(e)&&typeof e.id==='string'&&/^[0-9a-f-]{36}$/i.test(e.id)&&keys.includes(e.key)&&
    str(e.title)&&str(e.note)&&typeof e.time==='string'&&Number.isFinite(Date.parse(e.time)));
}
function valid(k,v){
  if(k.startsWith('field:'))return fields.has(k.slice(6))&&str(v);
  if(k==='crew')return obj(v)&&(v.pob===null||Number.isInteger(v.pob)&&v.pob>=0&&v.pob<=30)&&
    Array.isArray(v.pax)&&v.pax.length<=30&&v.pax.every(r=>Array.isArray(r)&&r.length===2&&r.every(str));
  if(k==='criterion')return Array.isArray(v)&&v.length<=3&&new Set(v).size===v.length&&v.every(n=>[1,2,3].includes(n));
  if(k==='position')return obj(v)&&Object.keys(v).length===3&&['utmPosition','dmmPosition','placeName'].every(k=>str(v[k]));
  if(k==='talkgroups')return Array.isArray(v)&&v.length<=50&&v.every(str);
  if(k.startsWith('item:')){
    const id=k.slice(5);
    return items.has(id)&&obj(v)&&typeof v.checked==='boolean'&&(id==='k5'?answer(v.answer):v.answer===null)&&str(v.text)&&
      events(v.events,id==='k5'?['i:k5','answer:atcc']:['i:'+id]);
  }
  if(/^sub:k6:[0-3]$/.test(k))return obj(v)&&typeof v.checked==='boolean'&&str(v.text)&&events(v.events,['s:'+k.slice(4)]);
  if(k==='answer:elt'||k==='answer:tracking')return obj(v)&&answer(v.answer)&&str(v.text)&&events(v.events,[k]);
  return false;
}

export class SarSession extends DurableObject {

 constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.queue=Promise.resolve();this.locks=new Map();}

 serial(fn){const p=this.queue.then(fn);this.queue=p.catch(()=>{});return p;}

 send(ws,x){try{ws.send(JSON.stringify(x));}catch{}}

 broadcast(x){for(const ws of this.ctx.getWebSockets())this.send(ws,x);}

 activeLocks(){const now=Date.now();return Object.fromEntries([...this.locks].filter(([,l])=>l.until>now).map(([k,l])=>[k,l.role]));}

 role(s,t){return t&&t===s.owner?'LA1':t&&t===s.guest?'LA2':null;}

 presence(s){const roles=this.ctx.getWebSockets().map(w=>this.role(s,w.deserializeAttachment()?.token));this.broadcast({type:'presence',participants:{LA1:roles.includes('LA1'),LA2:roles.includes('LA2')}});}

 async fetch(req){return this.serial(async()=>{const u=new URL(req.url),p=u.pathname,now=Date.now();

 if(p==='/rate'){const r=await this.ctx.storage.get('rate')||{start:now,n:0};if(now-r.start>=60000){r.start=now;r.n=0;}r.n++;await this.ctx.storage.put('rate',r);await this.ctx.storage.setAlarm(now+120000);return json({allowed:r.n<=12});}

 let s=await this.ctx.storage.get('session');

 if(p==='/create'){if(s&&s.expires>now)return fail('Kode opptatt',409);for(const w of this.ctx.getWebSockets())w.close(4003,'Expired');this.locks.clear();s={version:VERSION,owner:token(),guest:null,expires:now+DAY,fields:{}};await this.ctx.storage.put('session',s);await this.ctx.storage.setAlarm(s.expires);return json({token:s.owner,role:'LA1',expires:s.expires,version:VERSION},201);}

 if(!s||s.expires<=now)return fail('Aksjon ikke tilgjengelig',404);if(s.version!==VERSION)return fail('Aksjonen er opprettet i en eldre versjon. Opprett en ny testaksjon.',409);

 if(p==='/join'){if(s.guest)return fail('Aksjon ikke tilgjengelig',409);s.guest=token();await this.ctx.storage.put('session',s);return json({token:s.guest,role:'LA2',expires:s.expires,version:VERSION});}

 const t=req.headers.get('Authorization')?.replace(/^Bearer /,'')||u.searchParams.get('token'),role=this.role(s,t);if(!role)return fail('Ingen tilgang',403);

 if(p==='/status')return json({role,expires:s.expires,version:VERSION});

 if(p==='/connect'){if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return fail('WebSocket kreves',426);for(const w of this.ctx.getWebSockets())if(w.deserializeAttachment()?.token===t){this.release(w);w.close(4002,'Replaced');}const pair=new WebSocketPair(),[client,server]=Object.values(pair);this.ctx.acceptWebSocket(server);const id=token();server.serializeAttachment({token:t,id});s.connections={...s.connections,[role]:id};await this.ctx.storage.put('session',s);this.send(server,{type:'snapshot',version:VERSION,fields:s.fields,role,expires:s.expires,locks:this.activeLocks()});this.presence(s);return new Response(null,{status:101,webSocket:client});}

 return fail('Ukjent handling',404);});}

 kick(t){if(!t)return;for(const w of this.ctx.getWebSockets())if(w.deserializeAttachment()?.token===t){this.release(w);this.send(w,{type:'removed'});w.close(4001,'Removed');}}

 release(w){const id=w.deserializeAttachment()?.id;for(const [k,l] of this.locks)if(l.id===id){this.locks.delete(k);this.broadcast({type:'lock',key:k,role:null});}}

 webSocketMessage(w,raw){return this.serial(async()=>{const s=await this.ctx.storage.get('session'),a=w.deserializeAttachment(),role=s&&this.role(s,a?.token);if(!role){w.close(4001,'Invalid session');return;}if(s.connections?.[role]!==a.id){w.close(4002,'Replaced');return;}if(s.expires<=Date.now()){this.send(w,{type:'expired'});w.close(4003,'Expired');return;}if(s.version!==VERSION){w.close(4001,'Version changed');return;}if(typeof raw!=='string'||raw.length>250000)return;let m;try{m=JSON.parse(raw);}catch{return;}const now=Date.now();for(const [k,l] of this.locks)if(l.until<=now){this.locks.delete(k);this.broadcast({type:'lock',key:k,role:null});}

 if(m.type==='ping'){this.send(w,{type:'pong',locks:this.activeLocks()});return;}if(m.type==='lock'||m.type==='unlock'){const k=m.key;if(typeof k!=='string'||k.length>80)return;const l=this.locks.get(k);if(m.type==='unlock'){if(l?.id===a.id){this.locks.delete(k);this.broadcast({type:'lock',key:k,role:null});}return;}if(l&&l.id!==a.id){this.send(w,{type:'lock',key:k,role:l.role});return;}if(this.locks.size>=100&&!l)return;this.locks.set(k,{id:a.id,role,until:now+15000});this.broadcast({type:'lock',key:k,role});return;}

 // Only LA1 may close the shared action. Compare the client's known
 // revisions and active editing locks before deleting any shared data.
 if(m.type==='end'){
   const rejectEnd=message=>this.send(w,{type:'endRejected',message});
   if(role!=='LA1')return rejectEnd('Bare LA1 kan avslutte aksjonen.');
   if(!m.revisions||typeof m.revisions!=='object'||Array.isArray(m.revisions))return rejectEnd('Ugyldig forespørsel.');
   const keys=Object.keys(s.fields);
   if(Object.keys(m.revisions).length!==keys.length||keys.some(k=>!Object.hasOwn(m.revisions,k)||m.revisions[k]!==s.fields[k].revision))
     return rejectEnd('Skjemaet er oppdatert av LA2. Kontroller siste rapport før avslutning.');
   if([...this.locks.values()].some(l=>l.role==='LA2'&&l.until>now))
     return rejectEnd('LA2 redigerer skjemaet. Vent til redigeringen er ferdig.');
   await this.ctx.storage.deleteAll();
   await this.ctx.storage.deleteAlarm();
   this.locks.clear();
   this.broadcast({type:'ended'});
   for(const client of this.ctx.getWebSockets())try{client.close(4004,'Ended');}catch{}
   return;
 }

 // One unit of work per patch. A stale or invalid edit does not block other keys.
 if(m.type!=='patch'||!Array.isArray(m.changes)||m.changes.length!==1||typeof m.id!=='string')return;
 const c=m.changes[0];
 if(!c||typeof c.key!=='string')return;
 const current=Object.hasOwn(s.fields,c.key)?s.fields[c.key]:null;
 const reject=reason=>this.send(w,{type:'patchRejected',id:m.id,key:c.key,reason,entry:current,locks:this.activeLocks()});
 if(!valid(c.key,c.value))return reject('invalid');
 if(c.base!==(current?.revision||0))return reject('revision');
 if(this.locks.has(c.key)&&this.locks.get(c.key).id!==a.id)return reject('locked');
 // Retain the time of recording, including offline edits. Existing event
 // IDs keep their original time; don't replace times with reconnect time.
 if(c.value?.events){
   const old=current?.value?.events||[];
   for(const e of c.value.events){
     const prior=old.find(x=>x.id===e.id&&x.key===e.key);
     if(prior)e.time=prior.time;
   }
 }
 const entry={value:c.value,revision:c.base+1};
 const updated={...s.fields,[c.key]:entry};
 if(JSON.stringify(updated).length>500000)return reject('limit');
 s.fields=updated;
 await this.ctx.storage.put('session',s);
 this.broadcast({type:'patch',id:m.id,fields:{[c.key]:entry},role});
 });}

 webSocketClose(w){return this.serial(async()=>{this.release(w);const s=await this.ctx.storage.get('session');if(s&&s.expires>Date.now())this.presence(s);});}

 webSocketError(w){return this.webSocketClose(w);}

 alarm(){return this.serial(async()=>{const s=await this.ctx.storage.get('session');if(s&&s.expires>Date.now()){await this.ctx.storage.setAlarm(s.expires);return;}this.broadcast({type:'expired'});for(const w of this.ctx.getWebSockets())w.close(4003,'Expired');this.locks.clear();await this.ctx.storage.deleteAll();});}

}

export default {async fetch(req,env){const u=new URL(req.url),origin=req.headers.get('Origin');if(u.pathname==='/health'){const r=json({service:'OPSIX Savnet helikopter',version:VERSION,status:'ok',durableObject:!!env.SAR_SESSIONS});if(origins.includes(origin)){r.headers.set('Access-Control-Allow-Origin',origin);r.headers.set('Vary','Origin');}return r;}if(!origins.includes(origin))return fail('Avvist',403);const cors=r=>{if(r.status===101)return r;const h=new Headers(r.headers);h.set('Access-Control-Allow-Origin',origin);h.set('Access-Control-Allow-Methods','POST, GET, OPTIONS');h.set('Access-Control-Allow-Headers','Authorization, Content-Type');h.set('Vary','Origin');return new Response(r.body,{status:r.status,headers:h});};if(req.method==='OPTIONS')return cors(new Response(null,{status:204}));const stub=n=>env.SAR_SESSIONS.get(env.SAR_SESSIONS.idFromName(n));try{const match=u.pathname.match(/^\/api\/(\d{6})\/(join|connect|status)$/);const create=u.pathname==='/api/create';if(!create&&!match)return cors(fail('Ukjent adresse',404));if(req.method!==(match?.[2]==='connect'?'GET':'POST'))return cors(fail('Ugyldig metode',405));if(create||match?.[2]==='join'){const ip=req.headers.get('CF-Connecting-IP')||'unknown';const r=await stub('rate:'+ip).fetch('https://session/rate');if(!(await r.json()).allowed)return cors(fail('For mange forsøk. Vent ett minutt.',429));}if(create){for(let i=0;i<12;i++){let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0];}while(n>=4294000000);const code=String(n%1000000).padStart(6,'0');const r=await stub(code).fetch('https://session/create',{method:'POST'});if(r.status===409)continue;return cors(json({...await r.json(),code},r.status));}return cors(fail('Prøv igjen',503));}const target=new URL('https://session/'+match[2]);target.search=u.search;return cors(await stub(match[1]).fetch(new Request(target,req)));}catch{return cors(fail('Serverfeil',500));}}};

