// Private controller only. createClient must supply a fresh, isolated Supabase
// client on every attempt. Every protected RPC must also enforce its own ACL.
export function adminSession(createClient) {
  let generation = 0;
  let active = null;

  async function close(client) {
    if (!client) return true;
    try {
      const result = await client.auth.signOut({scope:'local'});
      return result?.error === null;
    } catch { return false; }
  }

  async function signOut() {
    generation++;
    const previous = active;
    active = null;
    return close(previous?.client);
  }

  async function permitted(client, id) {
    if (!id) return false;
    const identity = await client.auth.getUser();
    if (identity.error !== null || identity.data?.user?.id !== id) return false;
    const result = await client.rpc('is_tesoreria_admin');
    return result.error === null && result.data === true;
  }

  async function signIn(email, password) {
    const attempt = ++generation;
    const previous = active;
    active = null;
    if (!await close(previous?.client) || generation !== attempt) return false;
    if (typeof email !== 'string' || !email.trim() ||
        typeof password !== 'string' || !password) return false;
    let client;
    try {
      client = createClient({auth:{
        persistSession:false, autoRefreshToken:false, detectSessionInUrl:false
      }});
      const result = await client.auth.signInWithPassword({email:email.trim(),password});
      const id = result.data?.user?.id;
      if (result.error !== null || !result.data?.session?.access_token ||
          !await permitted(client,id) || generation !== attempt) return false;
      active = {client,id};
      return true;
    } catch { return false; }
    finally { if (client && active?.client !== client) await close(client); }
  }

  async function authorized() {
    const current = active;
    if (!current) return false;
    try {
      if (await permitted(current.client,current.id) && current === active) return true;
    } catch { /* A failed permission check invalidates local access. */ }
    if (current === active) await signOut();
    return false;
  }
  return Object.freeze({signIn,authorized,signOut});
}
