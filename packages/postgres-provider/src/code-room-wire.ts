/**
 * CODE-ROOM-1: what goes over the one socket between a caller and the keeper of
 * the rooms, and between the keeper and a room: a length of four bytes, one
 * letter and text, to a limit. One connection carries one question and one
 * answer, so an answer cannot be somebody else's. Never Node's own channel
 * between processes: it would unpack what a room sends.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Readable } from 'node:stream';

import { z } from 'zod';

import { COMPANY_CODE_LIMITS } from '../../canonical-model/src/company-code.js';

/** The engine file that a room loads, and its package. */
export const ENGINE_FILE = createRequire(import.meta.url).resolve(
  'quickjs-emscripten',
);
const engineVersion = (
  JSON.parse(
    readFileSync(join(dirname(ENGINE_FILE), '..', 'package.json'), 'utf8'),
  ) as { version: string }
).version;
/** Caller and keeper refuse each other when this differs: an update restarts
 * both, and a run is never worked out by another engine than its caller has. */
export const ROOM_VERSION = `northstar.code-room/v1 quickjs/${engineVersion} node/${process.versions.node}`;

const MEGABYTE = 1024 * 1024;
/** A program and its input as JSON inside JSON: a character may take six. */
export const MOST_ASKED_BYTES = 16 * MEGABYTE;
export const MOST_ANSWERED_BYTES = 6 * MEGABYTE;

const count = (most: number) => z.int().min(1).max(most);
const asker = {
  version: z.string(),
  /** A mark, never who it is. */
  company: z.string().regex(/^[0-9a-f]{64}$/u),
  rank: z.enum(['save', 'page', 'background']),
  waitMs: z.int().min(0).max(30_000),
};
export const RoomAsk = z.discriminatedUnion('kind', [
  z.strictObject({ version: z.string(), kind: z.literal('health') }),
  z.strictObject({
    ...asker,
    kind: z.literal('run'),
    executable: z.string(),
    input: z.string(),
    instructionBudget: count(COMPANY_CODE_LIMITS.ticks),
    wallMs: count(COMPANY_CODE_LIMITS.runMs),
    heapBytes: count(COMPANY_CODE_LIMITS.heapBytes),
    maximumOutputBytes: count(MEGABYTE),
    maximumDepth: count(256),
  }),
  z.strictObject({
    ...asker,
    kind: z.literal('step'),
    executable: z.string(),
    input: z.string(),
    cpuMs: count(1_000),
    legacyWait: z.boolean(),
    traceMethods: z.array(z.string().max(64)).max(1_024).optional(),
    maximumCallBytes: count(64 * 1024),
  }),
  z.strictObject({
    ...asker,
    kind: z.literal('compile'),
    ask: z.unknown(),
    wallMs: count(60_000),
  }),
]);
export type RoomAsk = z.infer<typeof RoomAsk>;

export const RoomHealth = z.strictObject({
  ready: z.int(),
  running: z.int(),
  waiting: z.int(),
  answered: z.int(),
  stopped: z.int(),
});
export type RoomHealth = z.infer<typeof RoomHealth>;

/** What the keeper says; after `outcome` the room's text follows, unread. */
export const KeeperSays = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.enum([
      'outcome',
      /** Its time was over: the room was destroyed. */
      'time-limit',
      /** The room ended or said nonsense after its program began. */
      'ended',
      /** No place in time, no room, or one that ended because all rooms
       * together had no memory left: no word about the program. */
      'no-room',
      'other-version',
    ]),
    waitedMs: z.number().min(0),
  }),
  z.strictObject({ kind: z.literal('health'), health: RoomHealth }),
]);
export type KeeperSays = z.infer<typeof KeeperSays>;

export function framed(letter: string, text: string): Buffer {
  const body = Buffer.from(letter + text);
  const all = Buffer.allocUnsafe(4 + body.length);
  all.writeUInt32BE(body.length, 0);
  body.copy(all, 4);
  return all;
}

/**
 * Calls `each` with every whole message of a stream. A length over `most`, or
 * under one letter, ends the hearing with `broken` before any of it is kept.
 */
export function hear(
  stream: Readable,
  most: () => number,
  each: (letter: string, body: Buffer) => void,
  broken: () => void,
): void {
  let parts: Buffer[] = [];
  let held = 0;
  let deaf = false;
  stream.on('data', (part: Buffer) => {
    if (deaf) return;
    parts.push(part);
    held += part.length;
    while (!deaf && held >= 4) {
      if (parts[0]!.length < 4) parts = [Buffer.concat(parts)];
      const length = parts[0]!.readUInt32BE(0);
      if (length < 1 || length > most() + 1) {
        deaf = true;
        parts = [];
        broken();
        return;
      }
      if (held < 4 + length) return;
      const all = Buffer.concat(parts);
      parts = all.length > 4 + length ? [all.subarray(4 + length)] : [];
      held -= 4 + length;
      each(String.fromCharCode(all[4]!), all.subarray(5, 4 + length));
    }
  });
}
