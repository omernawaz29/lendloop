/**
 * Cleans names that other people will read in an email, where a link would
 * carry LendLoop's authority and a line break could fake a message.
 *
 * A word that is plainly a link is removed. A bare `word.word` may be an
 * address or an abbreviation, so it keeps its words and gets a space, which
 * stops mail clients linking it. Every other word is left as typed.
 */

/** Longer input is cut before matching, which keeps the patterns cheap. */
export const MAX_TEXT_INPUT = 320;

const OBVIOUS_LINKS = [
  /[a-z][a-z0-9+.-]*:\/\//iu,
  /\b(?:mailto|tel|javascript|data):\S/iu,
  /[^@]@[^@]+\.[^@]/u,
  /\bwww\./iu,
  // An address that goes on to a path, query or port.
  /(?:[\p{L}\p{N}-]+\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)(?::\d|[/?#]\S)/u,
  /(?:\d{1,3}\.){3}\d{1,3}(?::\d|[/?#]\S)/u,
];
const IP_ADDRESS = /(?:\d{1,3}\.){3}\d{1,3}/gu;
const DOMAIN_DOT = /(?<=[\p{L}\p{N}-])\.(?=\p{L}{2}|xn--)/gu;

/** The word as a mail client would read it: look-alikes and hidden marks out. */
function asRead(word: string) {
  return (
    word
      .normalize("NFKC")
      .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
      // An ideographic full stop stands for a dot only inside an address.
      .replace(/(?<=[a-z0-9-])。(?=[a-z0-9-])/giu, ".")
  );
}

function cleanWord(word: string) {
  const read = asRead(word);
  if (OBVIOUS_LINKS.some((link) => link.test(read))) return "";
  const broken = read
    .replace(IP_ADDRESS, (address) => address.replaceAll(".", ". "))
    .replace(DOMAIN_DOT, ". ");
  return broken === read ? word : broken;
}

/** Cuts between characters, never through one. */
export function truncate(value: string, length: number) {
  return Array.from(value.slice(0, length * 2))
    .slice(0, length)
    .join("");
}

export function plainText(value: string) {
  return (
    truncate(value, MAX_TEXT_INPUT)
      .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
      // Invisible characters that reorder or split text. The joiners that some
      // scripts and emoji need are kept.
      .replace(
        /[\u00AD\u200B\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g,
        "",
      )
      .replace(/[<>]/g, "")
      .split(/\s+/)
      .map(cleanWord)
      .filter(Boolean)
      .join(" ")
  );
}
