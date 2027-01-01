// postgres-suite: postgres-647 (estimate 200 s)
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
  OWED_DRAWN,
  releaseWithDrawnQuery,
} from '../helpers/drawing-rights-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { pageText } from '../helpers/visible-text.js';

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
    const read = async (
      path: string,
      headers: Record<string, string> = {},
      who = w.ana,
    ) =>
      (
        await fetch(app.baseUrl + path, {
          headers: {
            cookie: `northstar-demo-actor=${who.actor}`,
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
    // Who owes them is drawn from the open documents, which name customers that
    // every company shares. Ben may read the bills and no customer: he gets no
    // picture, no row and no count, on the list and by the picture's address.
    const owed = `/?${new URLSearchParams({
      surface: OWED_DRAWN,
      'northstar.app:parameter.custom_kilns_list_legal_entity_scope': COMPANY,
    }).toString()}`;
    const hers = await read(owed);
    const picture = /<iframe class="drawing-frame" src="([^"]+)"/u
      .exec(hers)?.[1]
      ?.replaceAll('&amp;', '&');
    assert.ok(picture, pageText(hers).slice(-3_000));
    const asFrame = {
      'sec-fetch-dest': 'iframe',
      'sec-fetch-site': 'same-origin',
    };
    const said = /Worked out by “Who owes us”, a program of your company/u;
    const hersDrawn = await read(picture, asFrame);
    assert.match(hersDrawn, said);
    assert.match(hersDrawn, /Open in all: 0/u);
    await w.holdsOnly(w.ben, {
      key: 'technician',
      may: (id) => id !== 'northstar.app:permission.party_read',
    });
    const his = await read(owed, {}, w.ben);
    assert.doesNotMatch(his, /class="drawing-frame"/u);
    assert.match(pageText(his), /You may not open List of who-owes/u);
    assert.doesNotMatch(his, /Open in all/u);
    const hisDrawn = await read(picture, asFrame, w.ben);
    assert.doesNotMatch(hisDrawn, /Open in all|Worked out by/u);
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
