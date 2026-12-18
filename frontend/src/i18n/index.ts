import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en/translation.json';
import kn from './locales/kn/translation.json';

export const LANGUAGE_STORAGE_KEY = 'tacit_language';

function getInitialLanguage(): 'en' | 'kn' {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'kn' ? 'kn' : 'en';
  } catch {
    return 'en';
  }
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    kn: { translation: kn },
  },
  lng: getInitialLanguage(),
  fallbackLng: 'en',
  supportedLngs: ['en', 'kn'],
  defaultNS: 'translation',
  keySeparator: false,
  interpolation: { escapeValue: false },
  returnNull: false,
  react: { useSuspense: false },
});

function updateDocumentLanguage(language: string) {
  if (typeof document === 'undefined') return;
  const locale = language === 'kn' ? 'kn' : 'en';
  document.documentElement.lang = locale;
  document.title = i18n.t('TACIT – A Second Brain for Business Knowledge', { lng: locale });
}

updateDocumentLanguage(i18n.resolvedLanguage ?? 'en');

i18n.on('languageChanged', (language) => {
  updateDocumentLanguage(language);
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language === 'kn' ? 'kn' : 'en');
  } catch {
    // Keep language changes functional when browser storage is unavailable.
  }
});

export default i18n;
