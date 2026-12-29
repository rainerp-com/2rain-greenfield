/**
 * MAIL-1: the one writer of an email as it goes over the line (RFC 5322), for
 * every sender. Plain words, at most one file, one receiver. Every part is
 * encoded here, and a header can hold no line break: what a person typed never
 * becomes a second header or a second receiver.
 */
import { randomBytes } from 'node:crypto';

import { isEmailAddress } from '../../canonical-model/src/document-email.js';

export interface MailMessage {
  /** `<128 random bits>@<domain>`, the same at every attempt. */
  readonly messageId: string;
  readonly from: { readonly address: string; readonly name: string | null };
  readonly to: string;
  /** Where answers go, where that is not the address it comes from. */
  readonly answersTo: string | null;
  readonly subject: string;
  /** With the signature under them, as the person read them. */
  readonly words: string;
  readonly file: {
    readonly name: string;
    readonly contentType: string;
    readonly bytes: Uint8Array;
  } | null;
  readonly at: Date;
}

const CRLF = '\r\n';
const MESSAGE_ID = /^[0-9a-f]{32}@[A-Za-z0-9.-]{3,190}$/u;
const CONTENT_TYPE = /^[a-z]+\/[a-z0-9.+-]+$/u;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;

/** One word of RFC 2047 holds 75 characters: 45 bytes in base64. */
const WORD_BYTES = 45;
function encodedWords(text: string): string {
  const words: string[] = [];
  let part = '';
  for (const character of text) {
    if (Buffer.byteLength(part + character, 'utf8') > WORD_BYTES) {
      words.push(part);
      part = '';
    }
    part += character;
  }
  if (part) words.push(part);
  return words
    .map(
      (word) => `=?UTF-8?B?${Buffer.from(word, 'utf8').toString('base64')}?=`,
    )
    .join(`${CRLF} `);
}
const asciiLine = (text: string) => /^[\x20-\x7e]*$/u.test(text);
const headerText = (text: string): string =>
  // Something that reads like an encoded word is encoded, so it stays a text.
  asciiLine(text) && !text.includes('=?') && text.length <= 200
    ? text
    : encodedWords(text);
const displayName = (name: string): string =>
  asciiLine(name) && !name.includes('=?')
    ? `"${name.replaceAll(/["\\]/gu, '\\$&')}"`
    : encodedWords(name);

/** Quoted-printable (RFC 2045, 6.7): lines of 76, nothing a server would touch. */
function quotedPrintable(text: string): string {
  return text
    .replaceAll(/\r\n?/gu, '\n')
    .split('\n')
    .map((line) => {
      const bytes = Buffer.from(line, 'utf8');
      let out = '';
      let width = 0;
      bytes.forEach((byte, at) => {
        const last = at === bytes.length - 1;
        const plain =
          (byte > 32 &&
            byte < 127 &&
            byte !== 61 &&
            !(byte === 46 && !width)) ||
          (byte === 32 && !last);
        const piece = plain
          ? String.fromCharCode(byte)
          : `=${byte.toString(16).toUpperCase().padStart(2, '0')}`;
        if (width + piece.length > 75) {
          out += `=${CRLF}`;
          width = 0;
          // A dot that begins a line is encoded like the first one.
          if (piece === '.') {
            out += '=2E';
            width = 3;
            return;
          }
        }
        out += piece;
        width += piece.length;
      });
      return out;
    })
    .join(CRLF);
}
const base64Lines = (bytes: Uint8Array): string =>
  (
    Buffer.from(bytes)
      .toString('base64')
      .match(/.{1,76}/gu) ?? []
  ).join(CRLF);

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  ...['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
  ...['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
];
const two = (value: number) => String(value).padStart(2, '0');
const mailDate = (at: Date): string =>
  `${DAYS[at.getUTCDay()]!}, ${two(at.getUTCDate())} ${MONTHS[at.getUTCMonth()]!} ${String(at.getUTCFullYear())} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}:${two(at.getUTCSeconds())} +0000`;

/** The whole message, every line ended by CRLF. A part that is not what it says
 * it is stops it here, before anything is handed over. */
export function writeMailMessage(message: MailMessage): Buffer {
  const { from, to, answersTo, subject, words, file, messageId, at } = message;
  if (
    ![from.address, to, ...(answersTo === null ? [] : [answersTo])].every(
      isEmailAddress,
    ) ||
    !MESSAGE_ID.test(messageId) ||
    [subject, from.name ?? '', file?.name ?? ''].some((text) =>
      CONTROL.test(text),
    ) ||
    (file && !CONTENT_TYPE.test(file.contentType))
  )
    throw new Error('mail.partRefused');
  const head = [
    `Date: ${mailDate(at)}`,
    `From: ${from.name ? `${displayName(from.name)} <${from.address}>` : from.address}`,
    `To: ${to}`,
    ...(answersTo ? [`Reply-To: ${answersTo}`] : []),
    `Subject: ${headerText(subject)}`,
    `Message-ID: <${messageId}>`,
    'MIME-Version: 1.0',
  ];
  const text = [
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    quotedPrintable(words),
  ];
  if (!file) return Buffer.from([...head, ...text, ''].join(CRLF), 'latin1');
  // `=_` stands in neither encoding, so no part can contain the line.
  const boundary = `=_${randomBytes(18).toString('hex')}`;
  const plainName = file.name.replaceAll(/[^A-Za-z0-9 ._-]/gu, '_');
  const wholeName = encodeURIComponent(file.name).replaceAll(
    /['()*]/gu,
    (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return Buffer.from(
    [
      ...head,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      ...text,
      `--${boundary}`,
      `Content-Type: ${file.contentType}`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${plainName}";`,
      ` filename*=UTF-8''${wholeName}`,
      '',
      base64Lines(file.bytes),
      `--${boundary}--`,
      '',
    ].join(CRLF),
    'latin1',
  );
}
