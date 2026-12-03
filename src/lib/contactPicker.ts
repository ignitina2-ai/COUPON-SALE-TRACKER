import { Capacitor } from '@capacitor/core';
import { Contacts } from '@capacitor-community/contacts';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import {
  auth,
  contactsGoogleProvider,
  setCachedContactsToken,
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

/**
 * Formats raw phone numbers using Indian mobile formatting rules
 * (strips spaces, dashes, parentheses, +91, leading 91 on 12 digits, leading 0 on 11 digits).
 */
export function formatIndianPhone(rawNumber: string): string {
  let cleaned = String(rawNumber || '').replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+91')) {
    cleaned = cleaned.slice(3);
  } else if (cleaned.startsWith('91') && cleaned.length === 12) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.slice(1);
  }
  return cleaned;
}

/**
 * Normalizes a phone string into a dialable `tel:` link value.
 */
export function formatTelHref(rawNumber: string): string {
  const trimmed = String(rawNumber || '').trim();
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
      select?: (properties: string[], options?: { multiple?: boolean }) => Promise<Array<{ name?: string[]; tel?: unknown[] }>>;
    };
  };
  return Boolean(navAny.contacts && typeof navAny.contacts.select === 'function');
}

export function isAnyContactPickerSupported(): boolean {
  return isNativeCapacitorApp() || (isWebContactPickerSupported() && !isRunningInIframe());
}

function extractPhoneStrings(telList: unknown): string[] {
  if (!Array.isArray(telList)) return [];
  const extracted = telList
    .map((entry) => {
      const raw =
        typeof entry === 'string'
          ? entry
          : entry && typeof entry === 'object'
            ? String(
                (entry as Record<string, unknown>).number ||
                  (entry as Record<string, unknown>).value ||
                  (entry as Record<string, unknown>).tel ||
                  ''
              )
            : '';
      const formatted = formatIndianPhone(raw);
      return formatted || raw.trim();
    })
    .filter(Boolean);
  return Array.from(new Set(extracted));
}

/**
 * Picks a single contact's phone number using Capacitor native Contacts plugin (Android/iOS app)
 * or the browser Contact Picker API (`navigator.contacts.select(['name', 'tel'], { multiple: false })`).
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

      const result = await Contacts.pickContact({
        projection: {
          name: false,
          phones: true,
        },
      });

      const contact = result?.contact;
      if (!contact) {
        return {
          status: 'cancelled',
          message: 'Selection cancel aayi.',
        };
      }

      const rawPhones = (contact.phones || [])
        .map((p) => {
          const raw = String(p.number || '');
          return formatIndianPhone(raw) || raw.trim();
        })
        .filter(Boolean);

      const uniquePhones = Array.from(new Set(rawPhones));

      return {
        status: 'picked',
        contact: {
          phone: uniquePhones[0] || '',
          allPhones: uniquePhones,
        },
        message: uniquePhones.length > 0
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

  // 2. Web Contact Picker API flow (Android Chrome + HTTPS top-level browsing context)
  if (!isWebContactPickerSupported()) {
    return {
      status: 'unsupported',
      inIframe: isRunningInIframe(),
      message: 'Ee browser/link-il direct Phone Book Picker support illa. Google Contacts use cheyyukayo thaazhe number type cheyyukayo cheyyam.',
    };
  }

  if (isRunningInIframe()) {
    return {
      status: 'unsupported',
      inIframe: true,
      message:
        'Embedded preview frame-il Phone Book Picker block aakum. Thaazhe ulla Google Contacts button vazhi contacts edukkam, allenkil direct Android Chrome link open cheyyuka.',
    };
  }

  try {
    const navAny = navigator as Navigator & {
      contacts: {
        select: (
          properties: string[],
          options?: { multiple?: boolean }
        ) => Promise<Array<{ name?: string[]; tel?: unknown[] }>>;
      };
    };
    const results = await navAny.contacts.select(['name', 'tel'], { multiple: false });
    if (results && results.length > 0) {
      const item = results[0];
      const uniquePhones = extractPhoneStrings(item?.tel);

      return {
        status: 'picked',
        contact: {
          phone: uniquePhones[0] || '',
          allPhones: uniquePhones,
        },
        message: uniquePhones.length > 0
          ? 'Contact number add cheythu!'
          : 'Ee contact-il phone number illa. Thaazhe number type cheyyuka.',
      };
    }

    return {
      status: 'cancelled',
      message: 'Selection cancel aayi.',
    };
  } catch (err: any) {
    const errName = String(err?.name || '');
    if (errName === 'SecurityError' || errName === 'InvalidStateError') {
      return {
        status: 'unsupported',
        inIframe: isRunningInIframe(),
        message: 'Ee link-il Phone Book Picker block aanu. Google Contacts button vazhi contact edukkam.',
      };
    }
    return {
      status: 'cancelled',
      message: 'Selection cancel aayi allenkil permission labichilla.',
    };
  }
}

/**
 * Requests explicit Google Contacts read-only permission via Firebase Google OAuth popup.
 */
export async function requestGoogleContactsPermission(): Promise<{
  token: string | null;
  cancelled?: boolean;
  error?: string;
}> {
  try {
    const result = await signInWithPopup(auth, contactsGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;
    if (!accessToken) {
      return {
        token: null,
        error: 'Contacts permission token labichilla. Dayavayi veendum try cheyyuka.',
      };
    }
    setCachedContactsToken(accessToken);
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
              const raw = String(p?.value || p?.canonicalForm || '');
              return formatIndianPhone(raw) || raw.trim();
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
