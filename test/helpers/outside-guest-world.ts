/**
 * OUTSIDE-1, guests of the public site: the shop of the site, whose machines and
 * jobs people may keep, the guest's own login, and the installer's word for
 * baskets. Hosts, companies and record types are made up.
 */
import { randomBytes } from 'node:crypto';

import pg from 'pg';

import type { GuestSaid } from '../../apps/api/src/site-guest.js';
import type { BasketAnswer } from '../../apps/api/src/site-pages.js';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { FIND_VIEW, siteWorld, WEST } from './outside-site-world.js';

export const guestUrl = (connection: pg.PoolConfig): string =>
  `postgresql://north_star_guest@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;

export async function guestWorld(admin: pg.Pool, connection: pg.PoolConfig) {
  const w = await siteWorld(admin, connection);
  const guest = new pg.Pool({
    ...connection,
    user: 'north_star_guest',
    max: 2,
  });
  guest.on('error', () => undefined);
  const word = async (opened: boolean) =>
    void (await recordStaffKinds(admin, w.scope, opened, {
      kinds: ['outsideBasket'],
      ruling: 'test ruling: the owner on outsideBasket',
    }));
  const one = async <T>(call: string, values: readonly unknown[]) =>
    (
      await guest.query<{ answer: T }>(`SELECT platform.${call} AS answer`, [
        ...values,
      ])
    ).rows[0]!.answer;
  await word(true);
  const begin = (
    record: string | null,
    {
      key = randomBytes(32),
      view = FIND_VIEW,
      host = WEST,
      of = w.number,
    } = {},
  ) =>
    one<GuestSaid>('guest_begin($1,$2,$3,$4,$5)', [
      host,
      of,
      key,
      view,
      record,
    ]);
  return {
    ...w,
    guest,
    basketWord: word,
    begin,
    /** A guest who kept this record. */
    came: async (record: string, at: Parameters<typeof begin>[1] = {}) => {
      const key = randomBytes(32);
      const said = await begin(record, { ...at, key });
      if (said !== 'kept') throw new Error(said);
      return key;
    },
    keep: (
      key: Buffer,
      record: string,
      many: number | null = null,
      { view = FIND_VIEW, host = WEST, of = w.number } = {},
    ) =>
      one<GuestSaid>('guest_keep($1,$2,$3,$4,$5,$6)', [
        host,
        of,
        key,
        view,
        record,
        many,
      ]),
    kept: (key: Buffer | null, host = WEST, of = w.number) =>
      one<BasketAnswer | null>('guest_kept($1,$2,$3)', [host, of, key]),
    empty: (key: Buffer, host = WEST) =>
      one<unknown>('guest_empty($1,$2)', [host, key]),
    /** What stands of one key: how old its last use is made, by the installer. */
    lastUsed: (key: Buffer, ago: string) =>
      admin.query(
        'UPDATE platform.outside_guests SET last_visit=clock_timestamp()-$2::interval WHERE key_digest=sha256($1)',
        [key, ago],
      ),
    end: async () => {
      await guest.end();
      await w.end();
    },
  };
}
export type GuestWorld = Awaited<ReturnType<typeof guestWorld>>;
export const linesOf = (kept: BasketAnswer | null) =>
  kept?.state === 'open'
    ? kept.lines.map(({ record, many, fields }) => [
        record,
        many,
        fields?.[0]?.value ?? null,
      ])
    : null;
