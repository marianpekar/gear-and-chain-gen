// Offline cache. The build replaces the two placeholders below, see vite.config.ts.
const FILES: string[] = ['__FILES__'];
const CACHE = 'gear-chain-__VERSION__';

interface LifecycleEvent extends Event { waitUntil(p: Promise<unknown>): void }
interface RequestEvent extends Event { request: Request; respondWith(r: Promise<Response>): void }
const worker = self as unknown as {
  addEventListener(type: 'install' | 'activate', fn: (e: LifecycleEvent) => void): void;
  addEventListener(type: 'fetch', fn: (e: RequestEvent) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  registration: { scope: string };
};

worker.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' }))))
      .then(() => worker.skipWaiting()),
  );
});

worker.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('gear-chain-') && k !== CACHE).map((k) => caches.delete(k)),
      ))
      .then(() => worker.clients.claim()),
  );
});

worker.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(worker.registration.scope)) return;
  const url = new URL(request.url);
  url.hash = '';
  url.search = '';
  e.respondWith(caches.open(CACHE).then((c) => c.match(url.href)).then((hit) => hit ?? fetch(request)));
});

export {};
