import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  persistStoredLocale,
  readStoredLocale,
  type BiLocale,
} from './i18n';

export interface BiI18nContextValue {
  locale: BiLocale;
  setLocale: (next: BiLocale) => void;
  toggleLocale: () => void;
  /** Concise inline bilingual helper: returns zh in Chinese mode, en in English mode */
  tx: (zh: string, en: string) => string;
}

const BiI18nContext = createContext<BiI18nContextValue>({
  locale: 'zh',
  setLocale: () => {},
  toggleLocale: () => {},
  tx: (zh) => zh,
});

export function BiI18nProvider({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale?: BiLocale;
}) {
  const [locale, setLocaleState] = useState<BiLocale>(() => initialLocale ?? readStoredLocale());

  const setLocale = useCallback((next: BiLocale) => {
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => (prev === 'zh' ? 'en' : 'zh'));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      persistStoredLocale(locale);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [locale]);

  const tx = useCallback(
    (zh: string, en: string) => (locale === 'en' ? en : zh),
    [locale],
  );

  const value = useMemo<BiI18nContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      tx,
    }),
    [locale, setLocale, toggleLocale, tx],
  );

  return <BiI18nContext.Provider value={value}>{children}</BiI18nContext.Provider>;
}

export function useBiI18n(): BiI18nContextValue {
  return useContext(BiI18nContext);
}
