import i18n from 'i18next';
import {initReactI18next} from 'react-i18next';
import type {LangCode} from '../config/clinic';
import {amTranslations} from './am';
import {enTranslations} from './en';
import {omTranslations} from './om';

const STORAGE_KEY = 'cosmopolitan_clinic_lang';

export function isValidLang(value: string | null): value is LangCode {
  return value === 'en' || value === 'am' || value === 'om';
}

export function getInitialLanguage(): LangCode {
  if (typeof window === 'undefined') {
    return 'en';
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get('lang');
    if (isValidLang(urlLang)) {
      return urlLang;
    }
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isValidLang(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage errors in restricted iframes
  }
  return 'en';
}

export function persistLanguage(lang: LangCode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }
}

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: {
      en: {translation: enTranslations},
      am: {translation: amTranslations},
      om: {translation: omTranslations},
    },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;
