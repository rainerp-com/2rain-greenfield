// MAIL-2: takes ONE received email apart (RFC 5322, 2045 to 2047, 2231). Every
// byte of it was written by a stranger. It runs in a process of its own
// (packages/postgres-provider/src/mail-parts-worker.mjs) that has no network, no
// keys and no environment, and is bounded in memory and time; so this file uses
// nothing but Node's Buffer, TextDecoder and SHA-256 and imports no other part of ours.
//
// Nothing of a message is run, drawn or fetched: HTML is read for its words
// alone, and an address in it stays the text it is. Whatever cannot be read is
// said in `notes`; a broken message gives less, never an error. Each loop goes
// over its input once for each level.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';

export const MAIL_PART_LIMITS = Object.freeze({
  messageBytes: 25 * 1024 * 1024,
  textLength: 100_000,
  files: 10,
  fileBytes: 10 * 1024 * 1024,
  filesBytes: 20 * 1024 * 1024,
  parts: 100,
  levels: 8,
});
const HEAD_BYTES = 256 * 1024;
const HEAD_FIELDS = 1_000;
/** Files that are named one by one, kept or not. */
const NAMED_FILES = 30;

// ---------------------------------------------------------------------------
// Characters.
// ---------------------------------------------------------------------------
/** Bytes, in latin1, as text of a character set; one that is not known or does
 * not fit is read as far as it goes, and `unclear` says so. */
function decoded(latin1, charset, notes) {
  const bytes = Buffer.from(latin1, 'latin1');
  const named = (charset ?? '').trim().toLowerCase();
  try {
    return new TextDecoder(
      named === '' || named === 'us-ascii' || named === 'ascii'
        ? 'utf-8'
        : named,
      { fatal: true },
    ).decode(bytes);
  } catch {
    notes.add('unclear');
    try {
      return new TextDecoder(named || 'windows-1252').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

// Line breaks and tabs stay. Direction marks, signs of no width and "tags" can
// hide words or turn them round; joiners stay between letters that need them.
const HIDDEN =
  // eslint-disable-next-line no-control-regex, no-misleading-character-class -- these are what is taken out
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb]|[\u{e0000}-\u{e0fff}]|(?<![\u0600-\u0fff\u{1f000}-\u{1ffff}\u2600-\u27bf])[\u200c\u200d]/gu;
export const plainText = (value) =>
  value
    .replaceAll('\r\n', '\n')
    .replaceAll(/[\r\u2028\u2029\u0085]/gu, '\n')
    .replaceAll(HIDDEN, '')
    .toWellFormed();
/** One line of text, cut to so many characters, never in half of one. */
const line = (value, most) =>
  cut(plainText(value).replaceAll(/\s+/gu, ' ').trim(), most).trim();
const cut = (value, most) => value.slice(0, most).toWellFormed();

const HEX = /^[0-9A-Fa-f]{2}$/u;
/** Quoted-printable (`_` for a space only in a header). */
function unquoted(text, inHeader) {
  const out = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf('=', from);
    if (at < 0) break;
    out.push(text.slice(from, at));
    const next = text.slice(at + 1, at + 3);
    if (HEX.test(next)) {
      out.push(String.fromCharCode(Number.parseInt(next, 16)));
      from = at + 3;
    } else if (next === '\r\n') from = at + 3;
    else if (next.startsWith('\n')) from = at + 2;
    else {
      out.push('=');
      from = at + 1;
    }
  }
  out.push(text.slice(from));
  const whole = out.join('');
  return inHeader ? whole.replaceAll('_', ' ') : whole;
}
const ofBase64 = (text) => Buffer.from(text, 'base64').toString('latin1');

/** The words of a header: encoded words (RFC 2047), and what is written as it
 * is. Two encoded words side by side are one text, also inside a character. */
function headerWords(value, notes) {
  const out = [];
  let held = null;
  const flush = () => {
    if (held) out.push(decoded(held.bytes, held.charset, notes));
    held = null;
  };
  const pattern =
    /=\?([\w.:-]{1,40})(?:\*[\w-]{0,20})?\?([BbQq])\?([^?\s]{0,2000})\?=/gu;
  let from = 0;
  for (const found of value.matchAll(pattern)) {
    const between = value.slice(from, found.index);
    if (between.trim() !== '' || !held) {
      flush();
      if (between) out.push(decoded(between, null, notes));
    }
    const charset = found[1].toLowerCase();
    const bytes =
      found[2].toLowerCase() === 'b'
        ? ofBase64(found[3])
        : unquoted(found[3], true);
    if (held?.charset === charset) held.bytes += bytes;
    else {
      flush();
      held = { charset, bytes };
    }
    from = found.index + found[0].length;
  }
  flush();
  if (from < value.length) out.push(decoded(value.slice(from), null, notes));
  return out.join('');
}

// ---------------------------------------------------------------------------
// Heads.
// ---------------------------------------------------------------------------
/** Head and body; without an empty line everything is the head. */
function halves(text) {
  if (text.startsWith('\r\n')) return ['', text.slice(2)];
  if (text.startsWith('\n')) return ['', text.slice(1)];
  const a = text.indexOf('\r\n\r\n');
  const b = text.indexOf('\n\n');
  if (a < 0 && b < 0) return [text, ''];
  return a >= 0 && (b < 0 || a < b)
    ? [text.slice(0, a), text.slice(a + 4)]
    : [text.slice(0, b), text.slice(b + 2)];
}
function fieldsOf(head) {
  const fields = [];
  for (const one of head.slice(0, HEAD_BYTES).split('\n')) {
    const text = one.endsWith('\r') ? one.slice(0, -1) : one;
    if (/^[ \t]/u.test(text)) {
      fields.at(-1)?.value.push(' ', text.slice(1));
      continue;
    }
    const colon = text.indexOf(':');
    if (colon < 1 || colon > 100) continue;
    if (fields.length >= HEAD_FIELDS) break;
    fields.push({
      name: text.slice(0, colon).trim().toLowerCase(),
      value: [text.slice(colon + 1)],
    });
  }
  return fields.map(({ name, value }) => ({ name, value: value.join('') }));
}
const all = (fields, name) =>
  fields.flatMap((one) => (one.name === name ? [one.value.trim()] : []));

/** `text/plain; charset="x"; name*0*=...`: the value and its parameters. */
function withParameters(value, notes) {
  const pieces = [];
  let piece = '';
  let quoted = false;
  for (let at = 0; at < value.length && at < 20_000; at += 1) {
    const sign = value[at];
    if (quoted && sign === '\\') {
      at += 1;
      piece += value[at] ?? '';
    } else if (sign === '"') quoted = !quoted;
    else if (sign === ';' && !quoted) {
      pieces.push(piece);
      piece = '';
    } else piece += sign;
  }
  pieces.push(piece);
  const plain = new Map();
  const parted = new Map();
  for (const one of pieces.slice(1, 60)) {
    const equal = one.indexOf('=');
    if (equal < 1) continue;
    const key = one.slice(0, equal).trim().toLowerCase();
    const said = one.slice(equal + 1).trim();
    const more = /^([^*]{1,60})\*(?:(\d{1,2})(\*)?)?$/u.exec(key);
    if (!more) {
      if (!plain.has(key)) plain.set(key, said);
      continue;
    }
    const parts = parted.get(more[1]) ?? [];
    parts.push({
      no: Number(more[2] ?? 0),
      coded: more[2] === undefined || more[3] === '*',
      said,
    });
    parted.set(more[1], parts);
  }
  for (const [key, parts] of parted) {
    parts.sort((a, b) => a.no - b.no);
    let charset = null;
    const bytes = parts
      .map(({ coded, said }, index) => {
        let text = said;
        if (coded && index === 0) {
          const named = /^([^']{0,40})'[^']{0,40}'/u.exec(text);
          if (named) {
            charset = named[1];
            text = text.slice(named[0].length);
          }
        }
        return coded
          ? text.replaceAll(/%([0-9A-Fa-f]{2})/gu, (_, hex) =>
              String.fromCharCode(Number.parseInt(hex, 16)),
            )
          : text;
      })
      .join('');
    plain.set(key, decoded(bytes, charset, notes));
  }
  return {
    value: pieces[0].trim().toLowerCase(),
    parameters: plain,
    /** Its words: RFC 2231 is read already, everything else as a header is. */
    said: (key) =>
      !plain.has(key) || parted.has(key)
        ? plain.get(key)
        : headerWords(plain.get(key), notes),
  };
}

const ADDRESS =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?=.{3,253}$)[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+$/u;
/** The one mailbox of a From field, or null: several are no sender, and neither
 * is a field that does not close or goes on behind the address. Commas and
 * brackets inside quotes and comments are none. */
function mailboxOf(value, notes) {
  if (value.length > 5_000) return null;
  let quoted = false;
  let comment = 0;
  let inside = null;
  let words = '';
  const addresses = [];
  for (let at = 0; at < value.length; at += 1) {
    const sign = value[at];
    if (sign === '\\' && (quoted || comment)) {
      at += 1;
      if (quoted) words += value[at] ?? '';
    } else if (comment) comment += sign === '(' ? 1 : sign === ')' ? -1 : 0;
    else if (sign === '"') quoted = !quoted;
    else if (quoted) words += sign;
    else if (sign === '(') comment = 1;
    else if (sign === '<' && inside === null) inside = '';
    else if (sign === '>' && inside !== null) {
      addresses.push(inside.trim());
      inside = null;
    } else if (inside !== null) inside += sign;
    else if (sign === ',' || sign === ';') return null;
    else if (addresses.length && !/\s/u.test(sign)) return null;
    else words += sign;
  }
  if (quoted || comment || inside !== null) return null;
  const bare = words.trim();
  if (addresses.length === 0 && ADDRESS.test(bare))
    return { address: bare, name: null };
  if (addresses.length !== 1 || !ADDRESS.test(addresses[0])) return null;
  const name = line(headerWords(bare, notes), 200);
  return { address: addresses[0], name: name || null };
}

/** One Authentication-Results line as its grammar has it (RFC 8601): parts
 * between semicolons, each of words, a word with its first bare `=`. Quotes and
 * comments are read, never searched. Null: it does not close, is no such line, or
 * holds a quote inside a comment: where that comment ends is then the sender's to say. */
function partsOfCheck(value) {
  if (value.length > 10_000) return null;
  const parts = [[]];
  let word = null;
  /** Between two words; a sign `=` still joins what stands around it. */
  let gap = true;
  let quoted = false;
  let comment = 0;
  for (let at = 0; at < value.length; at += 1) {
    let sign = value[at];
    let bare = !quoted;
    if (quoted || comment) {
      if (sign === '\\') {
        at += 1;
        if (at >= value.length) return null;
        sign = value[at];
      } else if (quoted && sign === '"') {
        quoted = false;
        continue;
      } else if (sign === '"') return null;
      else if (comment) comment += sign === '(' ? 1 : sign === ')' ? -1 : 0;
      if (!quoted) continue;
      bare = false;
    } else if (sign === '(') {
      comment = 1;
      gap = true;
      continue;
    } else if (sign === ')' || sign === '\\') return null;
    else if (/\s/u.test(sign)) {
      gap = true;
      continue;
    } else if (sign === ';') {
      parts.push([]);
      word = null;
      continue;
    }
    if (bare && sign === '=' && word && word.value === null) {
      word.value = '';
      gap = true;
      continue;
    }
    if (!word || (gap && word.value !== '')) {
      word = { key: '', value: null };
      parts.at(-1).push(word);
    }
    gap = false;
    if (bare && sign === '"') quoted = true;
    else if (word.value === null) word.key += sign;
    else word.value += sign;
  }
  return quoted || comment ? null : parts;
}

/** The domain of an address or a domain: everything after its last @. */
const domainOf = (address) =>
  address
    .slice(address.lastIndexOf('@') + 1)
    .toLowerCase()
    .replace(/\.$/u, '');

/** What one line says of the domain in From. */
function sayingOf(value, domain) {
  const parts = partsOfCheck(value);
  // What cannot be read vouches for nobody; that somebody failed still counts.
  if (!parts)
    return {
      by: null,
      check: /\bdmarc\b[^;=]{0,200}=\s*fail/iu.test(value) ? 'failed' : 'none',
    };
  const [first] = parts;
  // Some services leave their name out and begin with a result.
  const named = first[0]?.value === null ? first[0].key.toLowerCase() : null;
  const by = named && /^[a-z0-9._-]{1,253}$/u.test(named) ? named : null;
  const results = (named === null ? parts : parts.slice(1)).flatMap(
    ([head, ...rest]) => {
      if (!head || head.value === null) return [];
      const told = (key) =>
        rest.filter((one) => one.key.toLowerCase() === key && one.value);
      const method = head.key.split('/')[0].toLowerCase();
      const whose =
        method === 'dmarc'
          ? told('header.from')
          : method === 'spf'
            ? told('smtp.mailfrom')
            : told('header.d').length
              ? told('header.d')
              : told('header.i');
      return [
        {
          method,
          result: head.value.toLowerCase(),
          named: whose.length > 0,
          // This very domain: where a public ending begins is nobody's guess here.
          own:
            domain !== null &&
            whose.length === 1 &&
            domainOf(whose[0].value) === domain &&
            rest.every((one) => one.value !== null),
        },
      ];
    },
  );
  const dmarc = results.filter((one) => one.method === 'dmarc');
  const others = results.filter(({ method }) => /^(?:spf|dkim)$/u.test(method));
  const passes = others.filter((one) => one.result === 'pass');
  const fails = others.filter(({ result }) => /^(?:soft)?fail$/u.test(result));
  // Judged twice, or for another sender than the one read here: no pass.
  const sure =
    domain !== null &&
    dmarc.length <= 1 &&
    dmarc.every((one) => one.own || !one.named);
  const check = dmarc.some((one) => one.result === 'fail')
    ? 'failed'
    : sure && dmarc[0]?.result === 'pass'
      ? 'passed'
      : fails.some((one) => one.own)
        ? 'failed'
        : sure && passes.some((one) => one.own)
          ? 'passed'
          : fails.length && !passes.length
            ? 'failed'
            : 'none';
  return { by, check };
}

/** What the receiving service says of the sender, and whose line it says it is.
 * The topmost line alone vouches: everything below it may be the sender's own,
 * and so may this one where the service writes none, so a "passed" counts only
 * for whoever knows the name their service signs with. It counts for the very
 * domain in From (the rule of DMARC, at its strictest), and only in a head that
 * was read whole and says each thing once: a signature holds for one of two. */
function checkOf(head, fields, from) {
  const lines = all(fields, 'authentication-results');
  if (!lines.length) return { check: 'none', checkBy: null };
  const domain = from === null ? null : domainOf(from);
  const { by, check } = sayingOf(lines[0], domain);
  const failed =
    check === 'failed' ||
    (by !== null &&
      lines.slice(1, 20).some((line) => {
        const lower = sayingOf(line, domain);
        return lower.by === by && lower.check === 'failed';
      }));
  const whole = head.length <= HEAD_BYTES && fields.length < HEAD_FIELDS;
  const once = ['from', 'subject', 'date', 'message-id', 'content-type'].every(
    (name) => all(fields, name).length <= 1,
  );
  return {
    check: failed ? 'failed' : whole && once ? check : 'none',
    checkBy: by,
  };
}

/** An answer a machine wrote, or mail that came back (RFC 3834, RFC 5321). */
const isAutomatic = (fields) =>
  all(fields, 'auto-submitted').some(
    (value) => !/^no\b/iu.test(value) && value !== '',
  ) ||
  all(fields, 'return-path')[0]?.replaceAll(/\s/gu, '') === '<>' ||
  all(fields, 'precedence').some((value) => /^auto_reply\b/iu.test(value));

/** The moment its own Date names, or null. */
function writtenAt(fields) {
  const said = (all(fields, 'date')[0] ?? '').slice(0, 100);
  const at = /^(?:[A-Za-z]{3},? )?\d{1,2} [A-Za-z]{3} \d{4} [\d:]{5,8} /u.test(
    said,
  )
    ? Date.parse(said.replace(/\(.*$/u, ''))
    : Number.NaN;
  return Number.isFinite(at) && at > 0 && at < 4e12
    ? new Date(at).toISOString()
    : null;
}

/** Our own IDs: 32 signs of 0-9 and a-f before the @. The nearest first. */
function answersOf(fields) {
  const ids = (name) =>
    all(fields, name).flatMap((value) =>
      [
        ...value.slice(0, 65_536).matchAll(/<([0-9a-f]{32})@[^<>\s]{1,253}>/gu),
      ].map((found) => found[1]),
    );
  return [
    ...new Set([...ids('in-reply-to'), ...ids('references').reverse()]),
  ].slice(0, 50);
}

// ---------------------------------------------------------------------------
// HTML, for its words.
// ---------------------------------------------------------------------------
const SILENT = new Set([
  ...['script', 'style', 'head', 'title', 'template', 'noscript', 'svg'],
  ...['iframe', 'object', 'textarea', 'select'],
]);
const BREAKS = new Set([
  ...['br', 'p', 'div', 'tr', 'table', 'ul', 'ol', 'li', 'hr', 'blockquote'],
  ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'section', 'article'],
]);
const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  euro: '€',
  pound: '£',
  copy: '©',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
};
const withoutEntities = (text) =>
  text.replaceAll(
    /&(?:#(\d{1,7})|#[xX]([0-9A-Fa-f]{1,6})|([A-Za-z]{2,8}));/gu,
    (whole, ten, sixteen, name) => {
      if (name !== undefined) return ENTITIES[name] ?? whole;
      const code = ten ? Number(ten) : Number.parseInt(sixteen, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    },
  );
export function wordsOfHtml(html) {
  const out = [];
  let silent = null;
  let at = 0;
  /** Once a quote never closed, quotes count no more: else each tag after it
   * would look through the whole rest. */
  let quotes = true;
  const say = (text) => {
    if (!silent) out.push(withoutEntities(text).replaceAll(/\s+/gu, ' '));
  };
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) {
      say(html.slice(at));
      break;
    }
    say(html.slice(at, open));
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      if (end < 0) break;
      at = end + 3;
      continue;
    }
    const tag = /^<(\/?)([A-Za-z][A-Za-z0-9]{0,20})/u.exec(
      html.slice(open, open + 24),
    );
    if (!tag && !/^<[!?/]/u.test(html.slice(open, open + 2))) {
      say('<');
      at = open + 1;
      continue;
    }
    // A bracket inside a quoted value does not end the tag.
    let end = open + 1;
    let quote = '';
    for (; end < html.length; end += 1) {
      const sign = html[end];
      if (quote) {
        if (sign === quote) quote = '';
      } else if (quotes && (sign === '"' || sign === "'")) quote = sign;
      else if (sign === '>') break;
    }
    // A quote that never closes would swallow the rest.
    if (end >= html.length) {
      const plain = html.indexOf('>', open);
      if (plain < 0) break;
      quotes = false;
      end = plain;
    }
    at = end + 1;
    if (!tag) continue;
    const name = tag[2].toLowerCase();
    if (silent) {
      if (tag[1] && name === silent) silent = null;
    } else if (!tag[1] && SILENT.has(name)) {
      if (html[end - 1] !== '/') silent = name;
    } else if (BREAKS.has(name)) out.push('\n');
    else if (name === 'td' || name === 'th') out.push(' ');
  }
  return out
    .join('')
    .replaceAll(/[ \t]*\n[ \t]*/gu, '\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim();
}

// ---------------------------------------------------------------------------
// The body.
// ---------------------------------------------------------------------------
/** What stands between the lines of a boundary, in latin1. */
function between(body, boundary) {
  const mark = `--${boundary}`;
  const parts = [];
  let began = -1;
  let from = 0;
  for (;;) {
    const at = body.indexOf(mark, from);
    if (at < 0) break;
    from = at + mark.length;
    if (at > 0 && body[at - 1] !== '\n') continue;
    const last = body.startsWith('--', from);
    let after = last ? from + 2 : from;
    while (body[after] === ' ' || body[after] === '\t') after += 1;
    if (body[after] === '\r') after += 1;
    if (after < body.length && body[after] !== '\n') continue;
    if (began >= 0) {
      let end = at - 1;
      if (body[end - 1] === '\r') end -= 1;
      parts.push(body.slice(began, Math.max(began, end)));
    }
    began = after + 1;
    if (last) return parts;
  }
  // It was cut off: what is there is still read.
  if (began >= 0) parts.push(body.slice(began));
  return parts;
}
const KINDS = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/x-png': 'image/png',
  'application/x-pdf': 'application/pdf',
};
const fileName = (value) =>
  line(value.replaceAll('\\', '/').split('/').at(-1) ?? '', 200);

function bodyOf(message, limits, notes) {
  const files = [];
  let parts = 0;
  let moreFiles = 0;
  let keptBytes = 0;
  let kept = 0;
  const bytesOf = (body, encoding) =>
    encoding === 'base64'
      ? ofBase64(body)
      : encoding === 'quoted-printable'
        ? unquoted(body, false)
        : body;
  const file = (name, type, bytes, inText) => {
    if (files.length >= NAMED_FILES) {
      moreFiles += 1;
      return;
    }
    const size = bytes.length;
    const why = inText
      ? 'inText'
      : size > limits.fileBytes
        ? 'tooLarge'
        : kept >= limits.files || keptBytes + size > limits.filesBytes
          ? 'tooMany'
          : null;
    if (!why) {
      kept += 1;
      keptBytes += size;
    }
    files.push({
      name,
      type,
      size,
      digest: createHash('sha256').update(bytes, 'latin1').digest('hex'),
      bytes: why ? null : Buffer.from(bytes, 'latin1').toString('base64'),
      why,
    });
  };
  /** The words of one part and everything under it. */
  const read = (text, level, within) => {
    parts += 1;
    const [head, body] = halves(text);
    const fields = fieldsOf(head);
    const content = withParameters(
      all(fields, 'content-type')[0] ?? 'text/plain',
      notes,
    );
    const { value: type, parameters } = content;
    const disposition = withParameters(
      all(fields, 'content-disposition')[0] ?? '',
      notes,
    );
    const boundary = parameters.get('boundary');
    if (type.startsWith('multipart/') && boundary && boundary.length <= 200) {
      if (level >= limits.levels) {
        notes.add('deep');
        return '';
      }
      const own = between(body, boundary);
      const said = [];
      for (const one of own) {
        if (parts >= limits.parts) {
          notes.add('deep');
          break;
        }
        const [oneHead] = halves(one);
        const { value: kind } = withParameters(
          all(fieldsOf(oneHead), 'content-type')[0] ?? 'text/plain',
          notes,
        );
        said.push({ kind, text: read(one, level + 1, type) });
      }
      if (type !== 'multipart/alternative')
        return said
          .map((one) => one.text)
          .filter(Boolean)
          .join('\n\n');
      // The same words several times: the plain ones, else the first that has any.
      return (
        said.find((one) => one.kind === 'text/plain' && one.text.trim())
          ?.text ??
        said.find((one) => one.text.trim())?.text ??
        ''
      );
    }
    const encoding = (all(fields, 'content-transfer-encoding')[0] ?? '')
      .trim()
      .toLowerCase();
    const bytes = bytesOf(body, encoding);
    const named = disposition.said('filename') ?? content.said('name');
    const attached = disposition.value === 'attachment';
    if (
      !attached &&
      named === undefined &&
      (type === 'text/plain' || type === 'text/html' || type === '')
    ) {
      const words = decoded(bytes, parameters.get('charset'), notes);
      return type === 'text/html' ? wordsOfHtml(words) : words;
    }
    file(
      fileName(named ?? ''),
      line(KINDS[type] ?? type, 100),
      bytes,
      // A picture that the HTML shows between its words, such as a logo.
      within === 'multipart/related' &&
        !attached &&
        type.startsWith('image/') &&
        all(fields, 'content-id').length > 0,
    );
    return '';
  };
  const text = read(message, 0, null);
  return { text, files, moreFiles };
}

export function readMailParts(
  bytes,
  { headOnly = false, limits = MAIL_PART_LIMITS } = {},
) {
  const message = Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    Math.min(bytes.byteLength, limits.messageBytes),
  ).toString('latin1');
  const notes = new Set(headOnly ? ['headOnly'] : []);
  const [head] = halves(message);
  const fields = fieldsOf(head);
  const senders = all(fields, 'from');
  const sender = senders.length === 1 ? mailboxOf(senders[0], notes) : null;
  if (senders.length > 1 || (senders.length === 1 && !sender))
    notes.add('severalSenders');
  const subject = line(
    headerWords(all(fields, 'subject')[0] ?? '', notes),
    300,
  );
  const { text, files, moreFiles } = headOnly
    ? { text: '', files: [], moreFiles: 0 }
    : bodyOf(message, limits, notes);
  const words = plainText(text).trim();
  if (words.length > limits.textLength) notes.add('textCut');
  return {
    from: sender?.address ?? null,
    fromName: sender?.name ?? null,
    subject: subject || null,
    text: cut(words, limits.textLength),
    textDigest: createHash('sha256').update(words, 'utf8').digest('hex'),
    notes: [...notes],
    files,
    moreFiles,
    answers: answersOf(fields),
    ...checkOf(head, fields, sender?.address ?? null),
    automatic: isAutomatic(fields),
    writtenAt: writtenAt(fields),
    messageId: line(all(fields, 'message-id')[0] ?? '', 1_000) || null,
  };
}
