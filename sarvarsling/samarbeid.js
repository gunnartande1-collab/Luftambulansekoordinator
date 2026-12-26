(() => {
'use strict';
const SERVER='https://opsix-sar-savnet-helikopter.gunnartande1.workers.dev';
const $=s=>document.querySelector(s);
  function createStartScreen() {

    const screen = document.createElement("section");

    screen.id = "sarStartScreen";
    screen.className = "sar-start-screen";

    screen.innerHTML = `
      <div class="sar-start-card">

        <h2>Start aksjon</h2>

        <p class="sar-start-description">
          Velg hvordan du ønsker å arbeide.
        </p>

        <button
          type="button"
          id="sarCreateAction"
          class="sar-start-button sar-create-button"
        >
          Opprett aksjon
        </button>

        <div class="sar-start-divider"></div>

        <label for="sarJoinCode">
          Aksjonskode
        </label>

        <input
          id="sarJoinCode"
          type="text"
          placeholder="Oppgi aksjonskode"
          autocomplete="off"
          spellcheck="false"
          maxlength="7" inputmode="numeric" pattern="[0-9 ]*"
        >

        <button
          type="button"
          id="sarJoinAction"
          class="sar-start-button sar-join-button"
          disabled
        >
          Bli med i aksjon
        </button>

        <div class="sar-start-divider"></div>

        <button
          type="button"
          id="sarLocalMode"
          class="sar-start-button sar-local-button"
        >
          Arbeid lokalt uten samarbeid
        </button>

        <p class="sar-start-info">
          Testversjon 4.1.10 Beta.
          Kun fiktive opplysninger.
          Ikke godkjent for operativ bruk.
        </p>

        <p
          id="sarStartStatus"
          class="sar-start-status"
          role="status"
          hidden
        ></p>

      </div>
    `;

    return screen;
  }

  /* ============================================================
     SAMARBEIDSLINJE
     ============================================================ */

  function createCollaborationBar() {
    const bar=document.createElement("section");
    bar.id="sarCollaborationBar";
    bar.className="sar-collaboration-bar";
    bar.hidden=true;
    bar.innerHTML=`
      <div id="sarParticipants" class="sar-participants" hidden>
        <span id="sarParticipantLA1" class="sar-participant">LA1</span>
        <span id="sarParticipantLA2" class="sar-participant">LA2</span>
      </div>
      <div id="sarActionInformation" class="sar-action-information" hidden>
        <button type="button" id="sarCopyCode" class="sar-code-button" title="Kopier aksjonskode" aria-label="Kopier aksjonskode">
          <span>Aksjonskode:</span> <strong id="sarActionCode">–</strong>
        </button>
      </div>
      <span id="sarLocalLabel" hidden>Lokal modus</span>
    `;
    return bar;
  }

const VERSION='4.1.3-beta', DAY=86400000, storageKey='opsix-sar-413-beta-session';
const clone=x=>JSON.parse(JSON.stringify(x));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const form=()=>$('#missingHelicopterForm');
const adapter=()=>window.OpsixSAR;
let session=null,ws=null,ready=false,hydrated=false,local=false,baseline={},remote={},initial={};
let pending=null,locks={},participants={},conflicts=new Map(),invalid=new Map();
let timer=null,retry=null,expiryTimer=null,endTimer=null,focusKey=null;
let expires=0,expired=false,expiryPrompt=false,closedReason='expired',ending=false;
let stopped='',connecting=false,generation=0,lastMessage=0,retryDelay=1000;
let conflictSignature='';
function save(){try{if(session)sessionStorage.setItem(storageKey,JSON.stringify(session));else sessionStorage.removeItem(storageKey);}catch{}}
function status(t){const n=$('#sarSessionNotice');if(n.textContent!==t)n.textContent=t;n.dataset.empty=String(!t);}
function startStatus(t){const n=$('#sarStartStatus');n.textContent=t;n.hidden=!t;}
function show(active){$('#sarStartScreen').hidden=active;$('#sarCollaborationBar').hidden=!active;$('.app-shell').hidden=!active;$('#sarSessionNotice').hidden=!active;}
function send(x){
  try{if(ws?.readyState===1){ws.send(JSON.stringify(x));return true;}}catch{}
  return false;
}
function changes(current=adapter().exportShared()){return Object.keys(current).filter(k=>!equal(current[k],baseline[k]));}
function otherLock(k){return ready&&locks[k]&&locks[k]!==session?.role;}
function hasIssues(){return conflicts.size>0||invalid.size>0;}
function dirty(){return !!pending||hasIssues()||changes().length>0;}
function pretty(v){
  if(typeof v==='string')return v||'(tomt)';
  if(v===null)return '(ikke valgt)';
  if(Array.isArray(v))return v.join(' / ')||'(ingen valgt)';
  if(v&&'utmPosition' in v)return 'UTM: '+v.utmPosition+'\nGrader/minutter: '+v.dmmPosition+'\nStedsnavn: '+v.placeName;
  if(v&&'pob' in v)return 'POB: '+(v.pob??'ikke valgt')+'\n'+v.pax.map((p,i)=>'PAX '+(i+1)+': '+p.join(' - ')).join('\n');
  if(v&&Array.isArray(v.events)){
    const lines=[];
    if('checked' in v)lines.push(v.checked?'Avhuket':'Ikke avhuket');
    if('answer' in v&&v.answer!==null)lines.push('Svar: '+v.answer);
    if(v.text)lines.push(v.text);
    for(const e of v.events)lines.push(new Date(e.time).toLocaleTimeString('nb-NO',{hour:'2-digit',minute:'2-digit'})+' - '+e.title+(e.note?' - '+e.note:''));
    return lines.join('\n')||'(ingen registrering)';
  }
  return JSON.stringify(v,null,2);
}
function renderConflicts(){
  const panel=$('#sarConflictList');
  if(!panel)return;
  const current=adapter().exportShared();
  const signature=JSON.stringify([...conflicts.keys(),...invalid.keys()].map(k=>[k,baseline[k],current[k],invalid.get(k)?.reason]));
  if(signature===conflictSignature)return;
  conflictSignature=signature;
  panel.replaceChildren();
  for(const [key] of conflicts){
    const box=document.createElement('details');box.className='sar-conflict-item';
    const title=document.createElement('summary');title.textContent=adapter().sharedLabel(key);
    const localLabel=document.createElement('strong');localLabel.textContent='Din verdi';
    const mine=document.createElement('pre');mine.textContent=pretty(current[key]);
    const serverLabel=document.createElement('strong');serverLabel.textContent='Siste serververdi';
    const theirs=document.createElement('pre');theirs.textContent=pretty(baseline[key]);
    const useServer=document.createElement('button');useServer.type='button';useServer.className='sar-small-button';useServer.textContent='Bruk serververdi';
    useServer.onclick=()=>{
      if(!ready||!conflicts.has(key))return;
      if(!confirm('Erstatt bare dette feltets lokale innhold med siste serververdi?'))return;
      adapter().importShared({[key]:clone(baseline[key])});conflicts.delete(key);controls();flush();
    };
    const keep=document.createElement('button');keep.type='button';keep.className='sar-small-button';keep.textContent='Behold min verdi';
    keep.onclick=()=>{
      if(!ready||!conflicts.has(key)||otherLock(key))return;
      if(!confirm('Overskrive bare dette feltets serververdi med din lokale verdi? Kontroller begge versjonene først.'))return;
      conflicts.delete(key);controls();flush();
    };
    box.append(title,localLabel,mine,serverLabel,theirs,useServer,keep);panel.append(box);
  }
  for(const [key,issue] of invalid){
    const p=document.createElement('p');
    p.textContent=adapter().sharedLabel(key)+': '+(issue.reason==='limit'?'Serverens lagringsgrense er nådd.':'Serveren avviste formatet eller lengden.')+' Endre feltet; lokal verdi er beholdt.';
    panel.append(p);
  }
}
function controls(){
  const shared=!!session;
  $('#sarActionInformation').hidden=!shared;
  $('#sarParticipants').hidden=!shared;
  $('#sarLocalLabel').hidden=shared;
  $('#sarLocalLabel').textContent=expired?(closedReason==='ended'?'Avsluttet – lokal kopi':'Utløpt – lokal kopi'):'Lokal modus';
  $('#sarActionCode').textContent=session?.code?.replace(/(\d{3})(\d{3})/,'$1 $2')||'–';
  for(const r of ['LA1','LA2']){
    const el=$('#sarParticipant'+r),online=ready&&(r===session?.role||!!participants[r]);
    el.textContent=r+' ('+(session?.role===r?'Deg – ':'')+(online?'tilkoblet':'ikke tilkoblet')+')';
    el.classList.toggle('is-online',online);
  }
  $('#sarReconnect').hidden=!shared||ready||ending;
  $('#sarLocalDraft').hidden=!shared||(!stopped&&ready&&!hasIssues());
  $('#sarRecovery').hidden=!(shared&&(!ready||hasIssues()||stopped));
  $('#sarConflictList').hidden=!hasIssues();
  renderConflicts();
  const end=$('#sarEndAction');
  end.hidden=shared&&session.role!=='LA1';
  end.disabled=ending||(!shared&&!local)||shared&&(!ready||dirty());
  for(const e of form().querySelectorAll('input,textarea,button')){
    const key=adapter().sharedKey(e);if(!key)continue;
    const other=!!otherLock(key), conflict=conflicts.has(key);
    const disabled=expired||ending||(shared&&(!hydrated||other||conflict));
    e.classList.toggle('sar-remote-editing',other);
    e.classList.toggle('sar-field-conflict',conflict||invalid.has(key));
    if(e.matches('textarea,input:not([type=checkbox])'))e.readOnly=disabled;
    else e.disabled=disabled;
    e.title=conflict?'Konflikt i dette feltet – se innstillinger':other?locks[key]+' redigerer':'';
  }
  if(expired)status((closedReason==='ended'?'Aksjonen er avsluttet.':'Aksjonen er utløpt.')+' Lokal kopi er skrivebeskyttet. Kopier rapporten før tømming.');
  else if(ending)status('Avslutter aksjonen – venter på serverbekreftelse.');
  else if(stopped)status(stopped+' Lokale opplysninger er beholdt.');
  else if(shared&&!hydrated)status('Henter aksjonen – vent på første synkronisering.');
  else if(shared&&!ready)status('Frakoblet – du kan fortsette lokalt. Endringer venter på synkronisering. Ikke lukk siden.');
  else if(shared&&hasIssues())status('Konflikt eller avvist verdi i '+(conflicts.size+invalid.size)+' felt. Se tannhjulet. Øvrige felt kan fortsatt brukes.');
  else if(shared&&pending&&Date.now()-pending.at>1000)status('Synkroniserer endringer …');
  else status('');
}
function cancelConnection(){
  generation++;connecting=false;ready=false;
  clearTimeout(retry);clearTimeout(timer);
  const old=ws;ws=null;try{old?.close();}catch{}
}
function clear(){
  cancelConnection();clearTimeout(expiryTimer);clearTimeout(endTimer);
  session=null;save();hydrated=false;local=false;pending=null;locks={};participants={};
  conflicts.clear();invalid.clear();focusKey=null;expires=0;expired=false;expiryPrompt=false;
  ending=false;stopped='';closedReason='expired';remote={};retryDelay=1000;
  adapter().reset();baseline=adapter().exportShared();controls();status('');show(false);
}
function armExpiry(deadline){
  expires=deadline;clearTimeout(expiryTimer);
  if(session){session.expires=deadline;save();}
  expiryTimer=setTimeout(()=>expire(),Math.max(0,deadline-Date.now()));
}
function expire(reason='expired'){
  if(expired||(!session&&!local))return;
  cancelConnection();clearTimeout(expiryTimer);clearTimeout(endTimer);
  closedReason=reason;ending=false;session=null;save();pending=null;local=true;expired=true;
  locks={};focusKey=null;participants={};conflicts.clear();invalid.clear();stopped='';
  controls();
  if(!expiryPrompt){expiryPrompt=true;setTimeout(()=>{
    if(!expired)return;
    const msg=reason==='ended'?'LA1 har avsluttet den delte aksjonen.':'Det har gått 24 timer. Samarbeidet er avsluttet.';
    if(confirm(msg+' Vil du tømme skjemaet nå? Avbryt beholder rapporten som skrivebeskyttet lokal kopi.'))clear();
  },0);}
}
async function api(path,auth=true,method='POST'){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
  try{
    const r=await fetch(SERVER+path,{method,headers:auth&&session?{Authorization:'Bearer '+session.token}:{},cache:'no-store',signal:controller.signal});
    let d;try{d=await r.json();}catch{d={};}
    if(!r.ok)throw Object.assign(new Error(d.error||'Serverfeil'),{status:r.status});
    return d;
  }finally{clearTimeout(timeout);}
}
// Merge each unit independently. Reconnect is not a conflict: a local edit
// is safe when the server has not changed that unit since our last snapshot.
// If the server saved an in-flight edit before its ACK was lost, recognize
// the saved value, advance its revision and keep any newer local edit.
function merge(fields,{snapshot=false,sent=null,ack=false}={}){
  const current=adapter().exportShared(),patch={};
  const keys=snapshot?new Set([...Object.keys(initial),...Object.keys(fields)]):new Set(Object.keys(fields));
  for(const key of keys){
    if(!Object.hasOwn(initial,key))continue;
    const entry=fields[key]||null;
    const v=entry?entry.value:initial[key];
    const before=baseline[key],mine=current[key];
    const sentHere=sent?.key===key;
    const accepted=sentHere&&(ack||equal(v,sent.value));
    if(!hydrated||equal(mine,before)||equal(mine,v)||(accepted&&equal(mine,sent.value))){
      if(!equal(mine,v))patch[key]=clone(v);
      conflicts.delete(key);invalid.delete(key);
    }else if(accepted){
      // Newer local keystrokes after the acknowledged write.
      conflicts.delete(key);
    }else if(!equal(v,before)){
      conflicts.set(key,true);
    }
    if(entry)remote[key]=entry;else delete remote[key];
    baseline[key]=clone(v);
  }
  if(Object.keys(patch).length)adapter().importShared(patch);
}
function flush(){
  clearTimeout(timer);
  if(!session||!ready||ending||pending||stopped)return;
  if(Date.now()>=expires){expire();return;}
  const current=adapter().exportShared();
  for(const [k,v] of invalid)if(!equal(current[k],v.value))invalid.delete(k);
  // Refuse oversize units locally, rather than triggering a silent server
  // timeout and reconnect loop. Other pending units may still synchronize.
  for(const key of changes(current)){
    if(conflicts.has(key)||invalid.has(key)||otherLock(key))continue;
    const value=clone(current[key]),base=remote[key]?.revision||0,id=crypto.randomUUID();
    const message={type:'patch',id,changes:[{key,value,base}]};
    if(JSON.stringify(message).length>240000){invalid.set(key,{value,reason:'limit'});continue;}
    pending={id,key,value,base,at:Date.now()};
    if(!send(message))reconnectSoon();
    break;
  }
  controls();
}
function schedule(){
  if(!session||expired||ending)return;
  clearTimeout(timer);
  timer=setTimeout(()=>{if(ready)flush();else controls();},200);
}
function syncFocus(){
  const active=document.activeElement;
  const candidate=document.visibilityState==='visible'&&document.hasFocus()&&active?.matches('input:not([type=checkbox]),textarea')&&!active.readOnly?adapter().sharedKey(active):null;
  const next=ready&&candidate&&!otherLock(candidate)?candidate:null;
  if(focusKey&&focusKey!==next)send({type:'unlock',key:focusKey});
  focusKey=next;
  if(next)send({type:'lock',key:next});
}
function reconnectSoon(){
  if(!session||expired||stopped||ending)return;
  cancelConnection();locks={};focusKey=null;
  controls();
  const delay=retryDelay;retryDelay=Math.min(5000,retryDelay*2);
  retry=setTimeout(()=>connect(),delay);
}
function stopConnection(message){
  cancelConnection();locks={};focusKey=null;stopped=message;
  if(ending){ending=false;clearTimeout(endTimer);}
  controls();
}
function handleMessage(m){
  if(m.type==='snapshot'){
    if(m.version!==VERSION){stopConnection('Ulike versjoner av nettside og Worker.');return;}
    session.role=m.role;armExpiry(m.expires);locks=m.locks||{};
    const sent=pending;pending=null;
    merge(m.fields,{snapshot:true,sent});hydrated=true;ready=true;connecting=false;retryDelay=1000;
    controls();syncFocus();flush();
  }else if(m.type==='patch'){
    const own=pending?.id===m.id?pending:null;
    if(own)pending=null;
    merge(m.fields,{sent:own,ack:!!own});
    controls();flush();
  }else if(m.type==='patchRejected'){
    if(pending?.id!==m.id)return;
    const failed=pending;pending=null;locks=m.locks||locks;
    merge({[m.key]:m.entry});
    if(m.reason==='invalid'||m.reason==='limit'){
      invalid.set(failed.key,{value:failed.value,reason:m.reason});
    }
    controls();flush();
  }else if(m.type==='lock'){locks[m.key]=m.role;controls();if(!m.role)flush();}
  else if(m.type==='pong'){locks=m.locks||{};controls();flush();}
  else if(m.type==='presence'){participants=m.participants;controls();}
  else if(m.type==='expired')expire();
  else if(m.type==='endRejected'){clearTimeout(endTimer);ending=false;controls();status(m.message||'Aksjonen kunne ikke avsluttes.');}
  else if(m.type==='ended')handleEnded();
  else if(m.type==='removed')stopConnection('Tilgangen til aksjonen er fjernet.');
}
async function connect(manual=false){
  if(!session||expired||ending||connecting)return;
  if(stopped&&!manual)return;
  if(Date.now()>=expires){expire();return;}
  cancelConnection();stopped='';locks={};focusKey=null;connecting=true;controls();
  const gen=generation;
  try{
    // Authenticate first so a deleted/expired action or mixed version cannot
    // cause an endless WebSocket reconnect loop.
    const d=await api('/api/'+session.code+'/status');
    if(gen!==generation)return;
    if(d.version!==VERSION)throw Object.assign(new Error('Nettsiden og Worker har ulike versjoner.'),{status:409});
    armExpiry(d.expires);
    const socket=new WebSocket(SERVER.replace(/^https/,'wss')+'/api/'+session.code+'/connect?token='+encodeURIComponent(session.token));
    ws=socket;lastMessage=Date.now();
    socket.onmessage=e=>{
      if(ws!==socket)return;
      lastMessage=Date.now();
      let m;try{m=JSON.parse(e.data);}catch{return;}
      handleMessage(m);
    };
    socket.onclose=e=>{
      if(ws!==socket)return;
      if(e.code===4004){handleEnded();return;}
      if(e.code===4003||Date.now()>=expires){expire();return;}
      if(ending){stopConnection('Forbindelsen brutt under avslutning. Kontroller aksjonen før tømming.');return;}
      if(e.code===4002){stopConnection('Aksjonen er åpnet i en annen fane med samme LA-rolle. Lukk den andre fanen før du kobler til igjen.');return;}
      if(e.code===4001){stopConnection('Tilgangen eller versjonen er ikke lenger gyldig.');return;}
      reconnectSoon();
    };
    socket.onerror=()=>{if(ws===socket){try{socket.close();}catch{} }};
  }catch(e){
    if(gen!==generation)return;
    if([403,404,409].includes(e.status)){stopConnection(e.message+' Start en ny testaksjon hvis den ikke finnes.');return;}
    reconnectSoon();
  }
}
async function start(join){
  try{
    const code=$('#sarJoinCode').value.replace(/\s/g,'');
    if(join&&!/^\d{6}$/.test(code))return;
    for(const id of ['sarCreateAction','sarJoinAction','sarLocalMode'])$('#'+id).disabled=true;
    const health=await api('/health',false,'GET');
    if(health.version!==VERSION||!health.durableObject)throw Error('Worker og nettside må oppdateres til '+VERSION+' før samarbeid.');
    const d=await api(join?'/api/'+code+'/join':'/api/create',false);
    if(d.version!==VERSION)throw Error('Feil serverversjon.');
    adapter().reset();initial=adapter().exportShared();baseline=clone(initial);
    session={code:join?code:d.code,token:d.token,role:d.role,expires:d.expires};
    remote={};pending=null;hydrated=false;local=false;show(true);armExpiry(d.expires);connect();
  }catch(e){startStatus(e.message||'Klarte ikke å opprette eller koble til aksjonen.');}
  finally{
    $('#sarCreateAction').disabled=false;$('#sarLocalMode').disabled=false;
    $('#sarJoinAction').disabled=!/^\d{6}$/.test($('#sarJoinCode').value.replace(/\s/g,''));
  }
}
function handleEnded(){
  clearTimeout(endTimer);
  if(ending&&session?.role==='LA1'){clear();startStatus('Aksjonen er avsluttet.');}
  else expire('ended');
}
function endAction(){
  if(ending||(!session&&!local))return;
  const message='Vil du avslutte savnet helikopter? Skjemaet tømmes etter bekreftet avslutning. Kontroller at siste rapport er kopiert til AMIS og dokumentasjonen er ferdig.';
  if(!session){if(confirm(message))clear();return;}
  if(session.role!=='LA1'||!ready||dirty()){flush();return;}
  if(Object.values(locks).some(r=>r==='LA2')){status('LA2 redigerer. Vent til redigeringen er ferdig.');return;}
  if(!confirm(message+' Avklar med LA2 at ingen endringer venter på synkronisering. Dette avslutter også samarbeidet.'))return;
  if(!ready||dirty()){flush();return;}
  ending=true;controls();
  if(!send({type:'end',revisions:Object.fromEntries(Object.entries(remote).map(([k,e])=>[k,e.revision]))})){
    stopConnection('Kunne ikke sende avslutningen.');return;
  }
  endTimer=setTimeout(()=>{if(ending)stopConnection('Ingen bekreftelse på avslutning. Kontroller aksjonsstatus før tømming.');},10000);
}
function init(){
  if(!adapter()||!form())return;
  initial=adapter().exportShared();baseline=clone(initial);
  const header=$('.sar-header');header.prepend(createCollaborationBar());
  const notice=document.createElement('div');notice.id='sarSessionNotice';notice.className='sar-session-notice';notice.setAttribute('role','status');notice.hidden=true;
  header.after(notice,createStartScreen());
  const recovery=$('#sarRecovery');
  for(const [id,label,fn] of [
    ['sarReconnect','Koble til igjen',()=>{if(!ready){cancelConnection();connect(true);}}],
    ['sarLocalDraft','Behold som lokal kopi',()=>{if(!confirm('Forlat samarbeidet på denne skjermen? Lokale endringer synkroniseres ikke etterpå.'))return;
      cancelConnection();session=null;save();pending=null;local=true;locks={};focusKey=null;conflicts.clear();invalid.clear();stopped='';controls();}]
  ]){const b=document.createElement('button');b.type='button';b.id=id;b.className='sar-small-button';b.hidden=true;b.textContent=label;b.onclick=fn;recovery.append(b);}
  const list=document.createElement('div');list.id='sarConflictList';list.hidden=true;recovery.append(list);
  $('#sarEndAction').onclick=endAction;
  $('#sarCreateAction').onclick=()=>start(false);
  $('#sarJoinAction').onclick=()=>start(true);
  $('#sarJoinCode').oninput=()=>{$('#sarJoinAction').disabled=!/^\d{6}$/.test($('#sarJoinCode').value.replace(/\s/g,''));};
  $('#sarJoinCode').onkeydown=e=>{if(e.key==='Enter'&&!$('#sarJoinAction').disabled)start(true);};
  $('#sarLocalMode').onclick=()=>{local=true;show(true);armExpiry(Date.now()+DAY);controls();};
  $('#sarCopyCode').onclick=async()=>{try{await navigator.clipboard.writeText(session.code);}catch{alert(session.code);}};
  form().addEventListener('focusin',()=>queueMicrotask(syncFocus));
  form().addEventListener('focusout',()=>queueMicrotask(()=>{flush();syncFocus();}));
  for(const type of ['input','change','click'])document.addEventListener(type,e=>{
    if(adapter().sharedKey(e.target.closest?.('button,input,textarea')))queueMicrotask(schedule);
  });
  document.addEventListener('sar:changed',schedule);
  window.addEventListener('blur',()=>{if(focusKey)send({type:'unlock',key:focusKey});focusKey=null;flush();});
  window.addEventListener('focus',()=>{if(session&&!ready&&!stopped&&!connecting)connect();else syncFocus();});
  document.addEventListener('visibilitychange',()=>{syncFocus();if(document.visibilityState==='visible'&&session&&!ready&&!stopped&&!connecting)connect();});
  setInterval(()=>{
    if((session||local)&&!expired&&expires&&Date.now()>=expires){expire();return;}
    if(!session||stopped||ending)return;
    if(ws&&(Date.now()-lastMessage>18000||ready&&pending&&Date.now()-pending.at>10000)){reconnectSoon();return;}
    if(ready){if(!send({type:'ping'})){reconnectSoon();return;}syncFocus();flush();}
  },5000);
  window.addEventListener('offline',()=>{if(session&&!stopped)reconnectSoon();});
  window.addEventListener('online',()=>{if(session&&!ready&&!stopped&&!connecting)connect();});
  window.addEventListener('beforeunload',e=>{if(expired||ending||session&&dirty()){e.preventDefault();e.returnValue='';}});
  show(false);
  try{
    const saved=JSON.parse(sessionStorage.getItem(storageKey)||'null');
    if(saved&&/^\d{6}$/.test(saved.code)&&saved.token&&saved.expires>Date.now()){
      session=saved;show(true);armExpiry(saved.expires);connect();
    }else sessionStorage.removeItem(storageKey);
  }catch{}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();