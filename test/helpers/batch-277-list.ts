/** BATCH-277: the list of the day over the lines that each book a machine
 * (`several-units-steps.ts`), opened and read as its page does it. */
import assert from 'node:assert/strict';

import type { PickSheetView } from '../../apps/web/src/daily-stock.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  managerIsOwner,
  openDailyStock,
  pickListUrl,
} from './daily-stock-world.js';
import { entity, field, N, words, type ProofWorld } from './proof-world.js';
import { UNIT } from './several-units.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

export async function listOfLines(w: ProofWorld, day: string) {
  const { runtime } = w.app;
  const { tenantId, environmentId } = runtime.identity;
  const scope = { tenantId, environmentId };
  await openDailyStock(w.pool, scope, ['pickList']);
  await managerIsOwner({ app: w.app } as never, w.pool, scope);
  const { dailyStock } = runtime;
  const as = <T>(work: (view: never) => Promise<T>) =>
    runtime.entry.run(manager, (view) => work(view as never));
  assert.equal(
    await as((view) =>
      dailyStock.setPart(view, {
        company: COMPANY,
        part: 'pickList',
        itemId: null,
        on: true,
      }),
    ),
    null,
  );
  assert.equal(
    await as((view) =>
      dailyStock.sheet.setSource(
        view,
        COMPANY,
        {
          entityId: entity(UNIT),
          stages: [`${N}state.${UNIT}_agreed`],
          dayField: field(`${UNIT}_starts_at`),
          unitPlaces: {},
        },
        true,
      ),
    ),
    null,
  );
  const sheet = async (place: string | null = null) => {
    const read = await as((view) =>
      dailyStock.sheet.sheet(view, COMPANY, {
        from: day,
        to: day,
        undated: false,
        place,
      }),
    );
    assert.ok(!('withheld' in read), JSON.stringify(read));
    return read as PickSheetView;
  };
  /** [place, what, whose line, why its place is not known] */
  const units = async (place: string | null = null) =>
    (await sheet(place)).groups
      .flatMap((group) =>
        group.units.map((unit) => [
          group.place,
          unit.what,
          unit.record.recordId,
          unit.noPlace ?? null,
        ]),
      )
      .sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  /** The page itself, in words. */
  const page = async () =>
    words(
      await (
        await fetch(pickListUrl(w.app.baseUrl, { from: day, to: day }), manager)
      ).text(),
    );
  const offers = async () =>
    (await as((view) => dailyStock.sheet.offers(view, COMPANY))).filter(
      ({ entityId }) => entityId === entity(UNIT),
    );
  return { sheet, units, page, offers };
}
