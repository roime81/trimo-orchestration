export async function api(action,fields={}){
 const res=await fetch('/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,...fields})});
 const data=await res.json();if(!res.ok)throw new Error(data.error||'Request failed');return data;
}
export async function loadWorkspace(){const r=await fetch('/api',{cache:'no-store'});if(!r.ok)throw new Error('Unable to load workspace');return r.json()}
