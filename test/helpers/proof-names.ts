/**
 * PROOF-1: the names, times and words its scenarios share. Nothing here opens
 * a world, so a unit test may read them.
 */
import assert from 'node:assert/strict';

import { resolveTypedEntry } from '../../packages/canonical-model/src/date-time-field.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';

export type Json = Record<string, unknown>;
export const N = 'northstar.app:';
export const ZONE = 'America/Edmonton';
export const entity = (local: string) => `${N}entity.${local}`;
export const field = (local: string) => `${N}field.${local}`;
export const relation = (local: string) => `${N}relation.${local}`;
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** The instant of a wall-clock time in the company's zone. */
export const at = (civil: string) => {
  const read = resolveTypedEntry(civil, ZONE);
  assert.ok(read.status === 'resolved', civil);
  return Date.parse(read.instant);
};
export const when = (civil: string) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil,
  zone: ZONE,
});
export const words = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;|&#34;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ');

/** A booking step's answer. */
export interface Booked {
  readonly bookingId: string;
  readonly revision: number;
}
export type Input = Record<string, ImmutableJsonValue>;
