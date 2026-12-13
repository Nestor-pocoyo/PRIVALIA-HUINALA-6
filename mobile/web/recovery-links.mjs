// Bind only to a separately configured recovery Auth client and a verified HTTPS
// universal/app link. The caller must register the domain with Android and iOS.
export function createRecoveryLinkHandler({auth,recovery,redirectUrl}={}){
 if(typeof auth?.exchangeCodeForSession!=='function'||typeof auth?.signOut!=='function'||typeof recovery?.state!=='function')throw Error('INVALID_CONFIG');
 let expected;
 try{expected=new URL(redirectUrl);if(expected.protocol!=='https:'||expected.username||expected.password||expected.search||expected.hash)throw Error()}catch{throw Error('INVALID_CONFIG')}
 let busy=false,completed=false;
 return Object.freeze({async handle(input){
  if(busy||completed)throw Error('RECOVERY_UNAVAILABLE');
  let url;
  try{url=new URL(input)}catch{throw Error('INVALID_RECOVERY_LINK')}
  if(url.origin!==expected.origin||url.pathname!==expected.pathname||url.username||url.password||url.hash||[...url.searchParams.keys()].length!==1||!url.searchParams.has('code'))throw Error('INVALID_RECOVERY_LINK');
  const code=url.searchParams.get('code');
  if(typeof code!=='string'||!/^[A-Za-z0-9_-]{1,1024}$/.test(code))throw Error('INVALID_RECOVERY_LINK');
  busy=true;
  try{
   const result=await auth.exchangeCodeForSession(code);
   if(result?.error||result?.data?.redirectType!=='recovery'||recovery.state().status!=='recovery_ready')throw Error('RECOVERY_UNAVAILABLE');
   completed=true;return {accepted:true};
  }catch{try{await auth.signOut({scope:'local'})}catch{}throw Error('RECOVERY_UNAVAILABLE')}finally{busy=false}
 }});
}

// Inject Capacitor App in the native shell. Register before reading the launch
// URL so that cold and warm opens cannot both exchange the same code.
export async function attachRecoveryLinks({app,handler,onComplete=()=>{},onError=()=>{}}={}){
 if(typeof app?.addListener!=='function'||typeof app?.getLaunchUrl!=='function'||typeof handler?.handle!=='function'||typeof onComplete!=='function'||typeof onError!=='function')throw Error('INVALID_CONFIG');
 let closed=false,busy=false,done=false,listener,pending=null;
 async function handle(url){
  if(closed||busy||done||typeof url!=='string')return;
  busy=true;
  try{await handler.handle(url);done=true;if(!closed)try{onComplete()}catch{}}
  catch{if(!closed)try{onError('RECOVERY_UNAVAILABLE')}catch{}}
  finally{busy=false}
 }
 function schedule(url){if(closed||busy||done||typeof url!=='string')return;pending=handle(url)}
 try{
  listener=await app.addListener('appUrlOpen',event=>{schedule(event?.url)});
  if(typeof listener?.remove!=='function')throw Error('INVALID_CONFIG');
  const launch=await app.getLaunchUrl();schedule(launch?.url);
 }catch{closed=true;try{await listener?.remove?.()}catch{}if(pending)await pending;throw Error('RECOVERY_UNAVAILABLE')}
 return Object.freeze({async close(){if(!closed){closed=true;let failed=false;try{await listener.remove()}catch{failed=true}if(pending)await pending;if(failed)throw Error('RECOVERY_UNAVAILABLE')}}});
}
