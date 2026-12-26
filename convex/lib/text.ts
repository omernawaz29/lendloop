/**
 * Cleans names that other people will read in an email, where a link would
 * carry LendLoop's authority and a line break could fake a message.
 */
const LINKS = [
  /[a-z][a-z0-9+.-]*:\/\/\S*/giu,
  /\b(?:mailto|tel|javascript|data):\S*/giu,
  /\S+@\S+/gu,
  /\bwww\.\S*/giu,
  // Bare addresses such as example.com/path, which mail clients also link.
  /(?:[\p{L}\p{N}-]+\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)(?![\p{L}\p{N}])(?:[/?#:]\S*)?/gu,
  /(?:\d{1,3}\.){3}\d{1,3}(?:[/:?#]\S*)?/gu,
];

export function plainText(value: string) {
  let text = value
    // Turns look-alike characters, such as a full-width dot, into plain ones.
    .normalize("NFKC")
    .replace(/。/g, ".")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    // Invisible characters could otherwise hide a link from these patterns.
    .replace(/\p{Cf}/gu, "")
    .replace(/[<>]/g, "");
  // Removing one link can join the pieces of another, so repeat until stable.
  let previous;
  do {
    previous = text;
    for (const link of LINKS) text = text.replace(link, "");
  } while (text !== previous);
  return text.replace(/\s+/g, " ").trim();
}
