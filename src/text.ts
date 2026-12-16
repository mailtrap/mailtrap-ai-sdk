const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/**
 * HTML longer than this is cut before it's converted, so a huge or crafted
 * body can't make the conversion slow.
 */
const MAX_HTML_LENGTH = 500_000;

function decodeEntity(match: string, code: string): string {
  let codePoint: number;
  if (code[0] === "#") {
    codePoint =
      code[1] === "x" || code[1] === "X"
        ? parseInt(code.slice(2), 16)
        : parseInt(code.slice(1), 10);
  } else {
    return ENTITIES[code.toLowerCase()] ?? match;
  }
  return codePoint >= 0 && codePoint <= 0x10ffff
    ? String.fromCodePoint(codePoint)
    : match;
}

/**
 * Removes comments and <script>, <style> and <head> elements in one pass. An
 * unclosed one runs to the end of the document. Linear on purpose: a lazy
 * regex with a backreference is quadratic on many unclosed tags.
 */
function stripHiddenBlocks(html: string): string {
  const opener = /<!--|<(script|style|head)[\s>/]/gi;
  let out = "";
  let pos = 0;
  for (let m = opener.exec(html); m; m = opener.exec(html)) {
    out += html.slice(pos, m.index);
    const closer = m[1]
      ? new RegExp(`</${m[1]}\\s*>`, "gi")
      : /-->/g;
    closer.lastIndex = m.index + m[0].length;
    const end = closer.exec(html);
    if (!end) return out;
    pos = end.index + end[0].length;
    opener.lastIndex = pos;
  }
  return out + html.slice(pos);
}

/** Rough HTML-to-text for messages that only have an HTML body. */
export function htmlToText(html: string): string {
  return stripHiddenBlocks(html.slice(0, MAX_HTML_LENGTH))
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^<>]*>/g, "")
    .replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, decodeEntity)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface Body {
  body: string | null;
  bodyTruncated: boolean;
}

/**
 * The body the model reads: the plain-text part, or the HTML part reduced to
 * text, cut at `maxLength` characters. With `maxLength` 0 the body is left
 * out and marked truncated.
 */
export function readableBody(
  text: string | null | undefined,
  html: string | null | undefined,
  maxLength: number
): Body {
  const body = text?.trim() ? text : html ? htmlToText(html) : null;
  if (body === null) return { body: null, bodyTruncated: false };
  if (body.length <= maxLength) return { body, bodyTruncated: false };
  if (maxLength <= 0) return { body: null, bodyTruncated: true };
  return { body: body.slice(0, maxLength), bodyTruncated: true };
}
