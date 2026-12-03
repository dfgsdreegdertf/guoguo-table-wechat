const utf = value => new TextEncoder().encode(value);
const bytes = value => Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
const b64 = value => btoa(String.fromCharCode(...value)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const concat = (...chunks) => Uint8Array.from(chunks.flatMap(chunk=>[...chunk]));
const pushHosts = new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','push.services.mozilla.com']);
export function cleanSubscription(sub) {
  if (typeof sub?.endpoint!=='string' || sub.endpoint.length>2048) return null;
  let url;
  try { url = new URL(sub.endpoint); } catch { return null; }
  if (url.protocol!=='https:' || !pushHosts.has(url.hostname) || url.port || url.username || url.password || url.hash) return null;
  if (url.hostname==='fcm.googleapis.com' && !url.pathname.startsWith('/fcm/send/')) return null;
  const {p256dh,auth} = sub.keys || {};
  if (!/^[A-Za-z0-9_-]{87}$/.test(p256dh) || !/^[A-Za-z0-9_-]{22}$/.test(auth)) return null;
  if (bytes(p256dh)[0]!==4) return null;
  return {endpoint:url.href, p256dh, auth};
}

const hkdf = async (salt, ikm, info, length) => {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},key,length*8));
};
export async function sealPush(sub, payload) {
  const receiver = bytes(sub.p256dh);
  const receiverKey = await crypto.subtle.importKey('raw',receiver,{name:'ECDH',namedCurve:'P-256'},false,[]);
  const server = await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw',server.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:receiverKey},server.privateKey,256));
  const ikm = await hkdf(bytes(sub.auth),shared,concat(utf('WebPush: info\0'),receiver,publicKey),32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt,ikm,utf('Content-Encoding: aes128gcm\0'),16);
  const iv = await hkdf(salt,ikm,utf('Content-Encoding: nonce\0'),12);
  const cipher = await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
  const plaintext = concat(utf(JSON.stringify(payload)),new Uint8Array([2]));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},cipher,plaintext));
  return concat(salt,new Uint8Array([0,0,16,0,publicKey.length]),publicKey,encrypted);
}
export async function sendPush(sub, env, origin, kind, transport = fetch) {
  const safe = cleanSubscription({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}});
  if (!safe) return 400;
  const key = await crypto.subtle.importKey('jwk',JSON.parse(env.TABLE_PUSH_PRIVATE_KEY),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const message = b64(utf(JSON.stringify({typ:'JWT',alg:'ES256'})))+'.'+b64(utf(JSON.stringify({
    aud:new URL(safe.endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:origin
  })));
  const signature = new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,utf(message)));
  const response = await transport(safe.endpoint,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
    headers:{Authorization:'vapid t='+message+'.'+b64(signature)+', k='+env.TABLE_PUSH_PUBLIC_KEY,
      'Content-Type':'application/octet-stream','Content-Encoding':'aes128gcm',TTL:'3600'},
    body:await sealPush(safe,{kind})
  });
  return response.status;
}
