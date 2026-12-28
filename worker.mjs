import { readdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const files = [
  "/",
  "/icon.svg",
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable.png",
  "/hills.svg",
  "/journey.svg",
  "/facets.svg",
  "/app.webmanifest",
  ...readdirSync("dist/assets").map((x) => "/assets/" + x),
];
writeFileSync(
  "dist/sw.js",
  `
const cache='splitra-${randomUUID()}'
const files=${JSON.stringify(files)}
self.addEventListener('install',e=>e.waitUntil(
  caches.open(cache)
    .then(c=>c.addAll(files.map(file=>new Request(file,{cache:'reload'}))))
    .then(()=>self.skipWaiting())
))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('splitra-')&&k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(e.request.method==='GET'&&u.origin===location.origin&&files.includes(u.pathname)) e.respondWith(caches.open(cache).then(c=>c.match(u.pathname)).then(r=>r||fetch(e.request)))
})
`,
);
