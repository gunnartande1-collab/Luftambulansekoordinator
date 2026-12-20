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
          Testversjon 4.1.1 Beta.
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

let session=null,ws=null,ready=false,local=false,baseline={},remote={},pending=null,locks={},timer=null,retry=null,focusKey=null,blocked=false,initial={},participants={},expires=0,expired=false,expiryTimer=null,expiryPrompt=false,closedReason='expired',ending=false,endTimer=null;
const storageKey='opsix-sar-411-beta-session';
const DAY=86400000;
const clone=x=>JSON.parse(JSON.stringify(x));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const form=()=>$('#missingHelicopterForm');
const adapter=()=>window.OpsixSAR;
function save(){try{if(session)sessionStorage.setItem(storageKey,JSON.stringify(session));else sessionStorage.removeItem(storageKey);}catch{}}
function status(t){const n=$('#sarSessionNotice');n.textContent=t;n.hidden=!t;}
function send(x){if(ws?.readyState===1){ws.send(JSON.stringify(x));return true;}return false;}
function show(active){$('#sarStartScreen').hidden=active;$('#sarCollaborationBar').hidden=!active;$('.app-shell').hidden=!active;}
function startStatus(t){const e=$('#sarStartStatus');e.textContent=t;e.hidden=!t;}
function controls(){
  const shared=!!session;
  $('#sarActionInformation').hidden=!shared;
  $('#sarParticipants').hidden=!shared;
  $('#sarLocalLabel').hidden=shared;
  $('#sarLocalLabel').textContent=expired?(closedReason==='ended'?'Avsluttet – lokal kopi':'Utløpt – lokal kopi'):'Lokal modus';
  $('#sarActionCode').textContent=session?.code?.replace(/(\d{3})(\d{3})/,'$1 $2')||'–';
  for(const r of ['LA1','LA2']){
    const e=$('#sarParticipant'+r),online=!!participants[r]&&ready&&!blocked;
    e.textContent=r+' ('+(session?.role===r?'Deg – ':'')+(online?'tilkoblet':'ikke tilkoblet')+')';
    e.classList.toggle('is-online',online);
  }
  $('#sarReconnect').hidden=!shared||ready||blocked;
  $('#sarResolve').hidden=!blocked;
  $('#sarLocalDraft').hidden=!blocked;
  $('#sarRecovery').hidden=!(blocked||(shared&&!ready));
  const endButton=$('#sarEndAction');
  endButton.hidden=shared&&session.role!=='LA1';
  endButton.disabled=ending||(!local&&!shared)||(shared&&(!ready||blocked||!!pending));

  for(const e of form().querySelectorAll('input,textarea,button')){
    const k=adapter().sharedKey(e);if(!k)continue;
    const other=shared&&locks[k]&&locks[k]!==session.role;
    const disabled=expired||ending||shared&&(!ready||blocked||!!other);
    e.classList.toggle('sar-remote-editing',!!other);
    if(e.matches('textarea,input:not([type=checkbox])'))e.readOnly=disabled;
    else e.disabled=disabled;
    e.title=other?locks[k]+' redigerer':'';
  }
  if(expired)status((closedReason==='ended'?'Aksjonen er avsluttet.':'Aksjonen er utløpt.')+' Lokal kopi er skrivebeskyttet. Kopier rapporten før du tømmer den.');
  else if(ending)status('Avslutter aksjonen. Venter på bekreftelse fra serveren …');
  else if(blocked)status('Konflikt – lokale endringer beholdt. Åpne innstillinger for å velge løsning.');
  else if(shared&&!ready)status('Frakoblet – redigering sperret. Tilkobling forsøkes automatisk.');
  else status('');
}
function armExpiry(deadline){
  expires=deadline;clearTimeout(expiryTimer);
  if(session){session.expires=deadline;save();}
  expiryTimer=setTimeout(expire,Math.max(0,deadline-Date.now()));
}
function expire(reason='expired'){
  if(expired||(!session&&!local))return;
  clearTimeout(expiryTimer);clearTimeout(retry);clearTimeout(timer);clearTimeout(endTimer);
  ending=false;closedReason=reason;
  const old=ws;ws=null;old?.close();
  session=null;save();ready=false;pending=null;blocked=false;local=true;expired=true;locks={};focusKey=null;
  controls();
  // Serveren avslutter samarbeidet ved 24 timer uavhengig av nettleserens valg.
  if(!expiryPrompt){expiryPrompt=true;setTimeout(()=>{
    if(!expired)return;
    const message=(closedReason==='ended'?'LA1 har avsluttet den delte aksjonen.':'Det har gått 24 timer. Samarbeidet er avsluttet.')+
      ' Vil du tømme skjemaet nå? Avbryt beholder rapporten som en skrivebeskyttet lokal kopi.';
    if(confirm(message))clear();
  },0);}
}
async function api(path,auth=true){const r=await fetch(SERVER+path,{method:'POST',headers:auth&&session?{Authorization:'Bearer '+session.token}:{},cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Serverfeil');return d;}
function clear(){for(const id of ['sarResolve','sarLocalDraft'])if($('#'+id))$('#'+id).hidden=true;clearTimeout(retry);clearTimeout(timer);clearTimeout(expiryTimer);clearTimeout(endTimer);ending=false;closedReason='expired';expired=false;expiryPrompt=false;expires=0;const old=ws;ws=null;old?.close();session=null;save();ready=false;blocked=false;pending=null;remote={};locks={};focusKey=null;participants={};local=false;adapter().reset();baseline=adapter().exportShared();controls();status('');show(false);}
function conflict(){blocked=true;ready=false;controls();$('#sarResolve').hidden=false;$('#sarLocalDraft').hidden=false;}
function apply(fields,force=false){const current=adapter().exportShared(),patch={};for(const [k,e] of Object.entries(fields)){const v=e.deleted?initial[k]:e.value;if(v===undefined)continue;if(!force&&!equal(current[k],baseline[k])){if(!equal(current[k],v)){conflict();continue;}}if(!equal(current[k],v))patch[k]=v;remote[k]=e;baseline[k]=clone(v);}if(Object.keys(patch).length)adapter().importShared(patch);controls();}
function flush(){clearTimeout(timer);if(session&&expires&&Date.now()>=expires){expire();return;}if(!session||!ready||blocked||pending||ending)return;const current=adapter().exportShared();const changes=Object.entries(current).filter(([k,v])=>!equal(v,baseline[k])).map(([key,value])=>({key,value,base:remote[key]?.revision||0}));if(!changes.length){controls();return;}const id=crypto.randomUUID();pending={id,changes};if(!send({type:'patch',id,changes})){pending=null;ready=false;}controls();}
function schedule(){if(session&&ready&&!blocked&&!ending){clearTimeout(timer);timer=setTimeout(flush,250);}}
function connect(){if(!session||blocked||expired)return;if(expires&&Date.now()>=expires){expire();return;}clearTimeout(retry);const old=ws;ws=null;old?.close();ready=false;locks={};controls();const socket=new WebSocket(SERVER.replace(/^https/,'wss')+'/api/'+session.code+'/connect?token='+encodeURIComponent(session.token));ws=socket;socket.onmessage=e=>{if(ws!==socket)return;let m;try{m=JSON.parse(e.data);}catch{return;}if(m.type==='snapshot'||m.type==='reset'){const current=adapter().exportShared();if(m.type==='reset'){pending=null;adapter().reset();baseline=adapter().exportShared();}else if(pending||Object.keys(current).some(k=>!equal(current[k],baseline[k]))){conflict();return;}session.role=m.role;armExpiry(m.expires);locks=m.locks||{};remote={};apply(m.fields,true);ready=true;controls();}else if(m.type==='patch'){if(pending?.id===m.id){const sent=pending;pending=null;const current=adapter().exportShared();const patch={};for(const [k,v] of Object.entries(m.fields)){const old=sent.changes.find(c=>c.key===k)?.value;remote[k]=v;baseline[k]=clone(v.value);if(equal(current[k],old)&&!equal(current[k],v.value))patch[k]=v.value;}if(Object.keys(patch).length)adapter().importShared(patch);flush();}else apply(m.fields);controls();}else if(m.type==='lock'){locks[m.key]=m.role;controls();}else if(m.type==='presence'){participants=m.participants;controls();}else if(m.type==='conflict'){conflict();}else if(m.type==='expired'){expire();}else if(m.type==='endRejected'){clearTimeout(endTimer);ending=false;controls();status(m.message||'Aksjonen kunne ikke avsluttes. Prøv på nytt.');}else if(m.type==='ended'){handleEnded();}else if(m.type==='removed'){clear();startStatus('Tilgangen er fjernet.');}};socket.onclose=e=>{if(ws!==socket)return;ready=false;
if(e.code===4004){handleEnded();return;}
if(ending){clearTimeout(endTimer);ending=false;conflict();status('Forbindelsen ble brutt under avslutning. Lokal rapport er beholdt. Kontroller aksjonsstatus før du tømmer.');return;}
controls();if(e.code===4003||(expires&&Date.now()>=expires)){expire();return;}if(e.code===4001||e.code===4002){conflict();return;}if(!blocked)retry=setTimeout(connect,2500);};socket.onerror=()=>{if(ws===socket)socket.close();};}
async function start(join){try{const code=$('#sarJoinCode').value.replace(/\s/g,'');if(join&&!/^\d{6}$/.test(code))return;$('#sarCreateAction').disabled=true;$('#sarJoinAction').disabled=true;$('#sarLocalMode').disabled=true;const d=await api(join?'/api/'+code+'/join':'/api/create',false);adapter().reset();baseline=adapter().exportShared();session={code:join?code:d.code,token:d.token,role:d.role,expires:d.expires};save();show(true);armExpiry(d.expires||Date.now()+DAY);connect();}catch(e){startStatus(e.message);}finally{$('#sarCreateAction').disabled=false;$('#sarLocalMode').disabled=false;$('#sarJoinAction').disabled=!/^\d{6}$/.test($('#sarJoinCode').value.replace(/\s/g,''));}}
function handleEnded(){
  clearTimeout(endTimer);
  if(session?.role==='LA1'&&ending){
    clear();startStatus('Aksjonen er avsluttet.');
  }else{
    expire('ended');
  }
}
function endAction(){
  if(ending||(!session&&!local))return;
  const message='Vil du tømme og avslutte savnet helikopter? Kontroller at siste rapport er kopiert inn i AMIS og dokumentasjonen er ferdig. Opplysningene slettes fra skjemaet.';
  if(!session){
    if(confirm(message))clear();
    return;
  }
  if(session.role!=='LA1'||!ready||blocked||pending)return;
  // No newer edits may be deleted behind the operator's back.
  if(!equal(adapter().exportShared(),baseline)){
    flush();status('Vent til endringene er synkronisert før avslutning.');return;
  }
  if(Object.values(locks).some(role=>role==='LA2')){
    status('LA2 redigerer skjemaet. Vent til redigeringen er ferdig.');return;
  }
  if(!confirm(message+' Dette avslutter også samarbeidet med LA2.'))return;
  if(!ready||blocked||pending||!equal(adapter().exportShared(),baseline)){
    flush();status('Skjemaet er endret. Kontroller rapporten før du avslutter.');return;
  }
  ending=true;controls();
  const revisions=Object.fromEntries(Object.entries(remote).map(([key,entry])=>[key,entry.revision]));
  if(!send({type:'end',revisions})){
    ending=false;conflict();status('Kunne ikke sende avslutning. Lokal rapport er beholdt.');return;
  }
  endTimer=setTimeout(()=>{
    if(!ending)return;
    ending=false;conflict();status('Ingen bekreftelse på avslutning fra serveren. Lokal rapport er beholdt.');
  },10000);
}
function init(){
  if(!adapter()||!form())return;
  initial=adapter().exportShared();baseline=clone(initial);
  const header=$('.sar-header');
  header.prepend(createCollaborationBar());
  const notice=document.createElement('div');notice.id='sarSessionNotice';notice.className='sar-session-notice';notice.setAttribute('role','status');notice.hidden=true;
  header.after(notice,createStartScreen());
  const recovery=$('#sarRecovery');
  for(const [id,t,fn] of [
    ['sarReconnect','Koble til igjen',connect],
    ['sarResolve','Forkast lokale endringer og hent server',()=>{if(!confirm('Forkaste lokale endringer?'))return;blocked=false;pending=null;adapter().reset();baseline=adapter().exportShared();connect();}],
    ['sarLocalDraft','Behold som lokal kopi',()=>{if(!confirm('Beholde skjemaet som lokal kopi uten synkronisering?'))return;const old=ws;ws=null;old?.close();session=null;save();pending=null;blocked=false;ready=false;local=true;locks={};controls();}]
  ]){const b=document.createElement('button');b.type='button';b.id=id;b.className='sar-small-button';b.hidden=true;b.textContent=t;b.onclick=fn;recovery.append(b);}
  $('#sarEndAction').onclick=endAction;
  $('#sarCreateAction').onclick=()=>start(false);
  $('#sarJoinAction').onclick=()=>start(true);
  $('#sarJoinCode').oninput=()=>{$('#sarJoinAction').disabled=!/^\d{6}$/.test($('#sarJoinCode').value.replace(/\s/g,''));};
  $('#sarJoinCode').onkeydown=e=>{if(e.key==='Enter'&&!$('#sarJoinAction').disabled)start(true);};
  $('#sarLocalMode').onclick=()=>{local=true;show(true);armExpiry(Date.now()+DAY);controls();};
  $('#sarCopyCode').onclick=async()=>{try{await navigator.clipboard.writeText(session.code);}catch{alert(session.code);}};
  form().addEventListener('focusin',e=>{
    const k=adapter().sharedKey(e.target);
    if(session&&ready&&k&&e.target.matches('input:not([type=checkbox]),textarea')&&!e.target.readOnly){
      focusKey=k;send({type:'lock',key:k});
    }
  });
  form().addEventListener('focusout',e=>{
    const k=adapter().sharedKey(e.target);
    const next=adapter().sharedKey(e.relatedTarget);
    if(k&&k===next)return;
    if(focusKey===k)focusKey=null;
    queueMicrotask(()=>{flush();if(k&&focusKey!==k)send({type:'unlock',key:k});});
  });
  for(const type of ['input','change','click'])document.addEventListener(type,e=>{
    if(adapter().sharedKey(e.target.closest?.('button,input,textarea')))queueMicrotask(schedule);
  });
  document.addEventListener('sar:changed',schedule);
  setInterval(()=>{if((session||local)&&!expired&&expires&&Date.now()>=expires){expire();return;}if(session&&ready&&!ending){send({type:'ping'});if(focusKey)send({type:'lock',key:focusKey});flush();}},5000);
  window.addEventListener('online',()=>{if(session&&!ready&&!blocked)connect();});
  window.addEventListener('beforeunload',e=>{if(expired||ending||session&&(pending||!equal(adapter().exportShared(),baseline))){e.preventDefault();e.returnValue='';}});
  show(false);
  try{const saved=JSON.parse(sessionStorage.getItem(storageKey)||'null');
    if(saved&&/^\d{6}$/.test(saved.code)&&saved.token&&saved.expires>Date.now()){
      session=saved;expires=saved.expires;show(true);armExpiry(expires);connect();
    }else{sessionStorage.removeItem(storageKey);}
  }catch{}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();