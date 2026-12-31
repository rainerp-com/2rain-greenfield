// postgres-suite: postgres-824 (estimate 200 s)
/**
 * COPY-RECORD-1: a record copied with its lines into a new one, in one press,
 * behind a company's own button, on types no line of the program names. The
 * pages are pressed over HTTP as a browser does; what a page cannot send goes
 * through the gateway the pages use.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  engineForm,
  engineHttp,
  partOf,
  placedButton,
} from '../helpers/engine-press.js';
import {
  AS_IT_WAS,
  BLEND,
  COMPANY,
  CUPS,
  field,
  FOR_GUEST,
  GROWER,
  GUEST,
  LEAVES,
  link,
  N,
  SERVER_ROLE,
  TASTER,
  VERSION,
  withTeaHouse,
} from '../helpers/record-copy-world.js';
import type { StepAnswer } from '../../packages/postgres-provider/src/step-engines.js';

const text = (html: string) =>
  html
    .replace(/<(?:script|style).*?<\/(?:script|style)>/gsu, '')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\s+/gu, ' ');
/** As a page writes an amount: the store keeps no empty decimals. */
const cents = (value: unknown) => Number(value).toFixed(2);
const J = (value: unknown) => JSON.stringify(value).slice(0, 3000);

test(
  'a record is copied with its lines, once for one press',
  { timeout: 600_000 },
  async (t) => {
    await withTeaHouse('record-copy', async (w) => {
      const { as, make, rows, world } = w;
      const page = (record: string, company: string = COMPANY) =>
        `/?${new URLSearchParams({
          surface: `${N}surface.${BLEND}_detail`,
          record,
          [`${N}parameter.${BLEND}_get_legal_entity_scope`]: company,
        }).toString()}`;
      const http = (actor: string) =>
        engineHttp(w.app.baseUrl, { cookie: `northstar-demo-actor=${actor}` });
      const manager = http('manager');
      const press = (
        recordId: string,
        actionId: string,
        company: string = COMPANY,
      ) => ({
        surfaceId: `${N}surface.${BLEND}_detail`,
        actionId,
        company,
        recordId,
        rowId: null,
      });
      const offered = (
        recordId: string,
        actor: 'manager' | 'buyer' = 'manager',
        company: string = COMPANY,
      ) =>
        as(actor, (view) =>
          w.app.runtime.stepButtons.offered(view, {
            surfaceId: `${N}surface.${BLEND}_detail`,
            company,
            recordId,
          }),
        );
      /** The review of a press and, later, its yes under the same key. */
      const look = async (
        recordId: string,
        actionId: string,
        answers: Record<string, string>,
        actor: 'manager' | 'buyer' = 'manager',
        company: string = COMPANY,
      ) => {
        const key = randomUUID();
        const seen = await as(actor, (view) =>
          w.app.runtime.stepButtons.read(
            view,
            press(recordId, actionId, company),
            { answers, search: {} },
            false,
            undefined,
            key,
          ),
        );
        // As the page sends it back, or another proof than the review gave.
        const yes = (
          proof = (seen as { proof?: string | null }).proof ?? null,
        ) =>
          as(actor, (view) =>
            w.app.runtime.stepButtons.confirm(
              view,
              press(recordId, actionId, company),
              answers,
              {
                digest: (seen as { digest: string }).digest,
                proof,
                requestKey: key,
                carry: null,
              },
            ),
          );
        return { seen: seen!, yes };
      };
      const review = (seen: StepAnswer) => {
        assert.ok(seen.kind === 'review', J(seen));
        return seen;
      };
      const table = (seen: StepAnswer, title: string) => {
        const found = review(seen).parts.find(
          (part) => part.kind === 'table' && part.title === title,
        );
        return found?.kind === 'table' ? found.rows : null;
      };
      const toKnow = (seen: StepAnswer) =>
        partOf(review(seen), 'follows').sentences.join('\n');
      const linesOf = async (of: string, recordId: string) =>
        [
          ...(await world.list(`${N}query.${of}_list`, {
            parentScope: { recordId, relationId: link(of, 'parent') },
          })),
        ]
          .map((row) => row.values)
          .sort(
            (a, b) =>
              Number(a[field(of, 'line_number')]) -
              Number(b[field(of, 'line_number')]),
          );
      const linksOf = async (recordId: string, ...names: string[]) =>
        as('manager', async (view) => {
          const { records } = await w.app.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${N}query.${BLEND}_get`,
            arguments: {
              recordId,
              [`${N}parameter.${BLEND}_get_legal_entity_scope`]: COMPANY,
              relationTargets: names.map((one) => link(BLEND, one)),
            },
          } as never);
          return names.map(
            (one) =>
              records[0]!.relationLabels?.[link(BLEND, one)]?.recordId ?? null,
          );
        });

      const [ann, bo] = [
        await make(TASTER, { name: 'Ann' }),
        await make(TASTER, { name: 'Bo' }),
      ];
      const harbour = await make(
        GUEST,
        { name: 'Harbour Inn' },
        { taster: ann },
      );
      const mill = await make(GUEST, { name: 'Mill House' }, { taster: bo });
      const growers: string[] = [];
      for (let i = 0; i < 6; i += 1)
        growers.push(
          await make(GROWER, {
            name: `Grower ${String(i + 1)}`,
            usual_price: '2',
          }),
        );
      const blend = async (
        name: string,
        count: number,
        more: Record<string, string> = {},
        links: Record<string, string> = { guest: harbour },
      ) => {
        const recordId = await make(
          BLEND,
          { name, served_on: '2026-03-04', ...more },
          links,
        );
        for (let i = 0; i < count; i += 1)
          await make(
            LEAVES,
            {
              line_number: String(i + 1),
              description: `Leaf ${String(i + 1)}`,
              grams: String(i + 1),
            },
            { parent: recordId, grower: growers[i % growers.length]! },
          );
        return recordId;
      };
      const first = await blend('Morning v1', 30, {
        code: 'M-1',
        mixed_on: '2026-01-02',
        notes: 'Steep it long',
      });
      await make(CUPS, { line_number: '1', size: 'Small' }, { parent: first });
      const served = await world.read(BLEND, first);
      const own = await offered(first);
      const called = (label: string) =>
        own.find((one) => one.label === label)!.actionId;

      await t.test(
        'the change brings one button, and the company made its own',
        () => {
          assert.deepEqual(own.map(({ label }) => label).sort(), [
            'For another guest',
            'Make a copy',
            'New version',
            'Once more',
          ]);
          assert.ok(
            own.some(
              ({ actionId }) =>
                actionId === placedButton('copyRecord', BLEND, 'detail'),
            ),
          );
        },
      );

      let second = '';
      await t.test(
        'version 2 of 30 lines and a cup, from one yes on the page',
        async () => {
          const before = [
            await rows(BLEND),
            await rows(LEAVES),
            await rows(CUPS),
          ];
          const opened = await manager.open(page(first), called('New version'));
          assert.equal(opened.status, 200, text(opened.html).slice(0, 900));
          // The name is asked, and starts as the one it has.
          assert.match(opened.html, /name="ask:name"[^>]*value="Morning v1"/u);
          const from = performance.now();
          const seen = await manager.review(
            page(first),
            called('New version'),
            {
              name: 'Morning v2',
            },
          );
          t.diagnostic(
            `30 lines: review ${String(Math.round(performance.now() - from))} ms`,
          );
          const words = text(seen.html);
          assert.match(words, /Made from Tea blend Morning v1/u);
          assert.match(words, /Leaves[^:]*: 30/iu);
          assert.match(
            words,
            /start anew, by your setup: [^.]*Code[^.]*Mixed on/u,
          );
          assert.deepEqual(
            [await rows(BLEND), await rows(LEAVES), await rows(CUPS)],
            before,
            'reading it wrote it',
          );
          const form = engineForm(seen.html, 'review');
          // Two presses of one form at the same moment.
          const both = await Promise.all([
            manager.post(page(first), form),
            manager.post(page(first), form),
          ]);
          for (const one of both)
            assert.equal(one.status, 200, text(one.html).slice(0, 1200));
          assert.deepEqual(
            [await rows(BLEND), await rows(LEAVES), await rows(CUPS)],
            [before[0]! + 1, before[1]! + 30, before[2]! + 1],
          );
          assert.match(
            text(both.map((one) => one.html).join(' ')),
            /Morning v2 was made/u,
          );
          const again = await manager.post(page(first), form);
          assert.match(text(again.html), /done already by this very form/u);
          assert.equal(await rows(BLEND), before[0]! + 1);

          second = (await world.list(`${N}query.${BLEND}_list`)).find(
            (one) => one.values[field(BLEND, 'name')] === 'Morning v2',
          )!.recordId;
          const { values } = await world.read(BLEND, second);
          assert.equal(values[field(BLEND, 'code')], null);
          assert.equal(values[field(BLEND, 'mixed_on')], null);
          // A required day without a start of its own may go along.
          assert.equal(values[field(BLEND, 'served_on')], '2026-03-04');
          assert.equal(values[field(BLEND, 'notes')], 'Steep it long');
          assert.equal(
            values[field(BLEND, 'total')],
            served.values[field(BLEND, 'total')],
          );
          assert.deepEqual(await linksOf(second, 'made_from', 'guest'), [
            first,
            harbour,
          ]);
          const plain = (all: readonly Record<string, unknown>[]) =>
            all.map((row) => [
              row[field(LEAVES, 'line_number')],
              row[field(LEAVES, 'description')],
              row[field(LEAVES, 'grams')],
              row[field(LEAVES, 'price')],
              row[field(LEAVES, 'amount')],
            ]);
          assert.deepEqual(
            plain(await linesOf(LEAVES, second)),
            plain(await linesOf(LEAVES, first)),
          );
          assert.equal(
            (await world.read(BLEND, first)).revision,
            served.revision,
            'the first one is not changed',
          );
        },
      );

      await t.test('the stage starts anew', async () => {
        const moved = await world
          .invoke(`${BLEND}_action_serve`, {
            recordId: first,
            expectedRevision: (await world.read(BLEND, first)).revision,
          })
          .catch((error: unknown) => assert.fail(String(error)));
        assert.equal(moved.outcome, 'succeeded');
        const { seen, yes } = await look(first, called('Once more'), {});
        assert.ok(!J(review(seen).parts).includes('On the card'));
        // Nothing of the lines was ticked, so they stay behind, and it says so.
        assert.match(toKnow(seen), /Lines that stay behind, by your setup: /u);
        const lines = await rows(LEAVES);
        const done = await yes();
        assert.ok(done?.kind === 'done', J(done));
        assert.equal(await rows(LEAVES), lines);
        const { values } = await world.read(BLEND, done.made![0]!.recordId);
        const stage = Object.entries(values).find(([id]) =>
          id.includes('derived_state_field'),
        )?.[1];
        assert.match(String(stage), /tried$/u);
      });

      await t.test(
        'nothing left to ask: the button opens on its review',
        async () => {
          const opened = await manager.open(page(second), called('Once more'));
          const form = engineForm(opened.html, 'review');
          assert.ok(form.stepDigest, text(opened.html).slice(0, 900));
          const count = await rows(BLEND);
          const done = await manager.post(page(second), form);
          assert.equal(done.status, 200, text(done.html).slice(0, 900));
          assert.equal(await rows(BLEND), count + 1);
        },
      );

      await t.test(
        'for another guest: today’s prices, and the 3 that changed are named',
        async () => {
          const quote = await blend('Card for spring', 5);
          for (const [at, price] of [
            [0, '2.5'],
            [2, '3'],
            [4, '1.75'],
          ] as const) {
            const grower = await world.read(GROWER, growers[at]!);
            const edited = await world.invoke(`${GROWER}_update`, {
              recordId: growers[at]!,
              expectedRevision: grower.revision,
              patch: { [field(GROWER, 'usual_price')]: price },
            });
            assert.equal(edited.outcome, 'succeeded');
          }
          const { seen, yes } = await look(quote, called('For another guest'), {
            to: mill,
          });
          const changed = table(seen, 'What is different today')!;
          assert.deepEqual(
            changed
              .filter(([, what]) => what === 'Price')
              .map(([where, , was, now]) => [
                /\d+/u.exec(String(where))?.[0],
                was,
                now,
              ]),
            [
              ['1', '2.00', '2.50'],
              ['3', '2.00', '3.00'],
              ['5', '2.00', '1.75'],
            ],
          );
          // The taster of the other guest, as the setup says today (a link the
          // design fills in is read, told and in the yes).
          assert.deepEqual(
            changed
              .filter(([, what]) => what === 'Taster')
              .map((row) => row.slice(1)),
            [['Taster', 'Ann', 'Bo']],
          );
          const done = await yes();
          assert.ok(done?.kind === 'done', J(done));
          const made = done.made![0]!.recordId;
          assert.deepEqual(
            (await linesOf(LEAVES, made)).map((row) => [
              cents(row[field(LEAVES, 'price')]),
              cents(row[field(LEAVES, 'amount')]),
            ]),
            [
              ['2.50', '2.50'],
              ['2.00', '4.00'],
              ['3.00', '9.00'],
              ['2.00', '8.00'],
              ['1.75', '8.75'],
            ],
          );
          assert.deepEqual(
            await linksOf(made, 'guest', 'taster', 'made_from'),
            [mill, bo, null],
          );
        },
      );

      await t.test(
        'as they were: the old prices stay, and every one that differs can be read',
        async () => {
          const { seen, yes } = await look(first, called('New version'), {
            name: 'Morning v3',
          });
          const stays = table(
            seen,
            'What stays, though your setup says something else today',
          )!;
          // 15 of the 30 lines are of the growers 1, 3 and 5.
          assert.equal(stays.length, 15);
          assert.deepEqual(stays[0]!.slice(1), ['Price', '2.00', '2.50']);
          const done = await yes();
          assert.ok(done?.kind === 'done', J(done));
          assert.ok(
            (await linesOf(LEAVES, done.made![0]!.recordId)).every(
              (row) => cents(row[field(LEAVES, 'price')]) === '2.00',
            ),
          );
        },
      );

      await t.test(
        'a price typed by hand stays, and is said to have no other',
        async () => {
          const loose = await blend('Loose', 1);
          await make(
            LEAVES,
            {
              line_number: '2',
              description: 'From the garden',
              grams: '3',
              price: '7',
            },
            { parent: loose },
          );
          const { seen, yes } = await look(
            loose,
            called('For another guest'),
            {},
          );
          assert.match(
            toKnow(seen),
            /none today for Price \([^)]* 2\), so what stood on the first one stays/u,
          );
          const done = await yes();
          assert.ok(done?.kind === 'done', J(done));
          assert.deepEqual(
            (await linesOf(LEAVES, done.made![0]!.recordId)).map((row) =>
              cents(row[field(LEAVES, 'price')]),
            ),
            ['2.50', '7.00'],
          );
        },
      );

      await t.test(
        'what changes between the look and the yes is read again',
        async () => {
          const count = await rows(BLEND);
          for (const change of [
            // What the setup says today, by another record than the first one.
            async () => {
              const grower = await world.read(GROWER, growers[1]!);
              await world.invoke(`${GROWER}_update`, {
                recordId: growers[1]!,
                expectedRevision: grower.revision,
                patch: { [field(GROWER, 'usual_price')]: '9' },
              });
            },
            // The first record itself.
            async () => {
              const now = await world.read(BLEND, second);
              await world.invoke(`${BLEND}_update`, {
                recordId: second,
                expectedRevision: now.revision,
                patch: { [field(BLEND, 'name')]: 'Morning, renamed' },
              });
            },
            // Only what the page says: the new one would hold the same.
            async () => {
              const guest = await world.read(GUEST, mill);
              await world.invoke(`${GUEST}_update`, {
                recordId: mill,
                expectedRevision: guest.revision,
                patch: { [field(GUEST, 'name')]: 'Mill House, sold' },
              });
            },
          ]) {
            const { yes } = await look(second, called('For another guest'), {
              to: mill,
            });
            await change();
            // Compared in the write itself, and without a proof looked at first.
            for (const proof of [undefined, null]) {
              const late = await yes(proof as never);
              assert.ok(late?.kind === 'refused', J(late));
              assert.equal(late.reason, 'changed');
            }
          }
          assert.equal(await rows(BLEND), count);
        },
      );

      await t.test(
        'what comes back from the page decides nothing by itself',
        async () => {
          const count = [await rows(BLEND), await rows(LEAVES)];
          const { seen, yes } = await look(
            first,
            called('For another guest'),
            {},
          );
          const { proof } = review(seen);
          const read = JSON.parse(proof!) as {
            seen: string;
            parts: string;
            left: [number, string, [number, number][]][];
          };
          assert.ok(read.left.length > 0, 'the prices of today are asked');
          for (const other of [
            // The old prices, though those of today were read.
            { ...read, left: [] },
            // Another line than the review left to the setup.
            {
              ...read,
              left: read.left.map(([kind, id]) => [kind, id, [[1, 1]]]),
            },
            { ...read, seen: read.seen.replaceAll(/[0-9a-f]/gu, '0') },
            { ...read, parts: '0'.repeat(64) },
          ]) {
            const late = await yes(JSON.stringify(other));
            assert.ok(late?.kind === 'refused', J(late));
            assert.equal(late.reason, 'changed');
          }
          assert.deepEqual([await rows(BLEND), await rows(LEAVES)], count);
          // One that cannot be read is none: the yes looks for itself.
          const done = await yes('{"left":');
          assert.ok(done?.kind === 'done', J(done));
          assert.equal(await rows(BLEND), count[0]! + 1);
        },
      );

      await t.test(
        'a record answer that could not have been offered is refused',
        async () => {
          const count = [await rows(BLEND), await rows(LEAVES)];
          const elsewhere = await w.secondCompany();
          const theirs = randomUUID();
          const made = await world.invoke(`${GUEST}_create`, {
            recordId: theirs,
            legalEntityId: elsewhere,
            values: { [field(GUEST, 'name')]: 'Not ours' },
            relations: {},
          });
          assert.equal(made.outcome, 'succeeded');
          const gone = await make(GUEST, { name: 'Closed inn' });
          await world.invoke(`${GUEST}_archive`, {
            recordId: gone,
            expectedRevision: (await world.read(GUEST, gone)).revision,
          });
          for (const to of [randomUUID(), theirs, gone, growers[0]!]) {
            const { seen } = await look(first, called('For another guest'), {
              to,
            });
            assert.ok(seen.kind === 'refused', J(seen));
            assert.equal(seen.reason, 'doubts');
            assert.match(J(seen.parts), /no such Guest that you may open/u);
            assert.doesNotMatch(J(seen), /Not ours|Closed inn/u);
          }
          // And a second company neither sees the record nor copies it.
          const { seen } = await look(
            first,
            called('Make a copy'),
            { copy: AS_IT_WAS },
            'manager',
            elsewhere,
          );
          assert.ok(seen.kind === 'refused', J(seen));
          assert.equal(seen.reason, 'notFound');
          assert.doesNotMatch(J(seen), /Morning/u);
          assert.deepEqual([await rows(BLEND), await rows(LEAVES)], count);
        },
      );

      await t.test(
        'a line that cannot stand: nothing is made, and it is named',
        async () => {
          const plain = await blend('Heavy', 5);
          const count = [await rows(BLEND), await rows(LEAVES)];
          const most = async (grams: string) => {
            const grower = await world.read(GROWER, growers[4]!);
            await world.invoke(`${GROWER}_update`, {
              recordId: growers[4]!,
              expectedRevision: grower.revision,
              patch: { [field(GROWER, 'most_grams')]: grams },
            });
          };
          const { yes } = await look(plain, called('For another guest'), {});
          await most('4');
          const { seen } = await look(plain, called('For another guest'), {});
          assert.ok(seen.kind === 'refused', J(seen));
          assert.equal(seen.reason, 'doubts');
          assert.match(J(seen.parts), /Line 5 of/u);
          assert.match(J(seen.parts), /does not send so much/u);
          // A yes from before is stopped at the same line, header and all.
          const late = await yes();
          assert.ok(late?.kind === 'refused', J(late));
          assert.deepEqual([await rows(BLEND), await rows(LEAVES)], count);
          await most('100');
        },
      );

      await t.test(
        'what a person may not see is named and left out; who may not add makes nothing',
        async () => {
          await w.roles({ company: COMPANY });
          await w.pool.query(
            `UPDATE platform.current_policy_roles SET role_key = $1
              WHERE role_id = (SELECT role_id FROM platform.current_policy_memberships
                                WHERE revoked_at IS NULL AND principal_id = $2 LIMIT 1)`,
            [
              SERVER_ROLE,
              await as('buyer', (view) => Promise.resolve(view.principalId)),
            ],
          );
          const { seen, yes } = await look(
            first,
            called('New version'),
            { name: 'By the server' },
            'buyer',
          );
          assert.match(
            toKnow(seen),
            /Notes is not shown to you, so it does not go along\./u,
          );
          assert.doesNotMatch(J(seen), /Steep it long/u);
          const done = await yes();
          assert.ok(done?.kind === 'done', J(done));
          assert.equal(
            (await world.read(BLEND, done.made![0]!.recordId)).values[
              field(BLEND, 'notes')
            ],
            null,
          );

          // A guest they may not open: no name, no link, and it is said.
          await w.roles({ company: COMPANY, without: [`${GUEST}_read`] });
          const { seen: blind } = await look(
            first,
            called('New version'),
            { name: 'Without a guest' },
            'buyer',
          );
          assert.match(
            toKnow(blind),
            /Guest leads to a record that is archived or that you cannot open, so it is left empty/u,
          );
          assert.doesNotMatch(J(blind), /Harbour/u);

          const count = [await rows(BLEND), await rows(LEAVES)];
          for (const [without, reason] of [
            [`${BLEND}_create`, 'notAllowed'],
            // The button's own copy is then not one of theirs any more.
            [`${LEAVES}_create`, 'changed'],
          ] as const) {
            // Read while they still may, then the right goes away.
            await w.roles({ company: COMPANY });
            const before = await look(
              first,
              called('For another guest'),
              { to: mill },
              'buyer',
            );
            assert.equal(before.seen.kind, 'review', J(before.seen));
            await w.roles({ company: COMPANY, without: [without] });
            const late = await before.yes();
            assert.ok(late?.kind === 'refused', J(late));
            assert.equal(late.reason, reason);
            const { seen: refused } = await look(
              first,
              called('For another guest'),
              { to: mill },
              'buyer',
            );
            if (reason === 'notAllowed')
              assert.ok(
                refused.kind === 'refused' && refused.reason === reason,
                J(refused),
              );
            else
              assert.ok(
                refused.kind === 'ask' &&
                  /not offered to you here/u.test(refused.problem ?? ''),
                J(refused),
              );
          }
          // Without the lines a person may still make the copy that has none.
          assert.ok(
            (await offered(first, 'buyer')).some(
              ({ label }) => label === 'Once more',
            ),
          );
          await w.roles({ company: COMPANY, without: [`${BLEND}_create`] });
          assert.deepEqual(await offered(first, 'buyer'), []);
          assert.deepEqual([await rows(BLEND), await rows(LEAVES)], count);
        },
      );

      await t.test('the plain button asks which copy', async () => {
        const seen = await as('manager', (view) =>
          w.app.runtime.stepButtons.read(
            view,
            press(first, called('Make a copy')),
            null,
          ),
        );
        assert.ok(seen?.kind === 'ask', J(seen));
        const [which] = seen.asks;
        assert.ok(which?.type === 'choice');
        assert.deepEqual(which.choices?.map(({ id }) => id).sort(), [
          AS_IT_WAS,
          FOR_GUEST,
          VERSION,
        ]);
      });
    });
  },
);
