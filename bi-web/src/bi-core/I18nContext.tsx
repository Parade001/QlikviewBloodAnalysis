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
    persistStoredLocale(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: BiLocale = prev === 'zh' ? 'en' : 'zh';
      persistStoredLocale(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
    }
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
