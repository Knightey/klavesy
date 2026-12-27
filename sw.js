'use strict';
// Uloží soubory do telefonu, aby stránka fungovala bez internetu.
// Při každé změně souborů zvyš číslo verze.
var PREDPONA = 'klavesy-';
var VERZE = PREDPONA + '2a-1';
var SOUBORY = ['./', 'index.html', 'manifest.webmanifest', 'ikona-180.png', 'ikona-192.png', 'ikona-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERZE).then(function (c) {
      return c.addAll(SOUBORY.map(function (s) { return new Request(s, { cache: 'reload' }); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (klice) {
      // Maže jen vlastní starší verze. Na stejné doméně můžou být i jiné stránky.
      return Promise.all(klice.filter(function (k) {
        return k.indexOf(PREDPONA) === 0 && k !== VERZE;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) { return; }
  if (url.pathname.slice(-4) === '.bin') { return; } // zkouška rychlosti jde vždy ze sítě
  e.respondWith(
    caches.open(VERZE).then(function (c) {
      return c.match(e.request, { ignoreSearch: true });
    }).then(function (ulozene) { return ulozene || fetch(e.request); })
  );
});

self.addEventListener('message', function (e) {
  if (e.data !== 'over') { return; }
  e.waitUntil(
    caches.open(VERZE).then(function (c) {
      return Promise.all(SOUBORY.map(function (s) { return c.match(s); }));
    }).then(function (nalezene) {
      if (nalezene.every(Boolean)) { e.source.postMessage({ staveno: true }); }
    })
  );
});
