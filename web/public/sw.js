self.addEventListener('install', event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push', event=>{
  let kind;
  try { kind=event.data?.json()?.kind; } catch {}
  const body=kind==='order' ? '有一份新点餐。' : kind==='task' ? '有一条新跑腿任务。' :
    kind==='test' ? '这台设备可以收到小餐桌提醒。' : '小餐桌有新消息。';
  event.waitUntil(self.registration.showNotification('果果的小餐桌',{
    body,icon:'/assets/table-icon-192.png', data:kind==='task' ? '/#service-tasks' : '/#service-orders'
  }));
});
self.addEventListener('notificationclick', event=>{
  event.notification.close();
  const path=event.notification.data==='/#service-tasks' ? '/#service-tasks' : '/#service-orders';
  event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    if (clients.length) {
      const client=await clients[0].navigate(path);
      if (client) return client.focus();
    }
    return self.clients.openWindow(path);
  })());
});
