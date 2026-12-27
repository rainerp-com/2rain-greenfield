// postgres-suite: postgres-833 (estimate 150 s)
/**
 * TICK-ACT-1, a move over ticked rows, on record types no code names: what the
 * record's own page says before the yes stands on the review as well and is part
 * of what the yes covers; a move that posts to the books says so and is done row
 * by row, one entry each; and one of all rows or none.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { tickedTypes } from '../../packages/canonical-model/src/tick-actions.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  booksAuthored,
  NS,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import {
  basePatches,
  CUSTOMER,
  DEPOSIT,
  deposit,
  DEPOSIT_CLIENT,
  forfeitMember,
} from '../helpers/posting-rule-fixture.js';
import { tickedButton } from '../helpers/ticked-buttons.js';
import { tickPresses } from '../helpers/tick-pages.js';
import { pageText } from '../helpers/visible-text.js';

const id = (kind: string, local: string) => `${NS}:${kind}.custom_${local}`;
const local = (entity: string) => entity.split(':entity.')[1]!;
const move = (action: string, from: string, to: string) => ({
  label: action,
  from,
  to,
});
const type = (label: string, states: readonly string[], moves: object[]) => [
  {
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'declareLifecycle',
    entity: id('entity', label.toLowerCase()),
    initial: states[0],
    states: states.map((one) => ({ label: one })),
    transitions: moves,
  },
];
const SHAPES: readonly Json[] = [
  ...basePatches,
  forfeitMember,
  ...type(
    'Flint',
    ['Raw', 'Ready'],
    [move('Prepare', 'Raw', 'Ready'), move('Spoil', 'Ready', 'Raw')],
  ),
  ...type(
    'Zorb',
    ['Dull', 'Lit', 'Gone'],
    [
      move('Light', 'Dull', 'Lit'),
      move('Drop', 'Lit', 'Gone'),
      move('Dim', 'Lit', 'Dull'),
    ],
  ),
  {
    kind: 'addLink',
    entity: id('entity', 'zorb'),
    label: 'Flint',
    target: id('entity', 'flint'),
    required: false,
  },
  {
    kind: 'guardMove',
    entity: id('entity', 'zorb'),
    action: 'Light',
    requires: {
      kind: 'linkedIn',
      link: id('relation', 'zorb_flint'),
      states: ['Ready'],
      whenEmpty: 'allow',
    },
    otherwise: 'warn',
  },
] as unknown as Json[];
const operation = (record: string, action: string) =>
  id('operation', `${record}_action_${action}`);
const button = (
  record: string,
  label: string,
  action: string,
  together: 'all' | 'each',
) =>
  tickedButton(booksAuthored(SHAPES), {
    list: id('surface', `${record}_list`),
    label,
    action: operation(record, action),
    together,
  });

test(
  'TICK-ACT-1: a move of ticked rows says what the record’s own page says, posts what a posting rule posts, or is done for all or none',
  { timeout: 900_000 },
  async (t) => {
    const buttons = [
      button('deposit', 'Keep these', 'forfeit', 'each'),
      button('zorb', 'Light them', 'light', 'each'),
      button('zorb', 'Drop them', 'drop', 'all'),
    ];
    await withMonthlyBooks(
      'ticked-moves',
      [...SHAPES, ...buttons],
      async (w) => {
        // Each kind of account the rule names, designated.
        for (const [code, kind] of [
          ['2350', 'other_current_liability'],
          ['4900', 'other_income'],
        ]) {
          const account = randomUUID();
          const role = `northstar.ledger:role.${kind}`;
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [COMPANY, account, code, role, code],
          );
          await w.pool.query(
            'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)',
            [w.tenantId, w.environmentId, COMPANY, role, account],
          );
        }
        const create = async (
          entity: string,
          values: Json,
          relations: Readonly<Record<string, string>> = {},
          company: string | null = COMPANY,
        ) => {
          const recordId = randomUUID();
          const made = await w.world.invoke(`${local(entity)}_create`, {
            recordId,
            ...(company && { legalEntityId: company }),
            values,
            relations,
          } as never);
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return recordId;
        };
        const act = async (
          record: string,
          recordId: string,
          action: string,
        ) => {
          const { revision } = await w.world.read(`custom_${record}`, recordId);
          const done = await w.world.invoke(
            `custom_${record}_action_${action}`,
            {
              recordId,
              expectedRevision: revision,
            } as never,
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const stage = async (record: string, recordId: string) =>
          Object.entries(
            (await w.world.read(`custom_${record}`, recordId)).values,
          )
            .flatMap(([key, value]) =>
              key.includes(':derived_state_field.') ? [String(value)] : [],
            )[0]
            ?.split('_')
            .at(-1);
        const on = (record: string, label: string) => {
          const { tick, yes } = tickPresses(
            (form) => w.visit(w.listUrl(`custom_${record}`), form),
            label,
          );
          return {
            tick: async (ids: readonly string[]) => {
              const { status, html } = await tick(ids);
              return { status, html, text: pageText(html) };
            },
            yes,
          };
        };

        await t.test(
          'a move a posting rule posts on: said to approver and presser, one entry for each row, never all in one',
          async () => {
            const entry = tickedTypes(booksAuthored(SHAPES))
              .get(DEPOSIT)!
              .entries.filter(({ kind }) => kind === 'move');
            assert.deepEqual(
              entry.map(({ name, effects, ticked }) => [
                name,
                effects.join(' '),
                ticked.together.join(' '),
              ]),
              [
                ['Forfeit', 'It posts to the books.', 'each'],
                ['Return', '', 'all each'],
                ['Restore', 'It posts to the books.', 'each'],
                ['Recheck', '', 'all each'],
              ],
            );
            assert.throws(
              () => button('deposit', 'Keep these', 'forfeit', 'all'),
              /can only be done row by row/u,
            );
            const client = await create(
              CUSTOMER,
              { [id('field', 'client_name')]: 'Client A' },
              {},
              null,
            );
            const ids: string[] = [];
            for (const name of ['D-1', 'D-2'])
              ids.push(
                await create(
                  DEPOSIT,
                  {
                    [deposit('name')]: name,
                    [deposit('currency')]: 'CAD',
                    [deposit('received_on')]: today(),
                    [deposit('amount')]: '100',
                    [deposit('kept')]: '40',
                  },
                  { [DEPOSIT_CLIENT]: client },
                ),
              );
            const { tick, yes } = on('deposit', 'Keep these');
            const before = await w.entries();
            const read = await tick(ids);
            assert.equal(read.status, 200, read.text.slice(0, 900));
            assert.match(read.text, /Forfeit\. It posts to the books\./u);
            assert.equal(await w.entries(), before, 'reading it posted');
            const done = await w.visit(w.listUrl('custom_deposit'), yes(read));
            assert.match(done.text, /Done: 2 rows/u, done.text.slice(0, 900));
            assert.equal(await w.entries(), before + 2);
            const books = await w.books();
            assert.deepEqual([books['2350'], books['4900']], ['8000', '-8000']);
          },
        );

        await t.test(
          'what the owner wants looked at stands on the review; it goes away meanwhile: asked again',
          async () => {
            const raw = await create(id('entity', 'flint'), {
              [id('field', 'flint_name')]: 'Grey flint',
            });
            const ids: string[] = [];
            for (const [name, flint] of [
              ['Zorb 1', raw],
              ['Zorb 2', null],
            ] as const)
              ids.push(
                await create(
                  id('entity', 'zorb'),
                  { [id('field', 'zorb_name')]: name },
                  flint ? { [id('relation', 'zorb_flint')]: flint } : {},
                ),
              );
            // The very words of the record's own page.
            const said = await w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                w.app.runtime.operationGateway.previewMoveWarnings(
                  view,
                  operation('zorb', 'light'),
                  ids[0]!,
                  COMPANY,
                ),
            );
            assert.equal(said.length, 1);
            const { tick, yes } = on('zorb', 'Light them');
            const read = await tick(ids);
            assert.ok(
              read.text.includes(said[0]!),
              `the review leaves out “${said[0]!}”: ${read.text.slice(0, 900)}`,
            );
            assert.match(read.text, /Look at 1 row first/u);
            assert.match(read.text, /You can still confirm/u);
            await act('flint', raw, 'prepare');
            const late = await w.visit(w.listUrl('custom_zorb'), yes(read));
            assert.match(late.text, /Zorb 2/u);
            assert.match(late.text, /changed since you read it/u);
            assert.deepEqual(
              [await stage('zorb', ids[0]!), await stage('zorb', ids[1]!)],
              ['dull', 'lit'],
              'a row was moved under another warning than the one that was read',
            );
            // Read again, without the warning, and then done.
            const again = await w.visit(w.listUrl('custom_zorb'), yes(late));
            assert.match(again.text, /Done: 1 row/u, again.text.slice(0, 900));
            assert.equal(await stage('zorb', ids[0]!), 'lit');
          },
        );

        await t.test(
          'all or none: one that cannot go keeps the other where it is',
          async () => {
            const ids: string[] = [];
            for (const name of ['Zorb 3', 'Zorb 4', 'Zorb 5'])
              ids.push(
                await create(id('entity', 'zorb'), {
                  [id('field', 'zorb_name')]: name,
                }),
              );
            await act('zorb', ids[0]!, 'light');
            await act('zorb', ids[1]!, 'light');
            const { tick, yes } = on('zorb', 'Drop them');
            const refused = await tick(ids);
            assert.equal(refused.status, 422, refused.text.slice(0, 900));
            assert.match(refused.text, /Zorb 5/u);
            assert.equal(await stage('zorb', ids[0]!), 'lit');
            const read = await tick(ids.slice(0, 2));
            const done = await w.visit(w.listUrl('custom_zorb'), yes(read));
            assert.match(done.text, /Done: 2 rows/u, done.text.slice(0, 900));
            for (const one of ids.slice(0, 2))
              assert.equal(await stage('zorb', one), 'gone');
            // The rows went away since: the same form still says what it did.
            for (const recordId of ids.slice(0, 2)) {
              const { revision } = await w.world.read('custom_zorb', recordId);
              const gone = await w.world.invoke('custom_zorb_archive', {
                recordId,
                expectedRevision: revision,
              } as never);
              assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            }
            assert.match(
              (await w.visit(w.listUrl('custom_zorb'), yes(read))).text,
              /it was done then: 2 rows/u,
            );
          },
        );
      },
    );
  },
);
