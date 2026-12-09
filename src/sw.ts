import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import type { PrecacheEntry } from 'workbox-precaching';

interface SWFetchEvent extends Event {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
  waitUntil(promise: Promise<unknown>): void;
}

interface SWExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SWClients {
  claim(): Promise<void>;
}

interface SWGlobal {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  skipWaiting(): Promise<void>;
  clients: SWClients;
  location: Location;
  addEventListener(type: 'install' | 'activate', listener: (event: SWExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: SWFetchEvent) => void): void;
}

const sw = self as unknown as SWGlobal;

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SWGlobal).__WB_MANIFEST);

sw.addEventListener('install', () => {
  void sw.skipWaiting();
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(sw.clients.claim());
});

const SHARE_CACHE_NAME = 'foglio-share-cache-v1';
const SHARED_PDF_KEY = '/_foglio_shared_pdf';

sw.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          let fileEntry: File | null = null;

          const directPdf = formData.get('pdf');
          if (directPdf instanceof File && directPdf.size > 0) {
            fileEntry = directPdf;
          } else {
            for (const value of formData.values()) {
              if (value instanceof File && value.size > 0) {
                fileEntry = value;
                break;
              }
            }
          }

          if (fileEntry) {
            const cache = await caches.open(SHARE_CACHE_NAME);
            const buffer = await fileEntry.arrayBuffer();
            const headers = new Headers({
              'Content-Type': fileEntry.type || 'application/pdf',
              'X-File-Name': encodeURIComponent(fileEntry.name || 'Documento_condiviso.pdf'),
              'X-File-Size': String(fileEntry.size),
            });
            await cache.put(SHARED_PDF_KEY, new Response(buffer, { headers }));
            return Response.redirect('/?shared=1', 303);
          }
        } catch {
          // Fallback to root if parsing fails
        }
        return Response.redirect('/?share_error=1', 303);
      })()
    );
  }
});
