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
          Testversjon 4.0.0 Beta.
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

    const bar = document.createElement("section");

    bar.id = "sarCollaborationBar";
    bar.className = "sar-collaboration-bar";
    bar.hidden = true;

    bar.innerHTML = `
      <div class="sar-connection">

        <span
          id="sarConnectionDot"
          class="sar-connection-dot"
        ></span>

        <span
          id="sarConnectionStatus"
          role="status"
        >
          Lokal modus
        </span>

      </div>

      <div
        id="sarActionInformation"
        class="sar-action-information"
        hidden
      >

        <span>Aksjonskode:</span>

        <strong id="sarActionCode">–</strong>

        <button
          type="button"
          id="sarCopyCode"
          class="sar-small-button"
        >
          Kopier kode
        </button>

      </div>

      <div
        id="sarParticipants"
        class="sar-participants"
        hidden
      >

        <span
          id="sarParticipantLA1"
          class="sar-participant"
        >
          LA1
        </span>

        <span
          id="sarParticipantLA2"
          class="sar-participant"
        >
          LA2
        </span>

      </div>

      <div class="sar-collaboration-actions">

        <button
          type="button"
          id="sarReconnect"
          class="sar-small-button"
          hidden
        >
          Koble til igjen
        </button>

        <button
          type="button"
          id="sarLeaveAction"
          class="sar-small-button"
        >
          Tilbake
        </button>

      </div>
    `;

    return bar;
  }

  /* ============================================================
     VISNING
     ============================================================ */


let session=null,ws=null,ready=false,local=false,baseline={},remote={},pending=null,locks={},timer=null,retry=null,focusKey=null,blocked=false,initial={},participants={},expires=0;
const storageKey='opsix-sar-beta-session';
const clone=x=>JSON.parse(JSON.stringify(x));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const form=()=>$('#missingHelicopterForm');
const adapter=()=>window.OpsixSAR;
function save(){try{if(session)sessionStorage.setItem(storageKey,JSON.stringify(session));else sessionStorage.removeItem(storageKey);}catch{}}
function status(t){$('#sarConnectionStatus').textContent=t;}
function send(x){if(ws?.readyState===1){ws.send(JSON.stringify(x));return true;}return false;}
function show(active){$('#sarStartScreen').hidden=active;$('#sarCollaborationBar').hidden=!active;$('.app-shell').hidden=!active;}
function startStatus(t){const e=$('#sarStartStatus');e.textContent=t;e.hidden=!t;}
function controls(){const shared=!!session;$('#sarActionInformation').hidden=!shared;$('#sarParticipants').hidden=!shared;$('#sarActionCode').textContent=session?.code?.replace(/(\d{3})(\d{3})/,'$1 $2')||'–';$('#sarReconnect').hidden=!shared||ready;$('#sarConnectionDot').className='sar-connection-dot '+(local?'is-local':ready&&!blocked?'is-connected':'is-disconnected');for(const r of ['LA1','LA2']){const e=$('#sarParticipant'+r);e.textContent=r+(session?.role===r?' (deg)':'');e.classList.toggle('is-online',!!participants[r]&&ready);}for(const e of document.querySelectorAll('[data-owner-action]'))e.hidden=!shared||session.role!=='LA1';$('#resetButton').disabled=shared&&(!ready||blocked||!!pending||session.role!=='LA1');$('#sarLeaveAction').textContent=local?'Tilbake':'Forlat aksjon';for(const e of form().querySelectorAll('input,textarea,button')){const k=adapter().sharedKey(e);if(!k)continue;const other=shared&&locks[k]&&locks[k]!==session.role;const disabled=shared&&(!ready||blocked||!!other);e.classList.toggle('sar-remote-editing',!!other);if(e.matches('textarea,input:not([type=checkbox])'))e.readOnly=disabled;else e.disabled=disabled;e.title=other?locks[k]+' redigerer':'';}if(local)status('Lokal modus – ikke synkronisert');else if(blocked)status('Konflikt – lokale endringer beholdt');else if(!ready)status('Frakoblet – redigering sperret');else if(pending)status('Lagrer …');else status('Tilkoblet som '+session.role+' – '+(expires?'utløper '+new Date(expires).toLocaleString('nb-NO'):'testmodus'));}
async function api(path,auth=true){const r=await fetch(SERVER+path,{method:'POST',headers:auth&&session?{Authorization:'Bearer '+session.token}:{},cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Serverfeil');return d;}
function clear(){for(const id of ['sarResolve','sarLocalDraft'])if($('#'+id))$('#'+id).hidden=true;clearTimeout(retry);clearTimeout(timer);const old=ws;ws=null;old?.close();session=null;save();ready=false;blocked=false;pending=null;remote={};locks={};focusKey=null;participants={};local=false;adapter().reset();baseline=adapter().exportShared();show(false);}
function conflict(){blocked=true;ready=false;controls();$('#sarResolve').hidden=false;$('#sarLocalDraft').hidden=false;}
function apply(fields,force=false){const current=adapter().exportShared(),patch={};for(const [k,e] of Object.entries(fields)){const v=e.deleted?initial[k]:e.value;if(v===undefined)continue;if(!force&&!equal(current[k],baseline[k])){if(!equal(current[k],v)){conflict();continue;}}if(!equal(current[k],v))patch[k]=v;remote[k]=e;baseline[k]=clone(v);}if(Object.keys(patch).length)adapter().importShared(patch);}
function flush(){clearTimeout(timer);if(!session||!ready||blocked||pending)return;const current=adapter().exportShared();const changes=Object.entries(current).filter(([k,v])=>!equal(v,baseline[k])).map(([key,value])=>({key,value,base:remote[key]?.revision||0}));if(!changes.length){controls();return;}const id=crypto.randomUUID();pending={id,changes};if(!send({type:'patch',id,changes})){pending=null;ready=false;}controls();}
function schedule(){if(session&&ready&&!blocked){clearTimeout(timer);timer=setTimeout(flush,250);}}
function connect(){if(!session||blocked)return;clearTimeout(retry);const old=ws;ws=null;old?.close();ready=false;locks={};controls();const socket=new WebSocket(SERVER.replace(/^https/,'wss')+'/api/'+session.code+'/connect?token='+encodeURIComponent(session.token));ws=socket;socket.onmessage=e=>{if(ws!==socket)return;let m;try{m=JSON.parse(e.data);}catch{return;}if(m.type==='snapshot'||m.type==='reset'){const current=adapter().exportShared();if(m.type==='reset'){pending=null;adapter().reset();baseline=adapter().exportShared();}else if(pending||Object.keys(current).some(k=>!equal(current[k],baseline[k]))){conflict();return;}session.role=m.role;save();expires=m.expires;locks={};remote={};apply(m.fields,true);ready=true;controls();}else if(m.type==='patch'){if(pending?.id===m.id){const sent=pending;pending=null;const current=adapter().exportShared();const patch={};for(const [k,v] of Object.entries(m.fields)){const old=sent.changes.find(c=>c.key===k)?.value;remote[k]=v;baseline[k]=clone(v.value);if(equal(current[k],old)&&!equal(current[k],v.value))patch[k]=v.value;}if(Object.keys(patch).length)adapter().importShared(patch);flush();}else apply(m.fields);controls();}else if(m.type==='lock'){locks[m.key]=m.role;controls();}else if(m.type==='presence'){participants=m.participants;controls();}else if(m.type==='conflict'){conflict();}else if(['ended','removed'].includes(m.type)){clear();startStatus('Aksjonen er avsluttet eller tilgangen fjernet.');}};socket.onclose=e=>{if(ws!==socket)return;ready=false;controls();if(e.code===4001||e.code===4002){conflict();return;}if(!blocked)retry=setTimeout(connect,2500);};socket.onerror=()=>{if(ws===socket)socket.close();};}
async function start(join){try{const code=$('#sarJoinCode').value.replace(/\s/g,'');if(join&&!/^\d{6}$/.test(code))return;$('#sarCreateAction').disabled=true;$('#sarJoinAction').disabled=true;const d=await api(join?'/api/'+code+'/join':'/api/create',false);adapter().reset();baseline=adapter().exportShared();session={code:join?code:d.code,token:d.token,role:d.role};save();show(true);connect();}catch(e){startStatus(e.message);}finally{$('#sarCreateAction').disabled=false;$('#sarJoinAction').disabled=!/^\d{6}$/.test($('#sarJoinCode').value.replace(/\s/g,''));}}
async function action(a){if(!session||!ready||blocked||pending)return;flush();if(pending){alert('Vent til endringene er lagret.');return;}if(!confirm({reset:'Tømme hele det delte skjemaet?',end:'Avslutte aksjonen og slette aktive data? Kontroller at nødvendig dokumentasjon er overført til AMIS.',remove:'Fjerne LA2?',transfer:'Overføre eierskap til LA2?',extend:'Forlenge aksjonen med 24 timer?'}[a]||'Fortsette?'))return;try{await api('/api/'+session.code+'/'+a);if(a==='end'&&session)clear();}catch(e){alert(e.message);}}
function init(){if(!adapter()||!form())return;initial=adapter().exportShared();baseline=clone(initial);const header=$('.sar-header');header.after(createStartScreen(),createCollaborationBar());const actions=$('.sar-collaboration-actions');for(const [a,t] of [['reset','Tøm skjema'],['end','Avslutt aksjon'],['remove','Fjern LA2'],['transfer','Overfør eierskap'],['extend','Forleng 24 t']]){const b=document.createElement('button');b.type='button';b.className='sar-small-button';b.dataset.ownerAction=a;b.textContent=t;b.onclick=()=>action(a);actions.append(b);}for(const [id,t,fn] of [['sarResolve','Forkast lokale endringer og hent server',()=>{if(!confirm('Forkaste lokale endringer?'))return;blocked=false;pending=null;adapter().reset();baseline=adapter().exportShared();$('#sarResolve').hidden=true;$('#sarLocalDraft').hidden=true;connect();}],['sarLocalDraft','Behold som lokal kopi',()=>{if(!confirm('Avslutte lokal tilkobling og beholde skjemaet uten synkronisering?'))return;const old=ws;ws=null;old?.close();session=null;save();pending=null;blocked=false;ready=false;local=true;locks={};$('#sarResolve').hidden=true;$('#sarLocalDraft').hidden=true;controls();}]]){const b=document.createElement('button');b.type='button';b.id=id;b.className='sar-small-button';b.hidden=true;b.textContent=t;b.onclick=fn;actions.append(b);}
$('#sarCreateAction').onclick=()=>start(false);$('#sarJoinAction').onclick=()=>start(true);$('#sarJoinCode').oninput=()=>{$('#sarJoinAction').disabled=!/^\d{6}$/.test($('#sarJoinCode').value.replace(/\s/g,''));};$('#sarJoinCode').onkeydown=e=>{if(e.key==='Enter'&&!$('#sarJoinAction').disabled)start(true);};$('#sarLocalMode').onclick=()=>{local=true;show(true);controls();};$('#sarCopyCode').onclick=async()=>{try{await navigator.clipboard.writeText(session.code);}catch{alert(session.code);}};$('#sarReconnect').onclick=connect;$('#sarLeaveAction').onclick=async()=>{if(local){if(confirm('Tømme lokal kopi og gå tilbake?'))clear();return;}if(!session)return;if(session.role==='LA1'){alert('Overfør eierskap eller avslutt aksjonen.');return;}if(confirm('Forlate aksjonen?'))try{await api('/api/'+session.code+'/leave');clear();}catch(e){alert(e.message);}};
$('#resetButton').addEventListener('click',e=>{if(session){e.preventDefault();e.stopImmediatePropagation();action('reset');}},true);
form().addEventListener('focusin',e=>{const k=adapter().sharedKey(e.target);if(session&&ready&&k&&e.target.matches('input:not([type=checkbox]),textarea')){focusKey=k;send({type:'lock',key:k});}});form().addEventListener('focusout',()=>{const k=focusKey;focusKey=null;queueMicrotask(()=>{flush();if(k)send({type:'unlock',key:k});});});for(const type of ['input','change','click'])document.addEventListener(type,e=>{if(adapter().sharedKey(e.target.closest?.('button,input,textarea')))queueMicrotask(schedule);});setInterval(()=>{if(session&&ready){send({type:'ping'});if(focusKey)send({type:'lock',key:focusKey});flush();}},5000);window.addEventListener('online',()=>{if(session&&!ready&&!blocked)connect();});window.addEventListener('beforeunload',e=>{if(session&&(pending||!equal(adapter().exportShared(),baseline))){e.preventDefault();e.returnValue='';}});show(false);try{const s=JSON.parse(sessionStorage.getItem(storageKey)||'null');if(s&&/^\d{6}$/.test(s.code)&&s.token){session=s;show(true);connect();}}catch{}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
