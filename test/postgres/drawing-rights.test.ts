// postgres-suite: postgres-898 (estimate 200 s)
/**
 * CODE-SCREEN-1 on PostgreSQL, through the served pages: a drawing gets the
 * rows its reader may read, and what is kept from them is said and never
 * guessed at. Ana sees everything; Ben is a technician, kept from the purchase
 * price of machines and to his own jobs. Test words only: the platform's code
 * knows neither machines nor jobs.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  FARE,
  JOB,
  MACHINE,
  releaseWithDrawings,
  VISIT,
} from '../helpers/drawing-rights-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

test('a drawing gets what its reader may read: hidden values, own records, companies, too many rows', async () => {
  const release = await releaseWithDrawings();
  const w = await roleReadsWorldOf('drawing-rights', release);
  const machine = (name: string, company: string = COMPANY) =>
    w.made(
      MACHINE,
      { name, purchase_price: '731.25', sell_price: '900' },
      {},
      w.ana,
      company,
    );
  await machine('Loader');
  await machine('Crane');
  await machine('Machine of B', w.companyB);
  const alpha = await w.made(
    JOB,
    { name: 'Alpha', value: '200' },
    { technician: w.ben.worker },
  );
  const bravo = await w.made(
    JOB,
    { name: 'Bravo', value: '3000' },
    { technician: w.ana.worker },
  );
  await w.made(VISIT, { name: 'First' }, { job: alpha });
  await w.made(VISIT, { name: 'Second' }, { job: bravo });
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
  // The start gave the demo roles their own names again.
  await w.roleKey(w.ben, 'technician');
  try {
    const read = async (
      who: { actor: string },
      type: string,
      more: Record<string, string>,
      company: string = COMPANY,
      headers: Record<string, string> = {},
    ) => {
      const answer = await fetch(
        `${app.baseUrl}/?${new URLSearchParams({
          surface: `${NS}:surface.${type}_list`,
          [`${NS}:parameter.${type}_list_legal_entity_scope`]: company,
          ...more,
        }).toString()}`,
        {
          headers: { cookie: `northstar-demo-actor=${who.actor}`, ...headers },
        },
      );
      return answer.text();
    };
    /** The page, and what its frame draws: the names on the links. */
    const drawn = async (
      who: { actor: string },
      type: string,
      view: string,
      company: string = COMPANY,
      more: Record<string, string> = {},
    ) => {
      const viewId = `${NS}:list_view.custom_${type}_list_${view}`;
      const page = await read(who, type, { view: viewId, ...more }, company);
      const src = /<iframe class="drawing-frame" src="([^"]+)"/u.exec(
        page,
      )?.[1];
      if (!src) return { page, frame: null, names: null };
      const frame = await (
        await fetch(app.baseUrl + src.replaceAll('&amp;', '&'), {
          headers: {
            cookie: `northstar-demo-actor=${who.actor}`,
            'sec-fetch-dest': 'iframe',
            'sec-fetch-site': 'same-origin',
          },
        })
      ).text();
      return {
        page,
        frame,
        names: [...frame.matchAll(/target="_top" title="([^"]+)"/gu)]
          .map((one) => one[1]!)
          .sort(),
      };
    };
    // The look for the drawings itself fails: the list stands, as a table.
    const moved = (from: string, to: string) =>
      w.admin.query(`ALTER TABLE platform.${from} RENAME TO ${to}`);
    await moved('customization_patches', 'away_for_now');
    try {
      const { page, frame } = await drawn(w.ana, MACHINE, 'yard');
      assert.equal(frame, null);
      assert.match(page, /data-record-id=/u);
      assert.match(page, /Loader/u);
    } finally {
      await moved('away_for_now', 'customization_patches');
    }
    // Ana: two machines with their price; nothing of the other company's.
    const hers = await drawn(w.ana, MACHINE, 'yard');
    assert.deepEqual(hers.names, ['Crane', 'Loader'], hers.frame ?? hers.page);
    assert.match(hers.frame!, /Purchase price: 731\.25/u);
    assert.doesNotMatch(hers.page + hers.frame!, /Machine of B/u);
    // Ben: the same two, and the price is "not shown", in no way empty.
    const his = await drawn(w.ben, MACHINE, 'yard');
    assert.deepEqual(his.names, ['Crane', 'Loader'], his.frame ?? his.page);
    assert.match(his.frame!, /Purchase price: not shown/u);
    assert.doesNotMatch(his.page + his.frame!, /731\.25/u);
    // The drawing that cannot do without the price: Ben has the table.
    assert.deepEqual((await drawn(w.ana, MACHINE, 'prices')).names, [
      'Crane',
      'Loader',
    ]);
    const table = await drawn(w.ben, MACHINE, 'prices');
    assert.equal(table.frame, null);
    assert.match(table.page, /rests on something that is not shown to you/u);
    assert.match(table.page, /data-record-id=/u);
    assert.doesNotMatch(table.page, /731\.25/u);
    // A fare whose currency Ben may not see: no amount for him; Ana, who sees
    // it, has both, though a role of the company does not.
    await w.made(FARE, { name: 'Ferry', paid_in: 'EUR', fee: '741.25' });
    const fee = (await drawn(w.ana, FARE, 'till')).frame!;
    assert.match(fee, /Fee: [^<]*741\.25/u, fee.slice(0, 3_000));
    assert.match(fee, /Paid in: EUR/u);
    const noFee = await drawn(w.ben, FARE, 'till');
    assert.deepEqual(noFee.names, ['Ferry'], noFee.frame ?? noFee.page);
    assert.match(noFee.frame!, /Fee: not shown/u);
    assert.doesNotMatch(noFee.frame!, /741\.25|EUR/u);
    // Jobs: Ben's own alone, and the platform's line says so. Ana's says not.
    const own = await drawn(w.ben, JOB, 'board');
    assert.deepEqual(own.names, ['Alpha'], own.frame ?? own.page);
    for (const text of [own.page, own.frame!]) {
      assert.match(text, /Only your own records\./u);
      assert.doesNotMatch(text, /Bravo/u);
    }
    const all = await drawn(w.ana, JOB, 'board');
    assert.deepEqual(all.names, ['Alpha', 'Bravo']);
    assert.doesNotMatch(all.page + all.frame!, /Only your own records/u);
    // Visits link to jobs. The job that is not Ben's is "not shown" to the
    // program, in no way a job of that name.
    const visits = await drawn(w.ben, VISIT, 'round');
    assert.deepEqual(visits.names, ['First', 'Second'], visits.frame ?? '');
    assert.match(visits.frame!, /Job: Alpha/u);
    assert.match(visits.frame!, /Job: not shown/u);
    assert.doesNotMatch(visits.frame!, /not visible to you|Bravo/u);
    assert.match((await drawn(w.ana, VISIT, 'round')).frame!, /Job: Bravo/u);
    // His first page: two drawings, the table where he may not see what the
    // drawing needs, and the way to the third.
    const first = await (
      await fetch(app.baseUrl, {
        headers: { cookie: `northstar-demo-actor=${w.ben.actor}` },
      })
    ).text();
    assert.equal(first.split('<iframe class="drawing-frame"').length, 3);
    assert.equal(first.split('>Open the drawing</a>').length, 2);
    assert.match(first, /Loader/u);
    assert.doesNotMatch(first, /731\.25|Bravo/u);
    // Company B has a machine of its own, and nothing says there are others.
    assert.deepEqual((await drawn(w.ana, MACHINE, 'yard', w.companyB)).names, [
      'Machine of B',
    ]);
    // More than one drawing shows: said in words, before any program runs.
    for (let at = 0; at < 499; at += 25)
      await Promise.all(
        Array.from({ length: Math.min(25, 499 - at) }, (_, one) =>
          machine(`Unit ${String(at + one)}`),
        ),
      );
    const many = await drawn(w.ana, MACHINE, 'yard');
    assert.deepEqual(many.names, []);
    assert.match(many.frame!, /holds more than 500 records/u);
    // Narrowed by a search it is drawn again, over more than one page of it.
    const narrowed = await drawn(w.ana, MACHINE, 'yard', COMPANY, {
      q: 'Unit',
    });
    assert.equal(narrowed.names!.length, 499, narrowed.frame!.slice(0, 900));
  } finally {
    await app.close();
    await w.close();
  }
});
