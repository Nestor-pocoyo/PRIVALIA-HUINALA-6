// Browser transport for an explicitly configured HTTPS pilot endpoint.
// No production address, credentials, default environment, storage or background session.
const TOKEN=/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const UUID='[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}';
const route=new RegExp('^/v1/resident/homes(?:/'+UUID+'/(?:publication|receipts(?:/'+UUID+'/pdf)?))?$');
export function createPilotTransport({apiOrigin,fetchImpl=globalThis.fetch}={}){
 let origin;try{const u=new URL(apiOrigin);if(u.protocol!=='https:'||u.origin!==apiOrigin||u.username||u.password)throw Error();origin=u.origin}catch{throw Error('INVALID_CONFIG')}
 if(typeof fetchImpl!=='function')throw Error('INVALID_CONFIG');
 return async(path,opts={})=>{
  const auth=opts.headers?.Authorization;
  if(typeof path!=='string'||!route.test(path)||opts.method!=='GET'||typeof auth!=='string'||auth.length>8199||!TOKEN.test(auth))throw Error('INVALID_REQUEST');
  return fetchImpl(origin+path,{method:'GET',headers:{Authorization:auth},credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});
 };
}
