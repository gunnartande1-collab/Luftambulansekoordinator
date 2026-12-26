// Device-local notifications while the page is executing; not a background push service.
export function createNotifier({storage,permission,show,now=()=>Date.now(),onError=()=>{}}){
  const sent=new Set(),pending=new Set(),retry=new Map();
  const key="opsix.dutytid.notified.v1";
  function previous(){
    try{const v=JSON.parse(storage.getItem(key)||"[]");return Array.isArray(v)?v:[];}catch{return [];}
  }
  async function notify(shift,calc,supported=true){
    if(!supported||!shift||calc.uncertain||!calc.alert||permission()!=="granted")return false;
    const id=shift.id+":"+calc.alert.at;
    if(sent.has(id)||pending.has(id)||previous().includes(id)||(retry.get(id)||0)>now())return false;
    pending.add(id);
    try{
      await show("OPSIX – Hviletidskrav utløst",{
        body:"Kontroller hviletidskravet og følg lokal prosedyre.",
        tag:"opsix-duty-"+id,
        icon:"./icons/icon-192.png",
        data:{kind:"duty-alert"}
      });
      sent.add(id);
      try{storage.setItem(key,JSON.stringify([...new Set([...previous(),id])].slice(-200)));}catch{}
      return true;
    }catch(e){retry.set(id,now()+60000);onError(e);return false;}
    finally{pending.delete(id);}
  }
  return {notify};
}