import React from 'react';
import { LogIn, AlertCircle, ShieldAlert } from 'lucide-react';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import {
  auth,
  googleProvider,
  basicAuthGoogleProvider,
  setCachedSessionOAuthToken,
} from '../lib/firebase';
import { requestNativeContactsPermissionIfNeeded } from '../lib/contactPicker';

interface LoginPageProps {
  onLoginSuccess: () => void;
  isLoggingIn: boolean;
  setIsLoggingIn: (val: boolean) => void;
  loginError: string | null;
  setLoginError: (err: string | null) => void;
}

export default function LoginPage({
  onLoginSuccess,
  isLoggingIn,
  setIsLoggingIn,
  loginError,
  setLoginError,
}: LoginPageProps) {
  const handleGoogleLogin = async (useBasicFallback = false) => {
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      const provider = useBasicFallback ? basicAuthGoogleProvider : googleProvider;
      const result = await signInWithPopup(auth, provider);
      if (!useBasicFallback) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          setCachedSessionOAuthToken(credential.accessToken);
        }
      }
      if (result.user) {
        void requestNativeContactsPermissionIfNeeded();
        onLoginSuccess();
      }
    } catch (err: any) {
      console.error("Login failure:", err);
      if (err.code === 'auth/popup-closed-by-user') {
        // user closed popup intentionally
      } else if (err.code === 'auth/popup-blocked') {
        setLoginError("Popup was blocked by your browser. Please allow popups for this site and click Sign In again.");
      } else if (err.code === 'auth/unauthorized-domain' || (err.message && err.message.includes('unauthorized-domain'))) {
        setLoginError("Firebase: Error (auth/unauthorized-domain): This domain is not authorized in Firebase Console.");
      } else if (
        err.code === 'auth/access_denied' || 
        (err.message && (
          err.message.includes('access_denied') || 
          err.message.includes('verification process') || 
          err.message.includes('developer-approved testers')
        ))
      ) {
        setLoginError("Google Error 403 (access_denied): The app is in Testing mode. Only approved Test Users can log in with full Drive/Contacts permissions. Sign in using ignitina2@gmail.com, add your email to Test Users, or use Basic Sign-In below.");
      } else {
        setLoginError(err.message || "An unexpected error occurred during Google Sign-In.");
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const isTestUserError = loginError && (
    loginError.includes('access_denied') ||
    loginError.includes('verification process') ||
    loginError.includes('developer-approved testers') ||
    loginError.includes('Testing mode')
  );

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans">
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl -z-10"></div>
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-emerald-600/10 rounded-full blur-3xl -z-10"></div>

      <div className="w-full max-w-lg bg-slate-950/60 backdrop-blur-md border border-slate-800 p-6 md:p-8 rounded-[2rem] shadow-2xl text-center space-y-6 relative">
        {/* Top Badge */}
        <div className="inline-flex items-center gap-1.5 bg-slate-800/60 border border-slate-700/50 px-3 py-1 rounded-full text-[10px] font-black uppercase text-blue-400 tracking-wider">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
          2026 TRUST COUPON SALE REGISTRY
        </div>

        {/* Title */}
        <div className="space-y-1.5">
          <div className="mx-auto w-14 h-14 bg-blue-600 rounded-2xl flex items-center justify-center text-white font-extrabold text-2xl shadow-lg shadow-blue-500/20">
            SC
          </div>
          <h2 className="text-xl font-black text-slate-100 tracking-tight uppercase">
            ST. CASIMIR CHARITABLE TRUST
          </h2>
          <p className="text-xs font-bold text-blue-500 uppercase tracking-widest leading-relaxed">
            Lucky Coupon Sale 2026
          </p>
        </div>

        <div className="h-[1px] bg-gradient-to-r from-transparent via-slate-800 to-transparent"></div>

        <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
          Official cloud sales ledger for St. Casimir Parish trust administrators and authorized coupon distribution secretaries.
        </p>

        {/* Action Button */}
        <div className="space-y-4">
          <button
            onClick={() => void handleGoogleLogin(false)}
            disabled={isLoggingIn}
            className="w-full relative flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-700 text-white p-4 rounded-2xl text-xs font-bold tracking-wide shadow-lg shadow-blue-600/20 transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-95 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
          >
            {isLoggingIn ? (
              <>
                <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Signing In...</span>
              </>
            ) : (
              <>
                <LogIn size={16} className="text-blue-200" />
                <span>SIGN IN WITH GOOGLE</span>
              </>
            )}
          </button>

          <p className="text-[10px] text-slate-400 font-medium">
            One-time Google Sign-In grants app login, Drive/Sheets sync &amp; Contacts access together.
          </p>

          {loginError && (
            <div className="bg-rose-950/40 border border-rose-900/50 p-4 rounded-2xl text-left flex items-start gap-3">
              <ShieldAlert className="text-rose-400 shrink-0 mt-0.5" size={16} />
              <div className="space-y-1">
                <p className="text-xs font-black text-rose-300">Sign-in Notice</p>
                <p className="text-[10px] text-rose-400 leading-relaxed font-semibold">
                  {loginError}
                </p>
              </div>
            </div>
          )}

          {/* Test user error resolution */}
          {isTestUserError && (
            <div className="bg-amber-950/50 border border-amber-600/60 p-4 rounded-2xl text-left space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="text-amber-400 shrink-0 mt-0.5" size={16} />
                <div>
                  <p className="text-xs font-black text-amber-300 uppercase">Google Error 403: Add to Test Users</p>
                  <p className="text-[10px] text-amber-200/90 leading-relaxed mt-0.5">
                    The app is currently in Google Cloud Testing mode. To sign in with helper or team member accounts, add them as test users:
                  </p>
                </div>
              </div>

              <div className="bg-slate-900/90 p-3 rounded-xl border border-slate-800 space-y-2 text-[10px] text-slate-300">
                <a 
                  href="https://console.cloud.google.com/apis/credentials/consent?project=coupon-sale-tracker" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="block bg-blue-600 hover:bg-blue-500 text-white font-bold px-3 py-1.5 rounded-lg text-center transition-all cursor-pointer shadow-sm text-xs"
                >
                  🔗 Open Google Cloud OAuth Consent Screen
                </a>
                <p className="text-[9.5px] text-slate-400">
                  Under <strong>Test users</strong>, click <strong>+ ADD USERS</strong>, add the email address and save. Or sign in directly with primary admin <strong className="text-white">ignitina2@gmail.com</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => void handleGoogleLogin(true)}
                  disabled={isLoggingIn}
                  className="w-full bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-500/30 font-bold px-3 py-2 rounded-lg text-center transition-all cursor-pointer text-[11px] disabled:opacity-50"
                >
                  Continue with Basic Sign-In (Without Drive/Contacts)
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="pt-2 text-center border-t border-slate-800/80">
          <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">
            St. Casimir Charitable Trust Registry v1.0
          </p>
          <p className="text-[9px] text-slate-600 font-bold mt-0.5">
            Design &amp; Developed By Ignatious Joshuva • 24/7 Webhook Synced
          </p>
        </div>
      </div>
    </div>
  );
}
