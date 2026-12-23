// postgres-suite: postgres-267 (estimate 120 s)
/**
 * SERVICE-DUE-1: generated histories of a meter with several readings a day,
 * new meters, slips of the pen, reasons, corrections and removals, told to the
 * application in order or late. After each step the use it shows is compared
 * with a model that knows the true moment of every reading: it is right, or it
 * is not known, or the reading was refused; never a wrong figure.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DUE } from '../helpers/due-fixture.js';
import {
  history,
  seeded,
  trueUse,
  type Moment,
} from '../helpers/due-histories.js';
import { plusDays, withDueWorld } from '../helpers/due-world.js';

/** Machines with a history of nine readings each. */
const HISTORIES = 40;

test(
  'histories of a meter, told by people',
  { timeout: 900_000 },
  async (t) => {
    await withDueWorld('due-histories', async (w) => {
      const { today } = w;
      const seen = { right: 0, unknown: 0, unseen: 0, refused: 0 };
      const one = async (seed: number) => {
        const { first, told, inOrder } = history(seed, today);
        const any = seeded(seed * 7919);
        const m = await w.add('machine', { name: `History ${String(seed)}` });
        const p = await w.add(
          'plan',
          {
            every_hours: '250',
            last_done: plusDays(today, -60),
            last_hours: String(first),
          },
          { machine: m.recordId },
        );
        const stored = new Map<
          Moment,
          { type: string; record: { recordId: string; revision: number } }
        >();
        const log: string[] = [];
        /** Tells one thing; a refusal in words leaves everything as it was. */
        const tell = async (what: string, act: () => Promise<void>) => {
          const refused = await act().then(
            () => null,
            (error: Error & { code?: string }) => {
              if (error.code !== 'MODULE_METER_READING_REFUSED') throw error;
              return error.message;
            },
          );
          log.push(`${what}${refused === null ? '' : ` REFUSED ${refused}`}`);
          if (refused !== null) seen.refused += 1;
          const use = trueUse(first, [...stored.keys()]);
          const [row] = (
            await w.list({ record: { entityId: DUE.plan, id: p.recordId } })
          ).rows;
          assert.ok(row);
          if (row.use?.used == null) seen.unknown += stored.size ? 1 : 0;
          else if (use === null) seen.unseen += 1;
          else {
            assert.equal(
              row.use.used,
              String(use),
              `a wrong figure, seed ${String(seed)}:\n${log.join('\n')}`,
            );
            seen.right += 1;
          }
          return refused;
        };
        for (const x of told) {
          const type = x.job ? 'job' : 'reading';
          const begins =
            x.meter > 0 && ![...stored.keys()].some((s) => s.meter === x.meter);
          // Told late, a meter whose first reading was refused stays untold:
          // nobody marks a later one as its first.
          if (begins && !inOrder && !x.begins) continue;
          const write = async (reason?: string) => {
            let record = await w.add(
              type,
              {
                [x.job ? 'done_on' : 'read_on']: x.day,
                hours: String(x.typed),
                ...(begins && { new_meter: true }),
                ...(reason && { reason }),
              },
              {
                machine: m.recordId,
                ...(x.job && { plan: p.recordId }),
              },
            );
            if (x.job) {
              record = await w.press('custom_job_action_start', record);
              record = await w.press('custom_job_action_finish', record);
            }
            stored.set(x, { type, record });
          };
          const words = `${String(x.at)}: ${type} ${x.day} meter ${String(x.meter)} ${String(x.typed)}${x.typed === x.truth ? '' : ` (really ${String(x.truth)})`}${begins ? ' new' : ''}`;
          const refused = await tell(words, () => write());
          // A person says why only when that is so: the one before it on this
          // meter was typed too high.
          const last = [...stored.keys()]
            .filter((s) => s.at < x.at && s.meter === x.meter)
            .sort((a, b) => b.at - a.at)[0];
          if (refused?.includes('Say why') && last && last.typed > x.typed)
            await tell(`${words} with a reason`, () => write('Typed wrong'));
          const chance = any(6);
          const known = [...stored];
          const [some, at] = known[any(Math.max(1, known.length))] ?? [];
          if (!some || !at) continue;
          if (chance === 0 && some.typed !== some.truth)
            await tell(`${String(some.at)} corrected`, async () => {
              at.record = await w.edit(at.type, at.record, {
                hours: String(some.truth),
              });
              some.typed = some.truth;
            });
          else if (
            chance === 1 &&
            // Nobody takes away the reading that says the meter is new
            // while others of that meter stand, or are told later.
            (some.meter === 0 ||
              (inOrder &&
                !known.some(([s]) => s !== some && s.meter === some.meter)))
          )
            await tell(`${String(some.at)} taken away`, async () => {
              await w.press(`custom_${at.type}_archive`, at.record);
              stored.delete(some);
            });
        }
      };
      // Machines share nothing, so four are told at a time.
      let next = 1;
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          while (next <= HISTORIES) await one(next++);
        }),
      );
      t.diagnostic(JSON.stringify(seen));
      assert.ok(
        seen.right > 2 * seen.unknown && seen.right > HISTORIES * 4,
        `too little was told to prove anything: ${JSON.stringify(seen)}`,
      );
    });
  },
);
