// postgres-suite: postgres-899 (estimate 90 s)
/**
 * OTHER-NAMES-1: the places of a search, where each part of the product adds
 * what it knows. The place here is a stand-in that knows words for records of a
 * made-up type and asks nobody for a right: what it says of a record that this
 * person, this company or this day does not have is told nowhere.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  FIND_SOURCE,
  FITS,
} from '../../packages/canonical-model/src/find-source.js';
import {
  registerFindPlace,
  registerListPlace,
} from '../../packages/postgres-provider/src/search-places.js';
import {
  recordsNamed,
  registerNamedPlace,
} from '../../packages/runtime/src/named-records.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  entity,
  keyedRoleReadsRelease,
  MACHINE,
  ownJobs,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { readyList } from '../helpers/source-lists.js';

const LIST = `${NS}:surface.custom_find_anything_list`;
const plain = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();

test('what a place adds to a search', { timeout: 600_000 }, async (t) => {
  const release = keyedRoleReadsRelease(
    ownJobs,
    readyList(FIND_SOURCE) as never,
  );
  const w = await roleReadsWorldOf('search-places', release);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release as never,
  });
  /** What the place knows: a word, and the records it means. */
  const known = new Map<string, readonly { type: string; id: string }[]>();
  let broken = false;
  const knows = (text: string) => {
    if (broken) throw new Error('the place cannot be read');
    return (known.get(text.trim().toLowerCase()) ?? []).map(({ type, id }) => ({
      entityId: entity(type),
      recordId: id,
    }));
  };
  const off = [
    registerFindPlace({
      placeId: 'test:words',
      find: (_at, entityIds, text) =>
        Promise.resolve().then(() => ({
          found: knows(text).map((one) => ({
            ...one,
            where: `Other word: ${text}`,
            fit: FITS.exact,
          })),
          // Of a type the person may not search nothing is ever "more".
          more: known.has(text)
            ? [entity(VISIT)].filter((type) => !entityIds.includes(type))
            : [],
        })),
    }),
    registerListPlace({
      placeId: 'test:words',
      term: (_client, { entityId, text }) =>
        Promise.resolve().then(() => {
          const ids = knows(text)
            .filter((one) => one.entityId === entityId)
            .map(({ recordId }) => recordId);
          return ids.length
            ? (record, parameter) =>
                `${record} = ANY(${parameter(ids)}::uuid[])`
            : null;
        }),
    }),
    registerNamedPlace({
      placeId: 'test:words',
      group: 'numbers',
      find: (_ask, text) =>
        Promise.resolve().then(() =>
          knows(text).map((one) => ({ ...one, said: 'another word' })),
        ),
    }),
  ];
  try {
    const find = async (
      q: string,
      actor: string = w.ana.actor,
      company: string = COMPANY,
    ) => {
      const response = await fetch(
        `${app.baseUrl}/?${new URLSearchParams({
          surface: LIST,
          [scope]: company,
          q,
        }).toString()}`,
        {
          headers: { cookie: `northstar-demo-actor=${actor}` },
          redirect: 'manual',
        },
      );
      const body = await response.text();
      return {
        status: response.status,
        location: response.headers.get('location'),
        body,
        rows: [
          ...body.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu),
        ].map(([, row]) =>
          [
            ...row!.matchAll(
              /<td data-column-label="[^"]+"[^>]*>([\s\S]*?)<\/td>/gu,
            ),
          ].map(([, cell]) => plain(cell!)),
        ),
      };
    };
    const start = await fetch(
      `${app.baseUrl}/?${new URLSearchParams({
        surface: `${NS}:surface.${MACHINE}_list`,
        [`${NS}:parameter.${MACHINE}_list_legal_entity_scope`]: COMPANY,
      }).toString()}`,
      { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } },
    );
    const scope = [
      .../<form class="shell-search"[\s\S]*?<\/form>/u
        .exec(await start.text())![0]
        .matchAll(/name="([^"]+)" value/gu),
    ]
      .map(([, name]) => name!)
      .find((name) => name.startsWith(`${NS}:parameter.`))!;
    assert.ok(scope);

    const kiln = await w.made(MACHINE, { name: 'Harrow kiln' });
    const press = await w.made(MACHINE, { name: 'Tamber press' });
    const far = await w.made(MACHINE, { name: 'Far' }, {}, w.ana, w.companyB);
    const gone = await w.made(MACHINE, { name: 'Gone' });
    await w.act(w.ana, MACHINE, 'archive', gone);
    const visit = await w.made(VISIT, { name: 'Morning round' });
    const machine = (id: string) => ({ type: MACHINE, id });
    known.set('oven', [machine(kiln)]);
    known.set('both', [machine(kiln), machine(press)]);
    known.set('tamber press', [machine(kiln)]);
    known.set('quorvane', [machine(far), machine(gone)]);
    known.set('round', [{ type: VISIT, id: visit }]);
    known.set('secret', [{ type: VISIT, id: visit }]);

    await t.test('one record: it opens; several: with why', async () => {
      const one = await find('oven');
      assert.equal(one.status, 303);
      assert.ok(one.location!.includes(kiln), one.location!);
      const { rows } = await find('both');
      assert.deepEqual(rows, [
        ['Harrow kiln', 'Machines', 'Other word: both', 'Exactly'],
        ['Tamber press', 'Machines', 'Other word: both', 'Exactly'],
      ]);
    });
    await t.test('a record stands once, by what fits it best', async () => {
      assert.deepEqual(
        (await find('round')).status,
        303,
        'the word beats a name that only holds it',
      );
      const { status, rows } = await find('tamber press');
      assert.equal(status, 200, 'two are called so: the person chooses');
      assert.deepEqual(
        rows.map(([name, , where]) => [name, where]),
        [
          ['Harrow kiln', 'Other word: tamber press'],
          ['Tamber press', 'Name: Tamber press'],
        ],
      );
    });
    await t.test('the list of the type finds it too', async () => {
      const names = async (search: string, matchMode = 'substring') =>
        (await w.list(w.ana, MACHINE, { search, matchMode })).records.map(
          ({ recordId }) => recordId,
        );
      assert.deepEqual(await names('oven'), [kiln]);
      assert.deepEqual((await names('both')).sort(), [kiln, press].sort());
      assert.deepEqual(await names('quorvane'), []);
      assert.deepEqual(await names('nobody'), []);
    });
    await t.test('a scan and a written text find it too', async () => {
      const named = (text: string, only?: 'codes' | 'numbers') =>
        w.run(w.ana.actor, async (view) =>
          (
            await recordsNamed(
              {
                view,
                company: COMPANY,
                queries: w.world.runtime.queryGateway,
                ...(only && { only }),
              },
              text,
            )
          ).records.map(({ label, said }) => [label, said]),
        );
      assert.deepEqual(await named('oven'), [['Harrow kiln', 'another word']]);
      assert.equal((await named('both')).length, 2);
      assert.deepEqual(await named('oven', 'codes'), []);
      assert.equal((await named('oven', 'numbers')).length, 1);
      // Another company's is told to nobody here.
      assert.deepEqual(
        (await named('quorvane')).map(([label]) => label),
        ['Gone'],
        'a removed one is told as removed, as with codes',
      );
    });
    await t.test('another company, or removed: not found', async () => {
      const said = ({ body }: { body: string }, word: string) =>
        plain(body).replaceAll(word, 'X');
      assert.equal(
        said(await find('quorvane'), 'quorvane'),
        said(await find('quorvxne'), 'quorvxne'),
      );
      assert.ok(
        (await find('quorvane', w.ana.actor, w.companyB)).location!.includes(
          far,
        ),
      );
    });
    await t.test('a type a role may not open: no word of it', async () => {
      await w.holdsOnly(w.ben, {
        key: 'technician',
        may: (id) => !id.includes(`permission.${VISIT}`),
      });
      const there = await find('secret', w.ben.actor);
      const never = await find('secrxt', w.ben.actor);
      assert.deepEqual(there.rows, []);
      assert.equal(
        plain(there.body).replaceAll('secret', ''),
        plain(never.body).replaceAll('secrxt', ''),
      );
      assert.equal((await find('secret')).status, 303);
    });
    await t.test('a place that fails takes nothing from the rest', async () => {
      broken = true;
      off[1]!();
      const { status, rows, body } = await find('tamber press');
      broken = false;
      assert.equal(status, 200, 'and it is not sure that this is the one');
      assert.deepEqual(
        rows.map(([name]) => name),
        ['Tamber press'],
      );
      assert.match(body, /data-list-unread/u);
    });
  } finally {
    for (const done of off) done();
    await app.close();
    await w.close();
  }
});
