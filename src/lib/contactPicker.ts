import { Capacitor } from '@capacitor/core';
import { Contacts } from '@capacitor-community/contacts';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import {
  auth,
  driveGoogleProvider,
  getCachedContactsToken,
  setCachedContactsToken,
  setCachedSessionOAuthToken,
} from './firebase';

export interface SelectableContactItem {
  id: string;
  name: string;
  phones: string[];
}

export interface PickedContact {
  phone: string;
  allPhones: string[];
}

export type PickPhoneContactResult =
  | { status: 'picked'; contact: PickedContact; message: string }
  | { status: 'cancelled'; message: string }
  | { status: 'unsupported'; message: string; inIframe?: boolean }
  | { status: 'permission_denied'; message: string };

const INVISIBLE_PHONE_CHARS_REGEX = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u00A0]/g;

/**
 * Formats raw phone numbers using Indian mobile formatting rules
 * (strips invisible directional characters, spaces, dashes, parentheses, +91, leading 91 on 12 digits, leading 0 on 11 digits).
 */
export function formatIndianPhone(rawNumber: string): string {
  let cleaned = String(rawNumber || '')
    .replace(INVISIBLE_PHONE_CHARS_REGEX, '')
    .replace(/[\s\-().]/g, '');

  if (cleaned.startsWith('+91')) {
    cleaned = cleaned.slice(3);
  } else if (cleaned.startsWith('91') && cleaned.length === 12) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.slice(1);
  }
  return cleaned.trim();
}

/**
 * Normalizes a phone string into a dialable `tel:` link value.
 */
export function formatTelHref(rawNumber: string): string {
  const trimmed = String(rawNumber || '')
    .replace(INVISIBLE_PHONE_CHARS_REGEX, '')
    .trim();
  const stripped = trimmed.replace(/[^+\d]/g, '');
  return stripped || trimmed;
}

export function isNativeCapacitorApp(): boolean {
  try {
    return typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export type NativeContactsPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export async function checkNativeContactsPermission(): Promise<NativeContactsPermissionState> {
  if (!isNativeCapacitorApp()) return 'unsupported';
  try {
    const perm = await Contacts.checkPermissions();
    if (perm.contacts === 'granted' || perm.contacts === 'limited') return 'granted';
    if (perm.contacts === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestNativeContactsPermission(): Promise<{
  granted: boolean;
  state: NativeContactsPermissionState;
  message: string;
}> {
  if (!isNativeCapacitorApp()) {
    return {
      granted: false,
      state: 'unsupported',
      message: 'Mobile app-il maatram aanu native Phone Book permission aavashyamullathu.',
    };
  }
  try {
    let perm = await Contacts.checkPermissions();
    if (perm.contacts !== 'granted' && perm.contacts !== 'limited') {
      perm = await Contacts.requestPermissions();
    }
    if (perm.contacts === 'granted' || perm.contacts === 'limited') {
      return {
        granted: true,
        state: 'granted',
        message: 'Phone Book permission allow cheythu!',
      };
    }
    if (perm.contacts === 'denied') {
      return {
        granted: false,
        state: 'denied',
        message: 'Phone Book permission deny aayi. Phone Settings > Apps > Coupon Sale Tracker > Permissions > Contacts > Allow cheyyuka.',
      };
    }
    return {
      granted: false,
      state: 'prompt',
      message: 'Phone Book permission labichilla. Allow cheythu veendum try cheyyuka.',
    };
  } catch (err: any) {
    return {
      granted: false,
      state: 'denied',
      message: err?.message || 'Phone Book permission request cheyyan kazhinjilla.',
    };
  }
}

export async function requestNativeContactsPermissionIfNeeded(): Promise<void> {
  if (!isNativeCapacitorApp()) return;
  try {
    const perm = await Contacts.checkPermissions();
    if (perm.contacts === 'prompt' || perm.contacts === 'prompt-with-rationale') {
      await Contacts.requestPermissions();
    }
  } catch {
    // Ignore silently if user dismisses startup permission prompt
  }
}

export function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function isWebContactPickerSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const navAny = navigator as Navigator & {
    contacts?: {
      select?: (
        properties: string[],
        options?: { multiple?: boolean }
      ) => Promise<Array<{ name?: string[]; tel?: unknown }>>;
      getProperties?: () => Promise<string[]>;
    };
  };
  return Boolean(navAny.contacts && typeof navAny.contacts.select === 'function');
}

export function isAnyContactPickerSupported(): boolean {
  return isNativeCapacitorApp() || (isWebContactPickerSupported() && !isRunningInIframe());
}

function normalizeSingleTelEntry(entry: unknown): string {
  const raw =
    typeof entry === 'string'
      ? entry
      : entry && typeof entry === 'object'
        ? String(
            (entry as Record<string, unknown>).number ||
              (entry as Record<string, unknown>).value ||
              (entry as Record<string, unknown>).tel ||
              (entry as Record<string, unknown>).phone ||
              (entry as Record<string, unknown>).phoneNumber ||
              (entry as Record<string, unknown>).formattedNumber ||
              ''
          )
        : '';
  const cleanedRaw = raw.replace(INVISIBLE_PHONE_CHARS_REGEX, '').trim();
  const formatted = formatIndianPhone(cleanedRaw);
  return formatted || cleanedRaw;
}

function extractPhoneStrings(telField: unknown): string[] {
  if (!telField) return [];
  const entries = Array.isArray(telField) ? telField : [telField];
  const extracted = entries.map(normalizeSingleTelEntry).filter(Boolean);
  return Array.from(new Set(extracted));
}

/**
 * Guards Contacts.pickContact against Capacitor Android's missing RESULT_CANCELED callback
 * so the UI never freezes if the user presses Back in the native Android Add contact.
 */
async function pickNativeContactWithCancelGuard() {
  return await new Promise<Awaited<ReturnType<typeof Contacts.pickContact>> | null>((resolve, reject) => {
    let settled = false;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (resumeTimer) {
        clearTimeout(resumeTimer);
        resumeTimer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleReturnToApp);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };

    const handleReturnToApp = () => {
      if (settled) return;
      if (resumeTimer) clearTimeout(resumeTimer);
      // Allow up to 3500ms for slower devices querying large Android contact databases
      resumeTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          resolve(null);
        }
      }, 3500);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleReturnToApp();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleReturnToApp);
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    Contacts.pickContact({
      projection: {
        name: true,
        phones: true,
      },
    })
      .then((res) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      })
      .catch((err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      });
  });
}

/**
 * Picks a single contact's phone number using Capacitor native Contacts plugin (Android/iOS app)
 * or the browser Add Contact API (`navigator.contacts.select`).
 * Only phone numbers are returned (contact names are intentionally discarded).
 */
export async function pickPhoneContact(): Promise<PickPhoneContactResult> {
  // 1. Native Capacitor Android/iOS app flow
  if (isNativeCapacitorApp()) {
    try {
      let perm = await Contacts.checkPermissions();
      if (perm.contacts !== 'granted' && perm.contacts !== 'limited') {
        perm = await Contacts.requestPermissions();
      }
      if (perm.contacts !== 'granted' && perm.contacts !== 'limited') {
        return {
          status: 'permission_denied',
          message: 'Contacts permission labichilla. App Settings-il Contacts permission allow cheyyuka.',
        };
      }

      const result = await pickNativeContactWithCancelGuard();
      const contact = result?.contact;
      if (!contact) {
        return {
          status: 'cancelled',
          message: 'Selection cancel aayi. Veendum try cheyyukayo Phone Contacts list-il ninnum search cheyyukayo cheyyam.',
        };
      }

      let phonesSource = contact.phones || [];
      if (phonesSource.length === 0 && contact.contactId) {
        try {
          const full = await Contacts.getContact({
            contactId: contact.contactId,
            projection: { name: true, phones: true },
          });
          if (full?.contact?.phones?.length) {
            phonesSource = full.contact.phones;
          }
        } catch {
          // Ignore secondary lookup failure
        }
      }

      const rawPhones = phonesSource
        .map((p) => {
          const pAny = p as unknown as Record<string, unknown>;
          const raw = String(p?.number || pAny?.value || pAny?.phoneNumber || '')
            .replace(INVISIBLE_PHONE_CHARS_REGEX, '')
            .trim();
          return formatIndianPhone(raw) || raw;
        })
        .filter(Boolean);

      const uniquePhones = Array.from(new Set(rawPhones));

      return {
        status: 'picked',
        contact: {
          phone: uniquePhones[0] || '',
          allPhones: uniquePhones,
        },
        message:
          uniquePhones.length > 0
            ? 'Contact number add cheythu!'
            : 'Ee contact-il phone number illa. Thaazhe number type cheyyuka.',
      };
    } catch (err: any) {
      const msg = String(err?.message || err || '').toLowerCase();
      if (msg.includes('permission') || msg.includes('denied')) {
        return {
          status: 'permission_denied',
          message: 'Contacts permission labichilla.',
        };
      }
      return {
        status: 'cancelled',
        message: 'Selection cancel aayi allenkil permission labichilla.',
      };
    }
  }

  // 2. Web Contact Picker API flow (Android Chrome + HTTPS)
  if (!isWebContactPickerSupported()) {
    return {
      status: 'unsupported',
      inIframe: isRunningInIframe(),
      message:
        'Ee browser-il direct Phone Book Picker support illa. Google Contacts button vazhi pick cheyyukayo thaazhe number type cheyyukayo cheyyam.',
    };
  }

  const navAny = navigator as Navigator & {
    contacts: {
      select: (
        properties: string[],
        options?: { multiple?: boolean }
      ) => Promise<Array<{ name?: string[]; tel?: unknown }>>;
      getProperties?: () => Promise<string[]>;
    };
  };

  try {
    // Request ['name', 'tel'] when available because some Android Chrome/OEM builds
    // omit tel data when only ['tel'] is passed; contact names are always discarded below.
    let propsToRequest: string[] = ['name', 'tel'];
    if (typeof navAny.contacts.getProperties === 'function') {
      try {
        const available = await navAny.contacts.getProperties();
        if (Array.isArray(available) && available.length > 0) {
          if (available.includes('tel') && available.includes('name')) {
            propsToRequest = ['name', 'tel'];
          } else if (available.includes('tel')) {
            propsToRequest = ['tel'];
          } else {
            propsToRequest = available;
          }
        }
      } catch {
        propsToRequest = ['name', 'tel'];
      }
    }

    let results = await navAny.contacts.select(propsToRequest, { multiple: false });

    // Fallback retry with ['tel'] alone if ['name', 'tel'] returned empty tel
    if ((!results || results.length === 0 || extractPhoneStrings(results[0]?.tel).length === 0) && propsToRequest.length > 1 && propsToRequest.includes('tel')) {
      try {
        const retry = await navAny.contacts.select(['tel'], { multiple: false });
        if (retry && retry.length > 0 && extractPhoneStrings(retry[0]?.tel).length > 0) {
          results = retry;
        }
      } catch {
        // Ignore fallback failure if user cancelled second prompt
      }
    }

    if (results && results.length > 0) {
      const item = results[0];
      const uniquePhones = extractPhoneStrings(item?.tel);

      return {
        status: 'picked',
        contact: {
          phone: uniquePhones[0] || '',
          allPhones: uniquePhones,
        },
        message:
          uniquePhones.length > 0
            ? 'Contact number add cheythu!'
            : 'Ee contact-il phone number kandilla. Thaazhe number type cheyyuka.',
      };
    }

    return {
      status: 'cancelled',
      message: 'Selection cancel aayi.',
    };
  } catch (err: any) {
    const errName = String(err?.name || '');
    const errMsg = String(err?.message || '').toLowerCase();
    if (
      errName === 'SecurityError' ||
      errName === 'InvalidStateError' ||
      errName === 'NotAllowedError' ||
      errMsg.includes('iframe') ||
      errMsg.includes('top-level')
    ) {
      return {
        status: 'unsupported',
        inIframe: isRunningInIframe(),
        message: isRunningInIframe()
          ? 'Embedded preview frame-il Phone Book Picker browser block cheyyunnu. Thaazhe ulla "Open in Chrome" button-il tap cheythoo Google Contacts vazhiyoo contact edukkuka.'
          : 'Ee browser-il Phone Book Picker block aanu. Google Contacts button vazhi contact edukkam.',
      };
    }
    return {
      status: 'cancelled',
      message: 'Selection cancel aayi allenkil permission labichilla.',
    };
  }
}

/**
 * Fetches all phone contacts natively on Capacitor Android/iOS (uses READ_CONTACTS permission)
 * for direct searchable selection inside the modal.
 */
export async function fetchNativeDeviceContacts(): Promise<{
  contacts: SelectableContactItem[];
  error?: string;
}> {
  if (!isNativeCapacitorApp()) {
    return { contacts: [], error: 'Native app only' };
  }

  try {
    let perm = await Contacts.checkPermissions();
    if (perm.contacts !== 'granted' && perm.contacts !== 'limited') {
      perm = await Contacts.requestPermissions();
    }
    if (perm.contacts !== 'granted' && perm.contacts !== 'limited') {
      return {
        contacts: [],
        error: 'Phone Contacts permission labichilla. App Settings-il Contacts permission allow cheyyuka.',
      };
    }

    const res = await Contacts.getContacts({
      projection: {
        name: true,
        phones: true,
      },
    });

    const mapped: SelectableContactItem[] = [];
    (res?.contacts || []).forEach((person, idx) => {
      const phonesRaw = (person.phones || [])
        .map((p) => {
          const raw = String(p?.number || '').replace(INVISIBLE_PHONE_CHARS_REGEX, '').trim();
          return formatIndianPhone(raw) || raw;
        })
        .filter(Boolean);

      const phones = Array.from(new Set(phonesRaw));
      if (phones.length === 0) return;

      const displayName =
        person.name?.display ||
        [person.name?.given, person.name?.family].filter(Boolean).join(' ') ||
        phones[0];

      mapped.push({
        id: String(person.contactId || `native-${idx}`),
        name: String(displayName).trim(),
        phones,
      });
    });

    mapped.sort((a, b) => a.name.localeCompare(b.name));
    return { contacts: mapped };
  } catch (err: any) {
    return {
      contacts: [],
      error: err?.message || 'Phone contacts load cheyyan kazhinjilla.',
    };
  }
}

/**
 * Reuses existing single-login OAuth token if present, or refreshes Google permissions
 * (Drive, Sheets & Contacts) for the currently signed-in email without requiring a separate account.
 */
export async function requestGoogleContactsPermission(): Promise<{
  token: string | null;
  cancelled?: boolean;
  error?: string;
}> {
  const existing = getCachedContactsToken();
  if (existing) {
    return { token: existing };
  }

  try {
    if (auth.currentUser?.email) {
      driveGoogleProvider.setCustomParameters({ login_hint: auth.currentUser.email });
    }
    const result = await signInWithPopup(auth, driveGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;
    if (!accessToken) {
      return {
        token: null,
        error: 'Google permission token labichilla. Dayavayi veendum try cheyyuka.',
      };
    }
    setCachedSessionOAuthToken(accessToken);
    return { token: accessToken };
  } catch (err: any) {
    if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
      return { token: null, cancelled: true, error: 'Permission popup close aayi.' };
    }
    return {
      token: null,
      error: err?.message || 'Google Contacts permission labichilla.',
    };
  }
}

/**
 * Fetches Google Contacts phone numbers via Google People API (`contacts.readonly`).
 */
export async function fetchGoogleContacts(accessToken: string): Promise<{
  contacts: SelectableContactItem[];
  tokenExpired?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch(
      'https://people.googleapis.com/v1/people/me/connections?personFields=names,phoneNumbers&pageSize=1000&sortOrder=FIRST_NAME_ASCENDING',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (res.status === 401 || res.status === 403) {
      setCachedContactsToken(null);
      return {
        contacts: [],
        tokenExpired: true,
        error: 'Google Contacts permission veendum allow cheyyuka.',
      };
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        contacts: [],
        error: `Google Contacts load cheyyan kazhinjilla (${res.status}). ${errText}`.trim(),
      };
    }

    const data = await res.json();
    const connections = Array.isArray(data?.connections) ? data.connections : [];
    const mapped: SelectableContactItem[] = [];

    connections.forEach((person: any, idx: number) => {
      const phonesRaw = Array.isArray(person?.phoneNumbers)
        ? person.phoneNumbers
            .map((p: any) => {
              const raw = String(p?.value || p?.canonicalForm || '')
                .replace(INVISIBLE_PHONE_CHARS_REGEX, '')
                .trim();
              return formatIndianPhone(raw) || raw;
            })
            .filter(Boolean)
        : [];

      const phones: string[] = Array.from(new Set(phonesRaw));
      if (phones.length === 0) return;

      const displayName =
        person?.names?.[0]?.displayName ||
        [person?.names?.[0]?.givenName, person?.names?.[0]?.familyName].filter(Boolean).join(' ') ||
        phones[0];

      mapped.push({
        id: String(person?.resourceName || `gcontact-${idx}`),
        name: String(displayName).trim(),
        phones,
      });
    });

    return { contacts: mapped };
  } catch (err: any) {
    return {
      contacts: [],
      error: err?.message || 'Network error while fetching Google Contacts.',
    };
  }
}
