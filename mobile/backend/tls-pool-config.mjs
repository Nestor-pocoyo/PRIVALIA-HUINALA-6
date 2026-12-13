// Inject a reviewed pg Pool implementation; this module never logs credentials.
// The database must separately grant only the pilot role to the login.
export function createTlsPoolConfig({host,port=5432,user,password,database,ca,max=5,connectionTimeoutMillis=2000}={}){
 if(typeof host!=='string'||host.length>253||!(host==='localhost'||/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host))||
  !Number.isSafeInteger(port)||port<1||port>65535||typeof user!=='string'||!user||user.length>128||
  typeof password!=='string'||!password||typeof database!=='string'||!database||database.length>128||
  typeof ca!=='string'||!ca.includes('-----BEGIN CERTIFICATE-----')||!ca.includes('-----END CERTIFICATE-----')||
  !Number.isSafeInteger(max)||max<1||max>20||!Number.isSafeInteger(connectionTimeoutMillis)||connectionTimeoutMillis<100||connectionTimeoutMillis>10000)throw Error('INVALID_CONFIG');
 return {host,port,user,password,database,max,connectionTimeoutMillis,idleTimeoutMillis:10000,keepAlive:true,
  ssl:{ca,rejectUnauthorized:true,minVersion:'TLSv1.2'},options:'-c default_transaction_read_only=on',application_name:'sector6-pilot'};
}
