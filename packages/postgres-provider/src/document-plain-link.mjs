// FILE-TYPES-1: where a link in a file may lead. A page of the web, an address
// or a number to call; never a program, a script or a file of the reader's own
// machine or network (opening `\\server\x` gives a password away).
const PLAIN = new Set(['http', 'https', 'mailto', 'tel', 'sms', 'ftp']);

export function isPlainLink(link) {
  // Browsers leave these out before they read the kind of address.
  const bare = link.replace(/[\0-\x20\x7f-\x9f]/gu, '');
  if (/^[\\/]{2}/u.test(bare)) return false;
  const [, kind, rest] = /^([a-z][a-z0-9+.-]*):(.*)$/isu.exec(bare) ?? [];
  if (kind === undefined || PLAIN.has(kind.toLowerCase())) return true;
  // "shop.example:8080" is a place without its http; "com.maker.app:" starts one.
  return kind.includes('.') && /^\d{1,5}(?:[/?#]|$)/u.test(rest);
}
