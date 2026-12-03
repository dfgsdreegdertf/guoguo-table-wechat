const button=document.querySelector('#push-toggle');
const test=document.querySelector('#push-test');
const status=document.querySelector('#push-status');
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
const standalone=matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;
const readyMessage='允许后，关掉网页也能收新订单或跑腿提醒。';
const keyBytes=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));

let sub, registration, publicKey, enabled=false;
const writeStatus=message=>{status.textContent=message;};
async function api(body) {
  const response=await fetch('/api/push',body ? {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)} : {cache:'no-store'});
  const value=await response.json();
  if (!response.ok) throw new Error(value.message || '提醒暂不可用');
  return value;
}
function showState() {
  button.textContent=enabled ? '关闭本机提醒' : '开启本机提醒';
  test.hidden=!enabled;
}
async function init() {
  if (ios && !standalone) return;
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    writeStatus('这个浏览器不支持网页推送，可试试手机自带浏览器或 Chrome。');
    return;
  }
  try {
    ({publicKey}=await api());
    await navigator.serviceWorker.register('/sw.js');
    registration=await navigator.serviceWorker.ready;
    sub=await registration.pushManager.getSubscription();
    enabled=Boolean(sub && localStorage.getItem('gg-push-enabled')==='yes');
    showState();
    writeStatus(enabled ? '本机提醒已开启。可以发条测试提醒。' : readyMessage);
    button.disabled=false;
  } catch (error) { writeStatus(error.message || '提醒暂不可用'); }
}
button.addEventListener('click',async()=>{
  if (button.disabled) return;
  button.disabled=true;
  test.disabled=true;
  try {
    if (enabled && sub) {
      await api({action:'disable',subscription:sub.toJSON()});
      enabled=false;
      localStorage.removeItem('gg-push-enabled');
      try { await sub.unsubscribe(); } catch {}
      sub=null;
      writeStatus('已关闭本机提醒。');
    } else {
      if (Notification.permission==='denied') throw new Error('通知已被拦截，请在浏览器或手机设置里允许后重试。');
      if (!sub) sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(publicKey)});
      await api({action:'enable',subscription:sub.toJSON()});
      enabled=true;
      localStorage.setItem('gg-push-enabled','yes');
      writeStatus('已开启本机提醒。可以发条测试提醒。');
    }
  } catch (error) { writeStatus(error.name==='NotAllowedError' ? '还没获得通知权限。' : error.message); }
  finally { showState();button.disabled=false;test.disabled=false; }
});
test.addEventListener('click',async()=>{
  if (test.disabled || !sub) return;
  test.disabled=true;
  try {
    await api({action:'test',subscription:sub.toJSON()});
    writeStatus('推送服务已接收测试请求，请查看系统通知。');
  } catch (error) { writeStatus(error.message); }
  finally { test.disabled=false; }
});
const kitchen=document.querySelector('#kitchen');
let initialized=false;
function watchKitchen() {
  if (!kitchen.hidden && !initialized) { initialized=true;void init(); }
}
new MutationObserver(watchKitchen).observe(kitchen,{attributes:true,attributeFilter:['hidden']});
watchKitchen();
