import type { Lang } from './types';
import translationsJson from '../translations.json';

export const TRANSLATIONS = translationsJson;

export type TranslationDict = (typeof TRANSLATIONS)['tr'];

export function t(lang: Lang): TranslationDict {
  return TRANSLATIONS[lang] ?? TRANSLATIONS.tr;
}
