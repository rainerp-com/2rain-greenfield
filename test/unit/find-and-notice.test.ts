/**
 * FIND-AND-NOTICE-1: what Customize offers, drafts and says of a search over
 * everything and of the words a view tells a person, on made-up record types;
 * and what counts as one slip.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { contactHandler } from '../../apps/api/src/contact-http.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { BEST_FOUND, missingWords } from '../../apps/web/src/withheld-names.js';
import {
  engineCatalogue,
  engineSourceIndex,
  listable,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  FIND_SOURCE,
  typesToFind,
} from '../../packages/canonical-model/src/find-source.js';
import type { Condition } from '../../packages/canonical-model/src/condition.js';
import {
  engineKeepsToPerson,
  NOTICE_SOURCE,
  NOTICE_SURFACE_READER,
  surfacesTell,
  tellsProblem,
} from '../../packages/canonical-model/src/notice-source.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  buildSearchKeyPredicate,
  nearlyWord,
  plainTextSql,
} from '../../packages/postgres-provider/src/search-key-predicate.js';
import {
  requestDeadline,
  withinTime,
} from '../../packages/runtime/src/request-deadline.js';
import { patch } from '../helpers/line-host-fixture.js';
import {
  at,
  authoredWith,
  BILL,
  compare,
  DUE,
  HIRE,
  listOf,
  number,
  LEFT,
  today,
  value,
} from '../helpers/view-condition-fixture.js';

type Json = Record<string, unknown>;
const KEEPER = at(`relation.${BILL}_keeper`);
const linked = (() => {
  const result = applyCustomizationPatches(authoredWith(false) as never, [
    patch({
      kind: 'addLink',
      entity: at(`entity.${BILL}`),
      label: 'Keeper',
      target: at('entity.party'),
      required: false,
    }),
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Json }).authored;
})();
const apply = (from: Json, ...patches: readonly Json[]) =>
  applyCustomizationPatches(
    from as never,
    patches.map((one) => patch(one as never)),
  ) as { status: string; authored: Json; refusal?: { message: string } };
const telling = (more: Json = {}): Json => ({
  kind: 'saveListView',
  surface: listOf(BILL),
  label: 'Past due, tell the keeper',
  columns: [at(`list_column.${BILL}_list_name`)],
  sort: [],
  filters: [{ field: KEEPER, viewer: 'linkedRecord' }],
  conditions: compare(value(DUE), 'lessThan', today()),
  tells: 'This bill is past its day.',
  ...more,
});
const listed = (authored: Json, sourceId: string) =>
  customizationTargets(authored as never).lists.find(
    ({ surfaceId }) => surfaceId === sourceId,
  );

test('the search takes every type with a list and a page, ours or not', () => {
  const types = typesToFind(linked).map(({ entityId }) => entityId);
  for (const type of [BILL, HIRE])
    assert.ok(types.includes(at(`entity.${type}`)));
  assert.ok(types.includes(at('entity.party')), 'and a shared one');
  assert.ok(typesToFind(linked)[0]!.scoped, 'its page says which company');
  // A list the design itself cuts cannot be asked whole, so it is no part: it
  // would be missing for everybody, and everybody would be told so.
  const cut = new Set(
    (linked.queries as Json[])
      .filter(({ tier }) => tier !== 'q0')
      .map(({ queryId }) => queryId),
  );
  assert.ok(cut.size > 0);
  assert.ok(!typesToFind(linked).some(({ queryId }) => cut.has(queryId)));
  const retired = structuredClone(linked);
  for (const surface of retired.surfaces as Json[])
    if (surface.surfaceId === listOf(BILL)) surface.lifecycle = 'retired';
  assert.ok(
    !typesToFind(retired).some(({ entityId }) => entityId.endsWith(BILL)),
    'one whose list was taken off is not searched',
  );
});

test('Customize offers it as a list, never as a report', () => {
  const ready = listed(linked, FIND_SOURCE)?.ofSource?.ready;
  assert.deepEqual(
    ready?.map(({ label }) => label),
    ['Find anything'],
  );
  const { sources } = engineCatalogue(linked);
  assert.ok(listable(sources).some((one) => one.sourceId === FIND_SOURCE));
  const reports = engineSourceIndex(linked);
  assert.ok(!reports.names.some((one) => one.sourceId === FIND_SOURCE));
  assert.equal(reports.of(FIND_SOURCE), undefined);
  assert.equal(apply(linked, ready![0]!.patches[0] as Json).status, 'applied');
});

test('a view tells: said, changed, taken off, and then there is no list to make', () => {
  assert.equal(listed(linked, NOTICE_SOURCE), undefined);
  const told = apply(linked, telling());
  assert.equal(told.status, 'applied', JSON.stringify(told).slice(0, 600));
  const surfaces = told.authored.surfaces as Json[];
  assert.ok(surfacesTell(surfaces));
  assert.ok(!surfacesTell(linked.surfaces as Json[]));
  assert.ok(listed(told.authored, NOTICE_SOURCE)?.ofSource?.ready);
  const source = engineCatalogue(told.authored).sources.get(NOTICE_SOURCE)!;
  assert.deepEqual(source.parts[0]!.rests.fieldIds, [DUE]);
  const view = customizationTargets(told.authored as never)
    .lists.find(({ surfaceId }) => surfaceId === listOf(BILL))!
    .views!.find(({ tells }) => tells)!;
  assert.equal(view.tells, 'This bill is past its day.');
  const other = apply(
    told.authored,
    telling({ view: view.viewId, tells: 'Look at this one.' }),
  );
  assert.match(JSON.stringify(other.authored.surfaces), /Look at this one/u);
  const quiet = telling({ view: view.viewId });
  delete quiet.tells;
  assert.ok(
    !surfacesTell(apply(told.authored, quiet).authored.surfaces as Json[]),
  );
  assert.equal(NOTICE_SURFACE_READER > 276, true);
});

test('nobody is told by a view that names nobody', () => {
  const refused = apply(linked, telling({ filters: [] }));
  assert.notEqual(refused.status, 'applied');
  assert.match(JSON.stringify(refused), /Say whom it tells/u);
  for (const tells of ['', '   ', 'x'.repeat(161)])
    assert.equal(
      parseCustomizationPatch(telling({ tells })).status,
      'invalid',
      tells,
    );
});

test('what an engine says of the person looking names whom it tells, and nothing else an engine says does', () => {
  const figures = new Map([
    [
      'made.up:figure.waits',
      {
        value: {
          kind: 'choice' as const,
          options: [
            { optionId: 'made.up:waits.me', label: 'For you', ofViewer: true },
            { optionId: 'made.up:waits.others', label: 'For others' },
          ],
        },
      },
    ],
  ] as const);
  const asks = (answer: string, operator = 'equal') =>
    ({
      kind: 'comparison',
      schemaVersion: 'v6',
      operator,
      left: {
        kind: 'engine',
        schemaVersion: 'v6',
        valueId: 'made.up:figure.waits',
      },
      right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: { kind: 'text', value: answer },
      },
    }) as Condition;
  const both = (kind: 'all' | 'any') =>
    ({
      kind,
      schemaVersion: 'v6',
      terms: [asks('made.up:waits.others'), asks('made.up:waits.me')],
    }) as Condition;
  const says = (condition: Condition | undefined) =>
    engineKeepsToPerson(condition, figures);
  assert.ok(says(asks('made.up:waits.me')));
  assert.ok(says(both('all')));
  assert.ok(!says(both('any')), 'one of two keeps it to nobody');
  assert.ok(!says(asks('made.up:waits.others')));
  assert.ok(!says(asks('made.up:waits.me', 'notEqual')));
  assert.ok(!says(undefined));
  // A stored view was judged when it was drafted; one without any is refused.
  const view = (where?: Condition) =>
    tellsProblem(
      {
        tells: 'Look at it.',
        filters: [],
        layout: {} as never,
        ...(where && { conditions: { where } as never }),
      },
      false,
    );
  assert.equal(view(asks('made.up:waits.me')), null);
  assert.match(String(view()), /Say whom it tells/u);
});

test('what a view goes by is a right of its notice', () => {
  const dear = apply(
    linked,
    telling({
      conditions: compare(value(LEFT), 'greaterThan', number('5', 'CAD')),
    }),
  );
  const { parts } = engineCatalogue(dear.authored).sources.get(NOTICE_SOURCE)!;
  assert.ok(parts[0]!.rests.fieldIds.includes(LEFT));
});

test('the form writes the words, and nothing where the box is empty', () => {
  const form = {
    kind: 'saveListView',
    surface: listOf(BILL),
    label: 'Mine',
    view_column_1: at(`list_column.${BILL}_list_name`),
    view_position_1: '1',
    [`view_mine:${KEEPER}`]: 'on',
  };
  assert.equal(
    (patchFromForm({ ...form, view_tells: ' Look at it. ' }) as Json).tells,
    'Look at it.',
  );
  assert.ok(
    !('tells' in (patchFromForm({ ...form, view_tells: ' ' }) as Json)),
  );
});

test('one slip is a letter more, less, another, or two changed over', () => {
  const near = (typed: string, stored: string) => {
    const way = nearlyWord(typed);
    if (!way) return null;
    const found = new RegExp(way.pattern, 'u').test(stored);
    // The cheap look before the pattern never loses what the pattern finds.
    if (found)
      assert.ok(
        way.parts.some((part) => stored.includes(part)),
        `${typed} in ${stored}`,
      );
    return found;
  };
  const word = 'zorblatt';
  for (let i = 0; i < word.length; i += 1) {
    assert.ok(near(word.slice(0, i) + word.slice(i + 1), word), `less ${i}`);
    assert.ok(near(`${word.slice(0, i)}x${word.slice(i)}`, word), `more ${i}`);
    assert.ok(near(`${word.slice(0, i)}x${word.slice(i + 1)}`, word));
    if (i > 0)
      assert.ok(
        near(
          word.slice(0, i - 1) + word[i]! + word[i - 1]! + word.slice(i + 1),
          word,
        ),
        `over ${i}`,
      );
  }
  assert.equal(near('zrobaltt', word), false);
  assert.equal(near('abc', 'abd'), null, 'a short word is what it is');
});

test('a segment that may not be read is in no pattern', () => {
  const key = {
    physicalName: 'k',
    segments: [
      { role: 'display', sourceColumn: 'a', tag: 'AA' },
      { role: 'text', sourceColumn: 'b', tag: 'BB' },
      { role: 'text', sourceColumn: 'c', tag: 'CC', withheld: true },
    ],
  } as const;
  for (const how of ['nearly', 'begins'] as const) {
    const values: unknown[] = [];
    const only = buildSearchKeyPredicate(
      'k',
      key,
      new Set(['a', 'c']),
      'kestrel',
      values,
      how,
    );
    assert.ok(only);
    assert.match(JSON.stringify(values), /AA/u);
    assert.doesNotMatch(JSON.stringify(values), /BB|CC/u);
  }
  assert.equal(plainTextSql([], 'kestrel', 'nearly', []), 'false');
});

test('a drawing and the file of a search say alike that it is a part', () => {
  assert.deepEqual(missingWords({}), []);
  assert.deepEqual(missingWords({ unread: [] }, true), []);
  assert.deepEqual(missingWords({ more: true, unread: ['Parts'] }, true), [
    BEST_FOUND,
    'Not everything was searched: Parts could not be read just now. Try again.',
  ]);
  // EXPLAIN-1: where nothing is kept yet, trying again would not help.
  assert.deepEqual(missingWords({ notYet: ['Booked twice', 'Round sums'] }), [
    'There is nothing to ask here yet: Booked twice, Round sums. What this goes by has not begun in this company.',
  ]);
});

test('exactly is the whole of one text, in a key and in a plain text', () => {
  const key = {
    physicalName: 'k',
    segments: [{ role: 'text', sourceColumn: 'b', tag: 'BB' }],
  } as const;
  const values: unknown[] = [];
  buildSearchKeyPredicate('k', key, new Set(['b']), '40-01', values, 'exactly');
  assert.deepEqual(values, ['\u001eBB\u001f4001\u001e']);
  const plain: unknown[] = [];
  plainTextSql(['t'], '40-01', 'exactly', plain);
  assert.deepEqual(plain, ['^4001$']);
});

test('only the title and what a record is resolved by are the record itself', () => {
  for (const type of typesToFind(linked)) {
    assert.equal(type.keys[0], type.title);
    assert.ok(type.keys.length <= 4, type.entityId);
  }
  const party = typesToFind(linked).find(
    ({ entityId }) => entityId === at('entity.party'),
  )!;
  assert.ok(party.keys.includes(at('field.party_number')));
});

test('work that takes longer than its time is not waited for', async () => {
  assert.equal(await withinTime(1_000, () => Promise.resolve(3)), 3);
  let left = 0;
  const from = performance.now();
  assert.equal(
    await withinTime(30, (remaining) => {
      left = remaining();
      return new Promise(() => undefined);
    }),
    null,
  );
  assert.ok(left <= 30 && performance.now() - from < 1_000);
  // Whoever has less time gives no more of it.
  await requestDeadline.run(
    () => 5,
    () =>
      withinTime(1_000, (remaining) => {
        assert.equal(remaining(), 5);
        return Promise.resolve();
      }),
  );
});

test('the sign-in of a customer or a supplier reaches no list and no search', async () => {
  const asked: string[] = [];
  const reader = {
    query: (sql: string) => {
      asked.push(sql);
      return Promise.resolve({ rows: [], rowCount: 0 });
    },
  };
  const realm = {
    origin: 'https://contacts.customers.test',
    rpId: 'customers.test',
    generation: randomUUID(),
    tenantId: randomUUID(),
    environmentId: randomUUID(),
  };
  const server = createServer(
    contactHandler(realm, reader as never, () => Promise.resolve({})),
  );
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  try {
    for (const surface of [
      'custom_find_anything_list',
      'custom_notices_list',
    ]) {
      const answer = await new Promise<{ status: number; body: string }>(
        (done, fail) => {
          request(
            {
              host: '127.0.0.1',
              port: (server.address() as AddressInfo).port,
              path: `/?surface=northstar.app:surface.${surface}&q=kestrel`,
              headers: {
                host: 'contacts.customers.test',
                cookie: `__Host-contact-session=${'h'.repeat(43)}`,
              },
            },
            (response) => {
              let body = '';
              response.on('data', (part) => (body += String(part)));
              response.on('end', () => {
                done({ status: response.statusCode!, body });
              });
            },
          )
            .on('error', fail)
            .end();
        },
      );
      assert.ok(answer.status >= 400, String(answer.status));
      assert.doesNotMatch(answer.body, /kestrel|data-shell-calls|name="q"/u);
    }
    assert.deepEqual(asked, [], 'and nothing is looked up for it');
  } finally {
    server.close();
  }
});
