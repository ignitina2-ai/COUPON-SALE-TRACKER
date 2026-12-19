import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';

// Recover once automatically if a stale cached HTML references an old/missing JS or CSS chunk
const STALE_RECOVERY_KEY = 'scc_stale_chunk_reload_ts';
const recoverFromStaleBundle = async () => {
  try {
    const last = Number(sessionStorage.getItem(STALE_RECOVERY_KEY) || '0');
    if (Date.now() - last < 15000) return;
    sessionStorage.setItem(STALE_RECOVERY_KEY, String(Date.now()));
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    // Ignore cleanup errors
  }
  window.location.reload();
};

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  void recoverFromStaleBundle();
});

window.addEventListener(
  'error',
  (event) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'SCRIPT' || target.tagName === 'LINK') &&
      /(assets\/index-|\/src\/main\.tsx)/i.test(
        (target as HTMLScriptElement).src || (target as HTMLLinkElement).href || ''
      )
    ) {
      void recoverFromStaleBundle();
    }
  },
  true
);

// Register Service Worker for PWA and Push Notifications
if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then(registration => {
        if (registration.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                newWorker.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          }
        });
        setTimeout(() => {
          registration.update().catch(() => {});
        }, 3000);
      })
      .catch(registrationError => {
        console.log('SW registration failed: ', registrationError);
      });
  });
}

// Capture 1-tap install prompt immediately for Sidebar install option
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  (window as any).deferredInstallPrompt = e;
  window.dispatchEvent(new CustomEvent('app-can-install'));
});

// Guard against "NotFoundError: Failed to execute 'removeChild' on 'Node'"
// triggered when browser translation, fonts, or extensions manipulate React DOM nodes
if (typeof window !== 'undefined') {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child.parentNode !== this) {
      if (console && console.warn) {
        console.warn('DOM removeChild guarded: node parent mismatch', child);
      }
      return child.parentNode ? (child.parentNode.removeChild(child) as T) : child;
    }
    return originalRemoveChild.call(this, child);
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(newNode: T, referenceNode: Node | null): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      if (console && console.warn) {
        console.warn('DOM insertBefore guarded: referenceNode parent mismatch', referenceNode);
      }
      if (referenceNode.parentNode) {
        return referenceNode.parentNode.insertBefore(newNode, referenceNode);
      }
      return this.appendChild(newNode) as T;
    }
    return originalInsertBefore.call(this, newNode, referenceNode);
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
