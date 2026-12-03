import { Capacitor } from '@capacitor/core';
import { Contacts } from '@capacitor-community/contacts';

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
      if (typeof entry === 'string') return entry;
      if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        return String(obj.number || obj.value || obj.tel || '');
      }
      return '';
    })
    .map((n) => formatIndianPhone(n))
    .filter(Boolean);
  return Array.from(new Set(extracted));
}

/**
 * Picks a single contact's phone number using Capacitor native Contacts plugin (Android/iOS app)
 * or the browser Contact Picker API (`navigator.contacts.select(['tel'], { multiple: false })`).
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
        .map((p) => p.number || '')
        .map((n) => formatIndianPhone(n))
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
      message: 'Ee browser/link-il Contact Picker support illa. Android Chrome + HTTPS use cheyyuka.',
    };
  }

  if (isRunningInIframe()) {
    return {
      status: 'unsupported',
      inIframe: true,
      message:
        'Embedded preview frame-il Phone Contact Picker browser security karanam block cheyyappedum. Direct HTTPS link Android Chrome-il open cheyyuka.',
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
    const results = await navAny.contacts.select(['tel'], { multiple: false });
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
        message: 'Ee browser/link-il Contact Picker support illa. Android Chrome + HTTPS use cheyyuka.',
      };
    }
    return {
      status: 'cancelled',
      message: 'Selection cancel aayi allenkil permission labichilla.',
    };
  }
}
