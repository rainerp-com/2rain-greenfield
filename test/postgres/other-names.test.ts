// postgres-suite: postgres-861 (estimate 59 s)
/**
 * OTHER-NAMES-1 on PostgreSQL: a record is found by what people call it,
 * wherever it is looked for, and by which name is said. The types are a made-up
 * kennel's (`other-names-types.ts`); the program knows none.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { recordChoices } from '../../packages/postgres-provider/src/record-choices.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { recordsNamed } from '../../packages/runtime/src/named-records.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { authoredWith } from '../helpers/change-history-fixture.js';
import {
  said,
  shopRelease,
  shopTypes,
  takesFile,
  withShop,
} from '../helpers/file-import-world.js';
import { findPageOf } from '../helpers/find-anything-page.js';
import {
  entity,
  HARNESS,
  HARNESS_NAMES,
  kennelTypes,
  named,
  SAME_WORDS,
  TRAIL,
  TRAIL_NAMES,
  WORDS,
} from '../helpers/other-names-types.js';
import { readyList } from '../helpers/source-lists.js';

const NS = 'northstar.app';
const PARTS = [
  ...kennelTypes(),
  named(HARNESS),
  named(TRAIL),
  SAME_WORDS,
  takesFile(entity('walk')),
];

test('found by what people call it, wherever it is looked for', async (t) => {
  await withShop(
    async (w) => {
      const { scope } = w.f;
      const queries = w.f.app.runtime.queryGateway;
      const add = async (kind: string, name: string) => ({
        entityId: entity(kind),
        ...(await w.add(`custom_${kind}`, { name }, {}, 'manager')),
      });
      const call = (thing: { recordId: string }, name: string) =>
        w.add(
          HARNESS_NAMES,
          { other_name: name },
          { harness: thing.recordId },
          'manager',
        );
      /** A record that all companies share. */
      const shared = async (
        type: string,
        values: Record<string, string>,
        links: Record<string, string> = {},
      ) => {
        const named = (kind: string, of: Record<string, string>) =>
          Object.fromEntries(
            Object.entries(of).map(([key, value]) => [
              `${NS}:${kind}.${type}_${key}`,
              value,
            ]),
          );
        const made = await w.f.invoke(
          `${type}_create`,
          {
            recordId: randomUUID(),
            values: named('field', values),
            relations: named('relation', links),
          },
          randomUUID(),
          'manager',
        );
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return made.readBack!;
      };
      const red = await add('harness', 'Harness RX-1');
      const blue = await add('harness', 'Harness BX-2');
      const loop = await shared('custom_trail', { name: 'North loop' });
      await call(red, 'Old Betsy');
      await call(red, 'The big one');
      await call(blue, 'Tugger');
      await call(red, 'Shared');
      await call(blue, 'shared');
      await shared(
        TRAIL_NAMES,
        { other_name: 'Dog hill' },
        { trail: loop.recordId },
      );
      const page = await findPageOf(
        w.f.app.baseUrl,
        'manager',
        'custom_harness',
        scope,
      );
      const find = (q: string) => page.find(q, 'manager', scope);
      const list = (search: string, matchMode = 'substring') =>
        w.as('manager', async (view) =>
          queries.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${NS}:query.custom_harness_list`,
            arguments: {
              includeArchived: false,
              [`${NS}:parameter.custom_harness_list_legal_entity_scope`]: scope,
              list: {
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                cursor: null,
                pageSize: 25,
                relationLabels: [],
                search,
                sort: [],
                matchMode,
              },
            } as never,
          }),
        );
      const names = async (search: string, matchMode?: string) =>
        (await list(search, matchMode)).records.map(
          ({ values }) => values[`${NS}:field.custom_harness_name`],
        );

      await t.test('the list of the type', async () => {
        assert.deepEqual(await names('betsy'), ['Harness RX-1']);
        assert.deepEqual(await names('OLD-BETSY'), ['Harness RX-1']);
        assert.deepEqual(await names('tugger', 'exactly'), ['Harness BX-2']);
        assert.deepEqual(await names('tugg', 'exactly'), []);
        assert.equal((await names('shared')).length, 2);
        assert.deepEqual(await names('nobody'), []);
      });

      await t.test('its page says by which name', async () => {
        const { html } = await w.get(
          `/?${new URLSearchParams({
            surface: `${NS}:surface.custom_harness_list`,
            [`${NS}:parameter.custom_harness_list_legal_entity_scope`]: scope,
            q: 'betsy',
          }).toString()}`,
        );
        assert.match(said(html), /Harness RX-1 .*Also called: Old Betsy/u);
        assert.doesNotMatch(html, /BX-2/u);
      });

      await t.test('the search over everything', async () => {
        const one = await find('old betsy');
        assert.equal(one.status, 303, 'exactly one name: it opens');
        assert.ok(one.location.includes(red.recordId), one.location);
        const shared = await find('dog hill');
        assert.ok(shared.location.includes(loop.recordId), 'of all companies');
        const two = await find('shared');
        assert.deepEqual(
          two.rows.map(([name, , where, fit]) => [name, where, fit]),
          [
            ['Harness BX-2', 'Other name: shared', 'Exactly'],
            ['Harness RX-1', 'Other name: Shared', 'Exactly'],
          ],
          'two have it: the person chooses',
        );
        const part = await find('bets');
        assert.deepEqual(
          part.rows.map(([name, , where]) => [name, where]),
          [['Harness RX-1', 'Other name: Old Betsy']],
        );
      });

      await t.test('a box to choose from, and a scan', async () => {
        const offered = async (typed: string) =>
          w.as('manager', async (view) =>
            (
              await recordChoices(queries, view, HARNESS, [typed], [], scope)
            ).map(({ label }) => label),
          );
        assert.deepEqual(await offered('tugg'), [
          'Harness BX-2, also called Tugger',
        ]);
        assert.deepEqual(await offered('BX-2'), ['Harness BX-2']);
        const scanned = (code: string) =>
          w.as('manager', async (view) =>
            (
              await recordsNamed({ view, company: scope, queries }, code)
            ).records.map(({ label, said: by }) => [label, by]),
          );
        assert.deepEqual(await scanned(' tugger '), [
          ['Harness BX-2', 'Tugger'],
        ]);
        assert.equal((await scanned('shared')).length, 2);
        assert.deepEqual(await scanned('tugg'), [], 'half a name is no name');
      });

      await t.test('a file that names them', async () => {
        const check = await w.press(
          'custom_walk',
          'check',
          [
            'Name,Harness',
            'East,Tugger',
            'West,Harness RX-1',
            'South,Shared',
            'Pond,Nobody',
            '',
          ].join('\n'),
        );
        const words = said(check.html);
        assert.match(words, /Rows ready to add 2/u, words);
        assert.match(
          words,
          /More than one Harness is called "Shared": Harness [RB]X/u,
          words,
        );
        assert.match(words, /No Harness called "Nobody"/u, words);
      });

      await t.test('words that mean the same', async () => {
        const digger = await add('harness', 'Compact loader 12');
        await call(blue, 'Compact loader spare');
        assert.deepEqual(await names('skid steer'), []);
        const row = await shared(WORDS, {
          words: 'skid steer = skidsteer = compact loader',
        });
        assert.deepEqual(
          [...(await names('skidsteer'))].sort(),
          ['Compact loader 12', 'Harness BX-2'],
          'in names, and in other names',
        );
        const { listCoverage } = await list('skid steer 12');
        assert.deepEqual(listCoverage?.searchedAlso, ['compact loader 12']);
        assert.deepEqual(await names('skid steer 12'), ['Compact loader 12']);
        assert.deepEqual(await names('skidsteer', 'exactly'), []);
        const everything = await find('skid steer 12');
        assert.deepEqual(
          everything.rows.map(([name, , where]) => [name, where]),
          [
            [
              'Compact loader 12',
              'Name: Compact loader 12 (“compact loader 12” means the same)',
            ],
          ],
        );
        await w.archive(WORDS, row, 'manager');
        assert.deepEqual(await names('skid steer'), [], 'taken away');
        assert.ok(digger.recordId);
      });

      await t.test('another company, and what was taken away', async () => {
        const other = await w.secondCompany();
        const there = await page.find('old betsy', 'manager', other);
        const never = await page.find('old bxtsy', 'manager', other);
        assert.deepEqual(there.rows, []);
        assert.equal(there.status, never.status);
        const gone = await call(blue, 'Gonner');
        assert.deepEqual(await names('gonner'), ['Harness BX-2']);
        await w.archive(HARNESS_NAMES, gone, 'manager');
        assert.deepEqual(await names('gonner'), []);
        assert.deepEqual((await find('gonner')).rows, []);
      });

      await t.test(
        'the aliases of an item are read by the same block',
        async () => {
          const { records } = await w.as('manager', (view) =>
            queries.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: `${NS}:query.item_list`,
              arguments: { includeArchived: false, limit: 1 },
            }),
          );
          const item = records[0]!.recordId;
          await shared(
            'item_alias',
            {
              value: 'Wobbler',
              kind: `${NS}:option.item_alias_kind_alternate_sku`,
            },
            { item },
          );
          const choices = await w.as('manager', (view) =>
            recordChoices(
              queries,
              view,
              `${NS}:entity.item`,
              ['wobbler'],
              [],
              scope,
            ),
          );
          assert.deepEqual(
            choices.map(({ id }) => id),
            [item],
          );
          assert.match(choices[0]!.label, /also called Wobbler/u);
          const found = await find('wobbler');
          assert.ok(found.location.includes(item), JSON.stringify(found.rows));
        },
      );
    },
    shopRelease([
      ...PARTS,
      readyList(FIND_SOURCE)(authoredWith([...shopTypes(), ...PARTS])),
    ]),
  );
});
