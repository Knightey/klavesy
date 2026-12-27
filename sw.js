'use strict';
// Vydává uložené soubory, aby hra běžela bez internetu. Stahování řídí js/aktualizace.js.
var SOUBORY = 'klavesy-soubory', STAV = 'klavesy-stav';

self.addEventListener('install', function (e) { e.waitUntil(self.skipWaiting()); });

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (klice) {
      // Maže jen úložiště ze zkoušky 2a. Na stejné doméně můžou být i jiné stránky.
      return Promise.all(klice.filter(function (k) { return k.indexOf('klavesy-2a') === 0; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var zaklad = self.registration.scope;
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.href.indexOf(zaklad) !== 0) { return; }
  var cesta = url.href.slice(zaklad.length).split(/[?#]/)[0] || 'index.html';
  // Stahování nové verze jde vždy ze sítě.
  if (url.searchParams.has('h') || cesta === 'verze.json' || cesta === 'sw.js') { return; }
  e.respondWith(
    caches.open(STAV)
      .then(function (c) { return c.match(new URL('aktivni', zaklad).href); })
      .then(function (r) { return r ? r.json() : null; })
      .then(function (aktivni) {
        var otisk = aktivni && aktivni.soubory[cesta];
        if (!otisk) { return null; }
        return caches.open(SOUBORY).then(function (c) { return c.match(new URL(cesta + '?h=' + otisk, zaklad).href); });
      })
      .catch(function () { return null; })
      .then(function (ulozene) { return ulozene || fetch(e.request); })
  );
});
