// No offline storage of profiles, private notes or signed-in responses.
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('push',e=>{
  e.waitUntil(self.registration.showNotification('p99.fyi · Daily brief',{body:'Your research update is ready.',tag:'daily-brief',icon:'/icon-192.png'}))
})
self.addEventListener('notificationclick',e=>{
 e.notification.close()
 e.waitUntil(self.clients.openWindow('/workspace'))
})
