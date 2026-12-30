/**
 * CODE-ROOM-1: the only way out of a room: standard input and output. A message
 * is a length of four bytes, one letter that says what it is, and text. Reading
 * and writing wait, so a room does nothing beside its one question.
 */
import { Buffer } from 'node:buffer';
import { readSync, writeSync } from 'node:fs';

// Not by import: that would open the standard input for itself.
const { process } = globalThis;

/** One reading or writing, waited for where the pipe itself does not wait. */
function waited(work) {
  for (;;)
    try {
      return work();
    } catch (error) {
      if (error.code !== 'EAGAIN') throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1);
    }
}

function read(length) {
  const bytes = Buffer.alloc(length);
  for (let at = 0; at < length;) {
    const got = waited(() => readSync(0, bytes, at, length - at, null));
    if (got === 0) process.exit(0); // Nobody asks any more.
    at += got;
  }
  return bytes;
}

/** Its one question. */
export const theQuestion = () =>
  JSON.parse(read(read(4).readUInt32BE(0)).subarray(1).toString('utf8'));

/** `w` it is ready and waits, `b` its program begins, `o` what came of it. */
export function say(letter, text = '') {
  const body = Buffer.from(letter + text);
  const all = Buffer.alloc(4 + body.length);
  all.writeUInt32BE(body.length, 0);
  body.copy(all, 4);
  for (let at = 0; at < all.length;)
    at += waited(() => writeSync(1, all, at, all.length - at));
}
