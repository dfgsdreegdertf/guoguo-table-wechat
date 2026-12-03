import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sealPush, sendPush, cleanSubscription} from '../push.mjs';

const bytes=value=>new Uint8Array(value);
const b64=value=>Buffer.from(value).toString('base64url');
const utf=value=>Buffer.from(value);
const derive=async(salt,ikm,info,len)=>{
  const key=await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);
  return crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},key,len*8);
};
const receiver=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
const receiverRaw=bytes(await crypto.subtle.exportKey('raw',receiver.publicKey));
const auth=crypto.getRandomValues(new Uint8Array(16));
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/example',p256dh:b64(receiverRaw),auth:b64(auth)};

test('rejects redirects-as-endpoints, insecure origins and unknown providers',()=>{
  for (const endpoint of ['https://fcm.googleapis.com.evil.test/fcm/send/example','http://fcm.googleapis.com/fcm/send/a','https://fcm.googleapis.com/something','https://fcm.googleapis.com@other.test/fcm/send/example']) {
    assert.equal(cleanSubscription({endpoint,keys:sub}),null);
  }
  assert.deepEqual(cleanSubscription({endpoint:sub.endpoint,keys:sub}),sub);
});

test('browser-side ECDH decrypts the encrypted push record',async()=>{
  const body=await sealPush(sub,{kind:'task'});
  const serverRaw=body.slice(21,86);
  const server=await crypto.subtle.importKey('raw',serverRaw,{name:'ECDH',namedCurve:'P-256'},false,[]);
  const shared=await crypto.subtle.deriveBits({name:'ECDH',public:server},receiver.privateKey,256);
  const joined=Buffer.concat([utf('WebPush: info\0'),receiverRaw,serverRaw]);
  const ikm=await derive(auth,shared,joined,32);
  const cek=await derive(body.slice(0,16),ikm,utf('Content-Encoding: aes128gcm\0'),16);
  const iv=await derive(body.slice(0,16),ikm,utf('Content-Encoding: nonce\0'),12);
  const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['decrypt']);
  const clear=Buffer.from(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,body.slice(86)));
  assert.deepEqual(JSON.parse(clear.subarray(0,-1)),{kind:'task'});
  assert.equal(clear.at(-1),2);
});

test('sends a valid VAPID signature to the allowlisted provider',async()=>{
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const env={
    TABLE_PUSH_PRIVATE_KEY:JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey)),
    TABLE_PUSH_PUBLIC_KEY:b64(await crypto.subtle.exportKey('raw',keys.publicKey))
  };
  const status=await sendPush(sub,env,'https://example.com','test',async(endpoint,request)=>{
    assert.equal(endpoint,sub.endpoint);
    assert.equal(request.redirect,'error');
    assert.equal(request.headers['Content-Encoding'],'aes128gcm');
    const value=request.headers.Authorization;
    const [,jwt]=value.match(/^vapid t=([^,]+), k=/);
    const [h,p,s]=jwt.split('.');
    assert.equal(JSON.parse(Buffer.from(p,'base64url')).aud,'https://fcm.googleapis.com');
    assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys.publicKey,Buffer.from(s,'base64url'),utf(h+'.'+p)),true);
    return new Response(null,{status:201});
  });
  assert.equal(status,201);
});
