/* EN90 service worker
   - 在线优先，失败才回退缓存（用户本来就有 5G/WiFi；曲线保证更新及时）
   - 只处理同源静态资源；DeepSeek API 请求不经过这里
   - TTS 音频缓存使用单独缓存名，不随 shell 版本删除
*/
const SHELL_VERSION = 'en90-shell-v4';
const CORE = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './data.js',
  './audio-map.js',
  './app.js',
  './manifest.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_VERSION);
    await cache.addAll(CORE.map(u => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(k => k.startsWith('en90-shell-') && k !== SHELL_VERSION)
      .map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(SHELL_VERSION);
    try {
      // no-cache：在线时向服务器确认，避免 GitHub Pages 的 10 分钟缓存拖住版本更新
      const fresh = await fetch(req, { cache: 'no-cache' });
      if (fresh && fresh.ok && req.mode !== 'no-cors') {
        try { await cache.put(req, fresh.clone()); } catch (e) {}
      }
      return fresh;
    } catch (e) {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      if (req.mode === 'navigate') {
        const idx = await cache.match('./index.html');
        if (idx) return idx;
      }
      throw e;
    }
  })());
});

