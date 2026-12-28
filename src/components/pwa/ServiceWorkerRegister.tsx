'use client';

import { useEffect } from 'react';

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('/sw.js')
          .then((registration) => {
            console.log('[RETRACE PWA] Service worker registered with scope:', registration.scope);
          })
          .catch((error) => {
            console.warn('[RETRACE PWA] Service worker registration failed:', error);
          });
      });
    }
  }, []);

  return null;
}
