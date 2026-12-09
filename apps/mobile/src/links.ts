export type TextPart = { text: string; url?: string };

const pattern = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const count = (value: string, char: string) => value.split(char).length - 1;

function trimTrailing(raw: string) {
  let end = raw.length;
  while (end > 0) {
    const char = raw[end - 1]!;
    // Keep a closing parenthesis that balances one inside the URL, e.g. wiki links.
    if (char === ")" && count(raw.slice(0, end), "(") >= count(raw.slice(0, end), ")")) break;
    if (!".,;:!?)]}'\"".includes(char)) break;
    end -= 1;
  }
  return raw.slice(0, end);
}

// React Native's URL polyfill lacks hostname/protocol, so validate with a pattern.
const webAddress = /^https?:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#]\S*)?$/i;

export function normalizeUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return webAddress.test(candidate) ? candidate : null;
}

/** Splits text into plain and link segments; only http(s) and www links are linked. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const raw = trimTrailing(match[0]);
    const url = normalizeUrl(raw);
    const start = match.index ?? 0;
    if (!url) continue;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: raw, url });
    last = start + raw.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
