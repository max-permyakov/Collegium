/**
 * Ссылки в тексте сообщения. Хвостовая пунктуация (точка, запятая, скобка)
 * почти всегда относится к предложению, а не к адресу, поэтому отрезается.
 */
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}»”'"]+$/u;

/** Уникальные ссылки из текста в порядке появления. */
export function extractLinks(text: string | null | undefined): string[] {
  if (!text) return [];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const match of text.match(URL_PATTERN) ?? []) {
    const url = match.replace(TRAILING_PUNCTUATION, '');
    if (!url || seen.has(url)) continue;
    seen.add(url);
    result.push(url);
  }

  return result;
}
