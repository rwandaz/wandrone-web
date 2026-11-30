import { useCallback } from "react";
import { translations } from "../i18n";
import { useApp } from "../store/AppContext";
import { tpl } from "./format";

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export function useT(): Translate {
  const lang = useApp().state.lang;
  return useCallback<Translate>(
    (key, vars) => {
      const raw = translations[lang][key] ?? translations.en[key] ?? key;
      return vars ? tpl(raw, vars) : raw;
    },
    [lang],
  );
}
