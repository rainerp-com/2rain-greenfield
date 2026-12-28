// postgres-suite: postgres-648 (estimate 200 s)
/**
 * CODE-SCREEN-1 over CODE-READ-1 on PostgreSQL: a pottery draws the rows of a
 * query of its own. The query's mark stands with the picture, a kiln opens its
 * own page, and who may not see what the query rests on gets no row of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY_QUERY_SLOTS } from '../../packages/postgres-provider/src/company-query-run.js';
import { COMPANY } from '../agent/agent-world.js';
import { option, REQUEST } from '../helpers/company-query-fixture.js';
import {
  KILN,
  KILNS_DRAWN,
  releaseWithDrawnQuery,
} from '../helpers/drawing-rights-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

test('rows of a company’s own query are drawn with its mark, and each opens the record it stands for', async (t) => {
  const release = await releaseWithDrawnQuery();
  const w = await roleReadsWorldOf('drawing-over-query', release);
  const tall = await w.made(KILN, {
    name: 'Tall kiln',
    kind: option(`${KILN}_kind_gas`),
    last_fired: '2020-01-10',
  });
  await w.made(KILN, { name: 'New kiln', kind: option(`${KILN}_kind_gas`) });
  await w.made(REQUEST, {
    name: 'Forty bowls',
    kind: option(`${REQUEST}_kind_gas`),
    day: '2020-02-01',
    answer: option(`${REQUEST}_answer_refused`),
  });
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
  try {
    const read = async (path: string, headers: Record<string, string> = {}) =>
      (
        await fetch(app.baseUrl + path, {
          headers: {
            cookie: `northstar-demo-actor=${w.ana.actor}`,
            ...headers,
          },
        })
      ).text();
    const page = await read(
      `/?${new URLSearchParams({
        surface: KILNS_DRAWN,
        'northstar.app:parameter.custom_kilns_list_legal_entity_scope': COMPANY,
      }).toString()}`,
    );
    const src = /<iframe class="drawing-frame" src="([^"]+)"/u.exec(page)?.[1];
    assert.ok(src, page.slice(0, 3_000));
    const frame = await read(src.replaceAll('&amp;', '&'), {
      'sec-fetch-dest': 'iframe',
      'sec-fetch-site': 'same-origin',
    });
    assert.match(frame, /Tall kiln/u, frame.slice(0, 3_000));
    assert.doesNotMatch(frame, /New kiln/u);
    // Above the picture and below it, in the platform's own words.
    assert.equal(
      frame.split(
        'Worked out by “Cold kilns while we refused a firing”, a program of your company',
      ).length,
      3,
      frame.slice(0, 3_000),
    );
    const href = /<a [^>]*href="([^"]+)"/u
      .exec(frame)?.[1]
      ?.replaceAll('&amp;', '&');
    assert.ok(href?.includes(tall) === true, href ?? 'no link');
    assert.match(await read(href), /Tall kiln/u);
    // More rows than one page of the list holds: the frame reads them all, and
    // the query runs once for it, not once a page.
    for (let at = 0; at < 120; at += 24)
      await Promise.all(
        Array.from({ length: 24 }, (_, one) =>
          w.made(KILN, {
            name: `Kiln ${String(at + one)}`,
            kind: option(`${KILN}_kind_gas`),
            last_fired: '2020-01-10',
          }),
        ),
      );
    const places = t.mock.method(COMPANY_QUERY_SLOTS, 'acquire');
    const many = await read(src.replaceAll('&amp;', '&'), {
      'sec-fetch-dest': 'iframe',
      'sec-fetch-site': 'same-origin',
    });
    assert.equal(many.split('<a ').length - 1, 121, many.slice(0, 2_000));
    assert.equal(places.mock.callCount(), 1);
  } finally {
    await app.close();
    await w.close();
  }
});
