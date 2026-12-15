// Only a dedicated native entry may supply the deployment configuration.
// Never mount on the public demonstration or fall back to synthetic data.
const mounted=new WeakSet();
export async function startResidentShell(root,config,{resident,recovery,mount}){
 if(!root?.ownerDocument||root.childNodes.length||mounted.has(root))throw Error('PRIVATE_ROOT_REQUIRED');
 mounted.add(root);
 let account,reset,ui,closing;
 function close(){
  if(!closing)closing=Promise.resolve().then(async()=>{
   const results=await Promise.allSettled([
    async()=>ui?.dispose(),async()=>account?.close(),async()=>reset?.close()
   ].map(clean=>clean()));
   root.replaceChildren();
   mounted.delete(root);
   if(results.some(r=>r.status==='rejected'))throw Error('PRIVATE_CLOSE_UNCONFIRMED');
  });
  return closing;
 }
 try{
  account=resident(config);
  reset=await recovery(config);
  if(root.childNodes.length)throw Error('PRIVATE_ROOT_REQUIRED');
  ui=mount(root,{session:account.session,recovery:reset.recovery,year:config.year,managedRuntime:true});
  return Object.freeze({close});
 }catch{
  await close();
  throw Error('PRIVATE_ACCESS_UNAVAILABLE');
 }
}
