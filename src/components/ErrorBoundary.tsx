import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

const RECOVERY_KEY = 'scc_app_auto_recovery_ts';

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  declare props: { children: React.ReactNode };
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  constructor(props: { children: React.ReactNode }) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('App ErrorBoundary caught error:', error, info?.componentStack);

    // Detect stale chunk / dynamic import errors and auto-recover once
    const msg = String(error?.message || '');
    const isChunkError =
      /Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(
        msg
      );

    if (isChunkError) {
      try {
        const lastAttempt = Number(sessionStorage.getItem(RECOVERY_KEY) || '0');
        if (Date.now() - lastAttempt > 15000) {
          sessionStorage.setItem(RECOVERY_KEY, String(Date.now()));
          void this.handleReloadClean();
        }
      } catch {
        // Ignore storage errors
      }
    }
  }

  handleReloadClean = async () => {
    try {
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

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6 font-sans"
          style={{ backgroundColor: '#0A3C6E', color: '#FFFFFF' }}
        >
          <div className="max-w-sm w-full bg-white text-slate-900 rounded-2xl p-6 shadow-2xl text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#EAF4FB] text-[#0A3C6E] flex items-center justify-center font-black text-xl">
              !
            </div>
            <div className="space-y-1">
              <h1 className="text-base font-black text-[#0A3C6E]">
                SCC Trust Coupon Sale
              </h1>
              <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                ആപ്പ് ലോഡ് ചെയ്യുന്നതിൽ ചെറിയ പ്രശ്നം ഉണ്ടായി. വീണ്ടും തുറക്കാൻ താഴെ ക്ലിക്ക് ചെയ്യുക.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void this.handleReloadClean()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0A3C6E] hover:bg-[#083059] text-white text-xs font-black uppercase tracking-wider transition cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
