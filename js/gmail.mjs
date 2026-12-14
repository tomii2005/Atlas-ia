// Public OAuth web client ID only. No account data or tokens in configuration.
const clientId='424229589537-ufg5er77k9g0m79qup10oan9vikbs47i.apps.googleusercontent.com';
const scope='https://www.googleapis.com/auth/gmail.readonly';
const base='https://gmail.googleapis.com/gmail/v1/users/me/messages';
export const gmailEnabled=/^[0-9]+-[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(clientId);

export function loadIdentity(signal){
 if(!gmailEnabled)throw Error('disabled');
 if(window.google?.accounts?.oauth2)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  signal?.addEventListener('abort',()=>{script.remove();reject(Error('timeout'))},{once:true});
  script.src='https://accounts.google.com/gsi/client';
  script.referrerPolicy='no-referrer';
  script.onload=()=>window.google?.accounts?.oauth2?resolve():reject(Error('identity'));
  script.onerror=()=>reject(Error('identity'));
  document.head.append(script);
 });
}

// Invoke synchronously from a click after the identity library has loaded.
export function authorize(signal){
 if(!gmailEnabled||signal.aborted)throw Error('disabled');
 return new Promise((resolve,reject)=>{
  const fail=error=>reject(Error(['popup_closed','popup_failed_to_open'].includes(error?.type)?error.type:'authorization'));
  signal.addEventListener('abort',fail,{once:true});
  const auth=window.google.accounts.oauth2;
  auth.initTokenClient({client_id:clientId,scope,prompt:"select_account",include_granted_scopes:false,
   callback:result=>{
    if(result?.error==='access_denied')return reject(Error('denied'));
    if(signal.aborted||result?.error||!result||!result.access_token||!auth.hasGrantedAllScopes(result,scope))return fail();
    const ttl=Number(result.expires_in);
    if(!Number.isFinite(ttl)||ttl<=30)return fail();
    resolve({token:result.access_token,expires:Date.now()+1000*(Math.min(3600,ttl)-30)});
   },error_callback:fail}).requestAccessToken();
 });
}

// One bounded, user-initiated read. Never follow redirects with credentials.
export async function readInbox(token,signal,limit,consume,request=fetch){
 if(!token||!Number.isInteger(limit)||limit<1||limit>20)throw Error('invalid');
 async function get(suffix){
  if(signal.aborted)throw Error('cancelled');
  const response=await request(base+suffix,{method:'GET',headers:{Authorization:'Bearer '+token},
   signal,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
  if(response.status===401)throw Error('expired');
  if(!response.ok)throw Error('unavailable');
  return response.json();
 }
 const result=await get('?labelIds=INBOX&q=newer_than%3A1d&maxResults='+limit+'&fields=messages(id)');
 let skipped=0;
 for(const {id} of (result.messages||[]).slice(0,limit)){
  if(signal.aborted)throw Error('cancelled');
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id)){skipped++;continue}
  try{
   const meta=await get('/'+id+'?format=metadata&fields=sizeEstimate');
   if(!Number.isSafeInteger(meta.sizeEstimate)||meta.sizeEstimate<1||meta.sizeEstimate>2097152)throw Error('size');
   const {raw}=await get('/'+id+'?format=raw&fields=raw');
   if(signal.aborted||typeof raw!=='string'||raw.length>2796204)throw Error('size');
   const data=atob(raw.replace(/-/g,'+').replace(/_/g,'/'));
   consume(Uint8Array.from(data,c=>c.charCodeAt(0)),id);
  }catch(error){if(error.message==='expired')throw error;if(signal.aborted)throw Error('cancelled');skipped++}
 }
 return skipped;
}
