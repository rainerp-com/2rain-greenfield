// postgres-suite: postgres-657 (estimate 133 s)
/**
 * CHANGE-RULE-THEN-1: the reverse step of a posted record whose lines stand
 * for sets. It may ask for another number of sets, and works the parts of each
 * set out again in its own save. The entry it takes back held them, and the
 * whole step was refused. Made-up record types (`sets-design.ts`).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { endedTotalRule, role, step } from '../helpers/posting-rule-fixture.js';
import {
  ent,
  fld,
  OFFERS,
  ORDER,
  PIECES,
  rel,
  setsChange,
  stockChange,
} from '../helpers/sets-design.js';
import { setsWorld } from '../helpers/sets-world.js';

const field = (type: string, label: string, more: object) => ({
  kind: 'addField',
  entity: ent(type),
  field: { label, ...more },
});
const decimal = { type: 'decimal', scale: 2 };
const own = (type: string, name: string) => ({
  kind: 'field',
  fieldId: fld(`${type}_${name}`),
});
const calculated = (
  type: string,
  name: string,
  operator: string,
  left: object,
  right: object,
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: ent(type),
  value: {
    kind: 'derived',
    fieldId: fld(`${type}_${name}`),
    expression: { kind: 'arithmetic', operator, left, right },
  },
});
const TIMES = fld(`${ORDER}_times`);
/** Sets = what the line says x the times of the order; the parts are worth
 * twice their number; "Unbook" asks for the times. */
const booksChange = [
  field(ORDER, 'Times', decimal),
  field(ORDER, 'Day', { type: 'date', required: true }),
  field(ORDER, 'Currency', { type: 'currency', required: true }),
  field(OFFERS, 'Each time', decimal),
  field(PIECES, 'Worth', decimal),
  calculated(OFFERS, 'how_many', 'multiply', own(OFFERS, 'each_time'), {
    kind: 'path',
    relationIds: [rel(`${OFFERS}_parent`)],
    fieldId: TIMES,
  }),
  calculated(
    PIECES,
    'worth',
    'add',
    own(PIECES, 'pieces'),
    own(PIECES, 'pieces'),
  ),
  {
    kind: 'extendLifecycle',
    entity: ent(ORDER),
    states: [{ label: 'Booked', role: 'inProgress' }],
    transitions: [
      { label: 'Book', from: 'Open', to: 'Booked' },
      { label: 'Unbook', from: 'Booked', to: 'Open' },
    ],
  },
  ...[true, false].map((required) => ({
    kind: 'requireApproval',
    entity: ent(ORDER),
    action: 'Unbook',
    ...(required ? { argumentFields: [TIMES] } : { required: false }),
  })),
];
const worth = fld(`${PIECES}_worth`);
const rule = {
  ...(endedTotalRule()[0] as object),
  entity: ent(ORDER),
  postStep: step(`${ORDER}_book`),
  reverseStep: step(`${ORDER}_unbook`),
  dateField: fld(`${ORDER}_day`),
  currencyField: fld(`${ORDER}_currency`),
  lineRelation: rel(`${PIECES}_parent`),
  legs: [
    {
      legId: 'cost',
      side: 'debit',
      roleId: role('expense'),
      scope: 'line',
      amount: { kind: 'field', fieldId: worth },
    },
    {
      legId: 'owed',
      side: 'credit',
      roleId: role('accrued_liability'),
      scope: 'header',
      amount: { kind: 'lineSum', fieldId: worth },
    },
  ],
};

test('the reverse step works the parts of a set out again', () =>
  withEphemeralPostgres(
    'posted-then-sets',
    async ({ connection, pool }) => {
      const w = await setsWorld(connection, pool, 'posted-then-sets', {
        first: [stockChange(), setsChange('quib'), ...booksChange],
        then: [rule],
      });
      try {
        const { tenantId, environmentId } = w.app.runtime.identity;
        const books = async (sql: string, params: readonly unknown[]) => {
          const db = await pool.connect();
          try {
            await db.query('BEGIN');
            await db.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
              [tenantId, environmentId],
            );
            await db.query(sql, [...params]);
            await db.query('COMMIT');
          } finally {
            db.release();
          }
        };
        await books('SELECT north_star_internal.ledger_provision_company($1)', [
          COMPANY,
        ]);
        await books(
          'SELECT north_star_internal.ledger_set_books_start($1,$2)',
          [COMPANY, '2026-01-01'],
        );
        for (const [code, kind] of [
          ['2100', 'accrued_liability'],
          ['6100', 'expense'],
        ] as const)
          await books(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [COMPANY, randomUUID(), code, role(kind), `Account ${code}`],
          );
        const wheel = await w.stockItem('WHEEL', '200');
        const cart = await w.quib('Cart', [{ qty: '3', item: wheel }]);
        const order = await w.makes(
          ORDER,
          { name: 'Two', times: '2', day: '2026-12-12', currency: 'CAD' },
          { take_from: w.van },
        );
        const line = await w.makes(
          OFFERS,
          { line_number: '1', words: 'Set', each_time: '1', price: '100' },
          { parent: order, quib: cart },
        );
        /** 'succeeded', or the words of the refusal. */
        const said = async (operation: string, input: object) =>
          w.world
            .invoke(operation, input as never)
            .then(({ outcome }) => outcome)
            .catch((error: unknown) => String((error as Error).message));
        const act = async (action: string, times?: string) =>
          said(`custom_${ORDER}_action_${action}`, {
            recordId: order,
            expectedRevision: await w.revision(ORDER, order),
            ...(times && { arguments: { [TIMES]: times } }),
          });
        const booked = async () =>
          (
            await pool.query<{ said: string }>(
              `SELECT x.reason_code || ' ' ||
                      (SELECT sum(l.amount)::text FROM platform.ledger_lines l
                        WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id) AND l.side='D') AS said
                 FROM platform.ledger_entries x
                WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4)
                ORDER BY x.entry_number`,
              [tenantId, environmentId, COMPANY, order],
            )
          ).rows.map(({ said }) => said);

        assert.deepEqual(await w.pieces(order), [[wheel, '6', line]]);
        assert.equal(await act('book'), 'succeeded');
        assert.deepEqual(await booked(), ['postingRule.post 1200']);
        // Any change that goes live: the list of what was posted is read anew.
        await w.ship(field(ORDER, 'Remark', { type: 'text' }));

        // A person's own save of the line is refused by the stage of the order.
        assert.match(
          await said(`custom_${OFFERS}_update`, {
            recordId: line,
            expectedRevision: await w.revision(OFFERS, line),
            patch: { [fld(`${OFFERS}_each_time`)]: '4' },
          }),
          /does not hold on the parent/u,
          'a set of a posted record took another number',
        );
        assert.equal(
          await act('unbook', '5'),
          'succeeded',
          'the parts of a set held the reverse step',
        );
        assert.deepEqual(await booked(), [
          'postingRule.post 1200',
          'postingRule.reverse 1200',
        ]);
        assert.deepEqual(await w.pieces(order), [[wheel, '15', line]]);
        assert.equal(await act('book'), 'succeeded');
        assert.equal((await booked()).at(-1), 'postingRule.post 3000');

        // An entry whose release nobody can prove holds its record whole. Its
        // reverse step is the one way out, so that one is let through.
        const lost = await pool.connect();
        try {
          await lost.query('BEGIN');
          await lost.query("SET LOCAL session_replication_role='replica'");
          const { rowCount } = await lost.query(
            `UPDATE platform.trust_business_change_documents d SET writer_xid='1'
               FROM platform.ledger_entries x
              WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3)
                AND (d.tenant_id,d.environment_id,d.writer_xid,d.record_id)=(x.tenant_id,x.environment_id,x.written_xact,x.record_id::text)`,
            [tenantId, environmentId, order],
          );
          assert.ok(rowCount, 'no receipt was taken away');
          await lost.query('COMMIT');
        } finally {
          lost.release();
        }
        assert.equal(
          await act('unbook', '1'),
          'succeeded',
          'an entry without its receipt could never be taken back',
        );
        assert.equal((await booked()).at(-1), 'postingRule.reverse 3000');
        assert.deepEqual(await w.pieces(order), [[wheel, '3', line]]);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ));
