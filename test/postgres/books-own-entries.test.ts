// postgres-suite: postgres-composed
/**
 * BOOKS-CHECK-0: three entries a bookkeeper writes by hand every month are made
 * by record types a company builds itself, from fields, formulas, stages and a
 * posting rule. No code names the types.
 *
 * - "Weir dues", a payment on a loan: 10,000.00 left at 7 % a year, 500.00 paid.
 *   Interest 58.33, off the loan 441.67.
 * - "Moss share", one cost split by share: 850.00 at 60 %: 510.00 and 340.00.
 * - "Cairn report", income as work goes on: 12,000.00 agreed, 25 % told before,
 *   60 % now: 4,200.00.
 *
 * Each posts on its own step and is taken back by its reverse step. A company
 * that named no accounts is refused, and nothing is posted there.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { installableOpenItems } from '../helpers/open-item-fixture.js';
import { postingRuleCustomized } from '../helpers/posting-rule-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const role = (name: string) => `northstar.ledger:role.${name}`;
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const percent = { type: 'decimal', scale: 2, required: true };
const DAY = '2026-12-10';

type Term = Record<string, unknown>;
const sum = (operator: string, left: Term, right: Term): Term => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const number = (value: string): Term => ({ kind: 'decimalLiteral', value });

/** One type of the company: its fields, one formula, two steps and its rule. */
function ownType(
  label: string,
  fields: readonly Record<string, unknown>[],
  worked: string,
  formula: (field: (slug: string) => Term) => Term,
  legs: readonly (readonly [string, string, string | null])[],
) {
  const local = label.toLowerCase().replaceAll(' ', '_');
  const entity = `${NS}:entity.custom_${local}`;
  const field = (slug: string) => `${NS}:field.custom_${local}_${slug}`;
  const step = (slug: string) => `${NS}:transition.custom_${local}_${slug}`;
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Day', type: 'date', required: true },
        ...fields,
      ],
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity,
      value: {
        kind: 'derived',
        fieldId: field(worked),
        expression: formula((slug) => ({
          kind: 'field',
          fieldId: field(slug),
        })),
      },
    },
    {
      kind: 'declareLifecycle',
      entity,
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Booked' }, { label: 'Undone' }],
      transitions: [
        { label: 'Book', from: 'Open', to: 'Booked' },
        { label: 'Undo', from: 'Booked', to: 'Undone' },
      ],
    },
    {
      kind: 'addPostingRule',
      schemaVersion: 'v6',
      entity,
      postStep: step('book'),
      reverseStep: step('undo'),
      dateField: field('day'),
      currencyField: field('currency'),
      legs: legs.map(([side, roleName, slug], index) => ({
        legId: `leg_${String(index + 1)}`,
        side,
        roleId: role(roleName),
        scope: 'header',
        amount:
          slug === null
            ? { kind: 'balance' }
            : { kind: 'field', fieldId: field(slug) },
      })),
    },
  ];
}

const patches = [
  ...ownType(
    'Weir dues',
    [
      { label: 'Left', ...money, required: true },
      { label: 'Yearly rate', ...percent },
      { label: 'Paid', ...money, required: true },
      { label: 'Interest', ...money },
    ],
    'interest',
    (f) =>
      sum(
        'divide',
        sum('multiply', f('left'), f('yearly_rate')),
        number('1200'),
      ),
    [
      ['debit', 'other_expense', 'interest'],
      ['debit', 'loan', null],
      ['credit', 'cash', 'paid'],
    ],
  ),
  ...ownType(
    'Moss share',
    [
      { label: 'Total', ...money, required: true },
      { label: 'Share', ...percent },
      { label: 'First part', ...money },
    ],
    'first_part',
    (f) =>
      sum('divide', sum('multiply', f('total'), f('share')), number('100')),
    [
      ['debit', 'expense', 'first_part'],
      ['debit', 'other_expense', null],
      ['credit', 'accrued_liability', 'total'],
    ],
  ),
  ...ownType(
    'Cairn report',
    [
      { label: 'Agreed', ...money, required: true },
      { label: 'Told before', ...percent },
      { label: 'Done now', ...percent },
      { label: 'Income', ...money },
    ],
    'income',
    (f) =>
      sum(
        'divide',
        sum(
          'multiply',
          f('agreed'),
          sum('subtract', f('done_now'), f('told_before')),
        ),
        number('100'),
      ),
    [
      ['debit', 'other_current_asset', 'income'],
      ['credit', 'revenue', 'income'],
    ],
  ),
];

const ACCOUNTS = {
  '1010': 'cash',
  '1400': 'other_current_asset',
  '2100': 'accrued_liability',
  '2700': 'loan',
  '4000': 'revenue',
  '6000': 'expense',
  '7100': 'other_expense',
} as const;

const CASES = [
  {
    local: 'weir_dues',
    values: { left: '10000', yearly_rate: '7', paid: '500' },
    posted: ['1010 C 50000', '2700 D 44167', '7100 D 5833'],
  },
  {
    local: 'moss_share',
    values: { total: '850', share: '60' },
    posted: ['2100 C 85000', '6000 D 51000', '7100 D 34000'],
  },
  {
    local: 'cairn_report',
    values: { agreed: '12000', told_before: '25', done_now: '60' },
    posted: ['1400 D 420000', '4000 C 420000'],
  },
] as const;

test(
  'a loan payment, a cost split by share and income as work goes on are entries of a company’s own types',
  { timeout: 900_000 },
  async (t) => {
    const name = 'books-own-entries';
    await withEphemeralPostgres(
      name,
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const { authored, bindings } = postingRuleCustomized(patches);
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: installableOpenItems(authored, bindings),
          databaseUrl,
          tenantSlug: name,
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            name,
          );
          const invoke = async (
            operation: string,
            input: Record<string, unknown>,
          ) => {
            const result = await world.invoke(operation, input as never);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const scope = Object.values(
            (
              await pool.query<{ t: string; e: string }>(
                'SELECT p.tenant_id AS t,p.environment_id AS e FROM platform.active_release_pointers p JOIN platform.tenants x ON x.id=p.tenant_id WHERE x.slug=$1',
                [name],
              )
            ).rows[0]!,
          );
          const second = randomUUID();
          await invoke('legal_entity_create', {
            recordId: second,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_code`]: 'TWO',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          // Both keep books; only the first said which accounts it uses.
          for (const company of [COMPANY, second]) {
            for (const table of [
              'ledger_companies(tenant_id,environment_id,company_id,books_start)',
              'ledger_entry_counters(tenant_id,environment_id,company_id)',
              'ledger_account_maps(tenant_id,environment_id,company_id)',
            ])
              await pool.query(
                `INSERT INTO platform.${table} VALUES ($1,$2,$3${table.includes('books_start') ? ",'2026-01-01'" : ''}) ON CONFLICT DO NOTHING`,
                [...scope, company],
              );
            for (const [code, kind] of Object.entries(ACCOUNTS)) {
              if (company !== COMPANY) continue;
              const id = randomUUID();
              await pool.query(
                'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,$4,$5,$6,true,$5)',
                [...scope, company, id, code, role(kind)],
              );
              await pool.query(
                'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)',
                [...scope, company, role(kind), id],
              );
            }
          }
          const entries = async (recordId: string) =>
            (
              await pool.query<{ lines: string[] }>(
                `SELECT (SELECT array_agg(a.account_code||' '||l.side||' '||l.amount ORDER BY a.account_code, l.side)
                     FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                    WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id)) AS lines
                 FROM platform.ledger_entries x
                WHERE (x.tenant_id,x.environment_id,x.record_id)=($1,$2,$3) ORDER BY x.entry_number`,
                [...scope, recordId],
              )
            ).rows.map(({ lines }) => lines);
          const made = async (
            { local, values }: (typeof CASES)[number],
            company: string,
          ) => {
            const recordId = randomUUID();
            const field = (slug: string) =>
              `${NS}:field.custom_${local}_${slug}`;
            await invoke(`custom_${local}_create`, {
              recordId,
              legalEntityId: company,
              relations: {},
              values: Object.fromEntries(
                Object.entries({
                  name: 'December',
                  currency: 'CAD',
                  day: DAY,
                  ...values,
                }).map(([slug, value]) => [field(slug), value]),
              ),
            });
            return recordId;
          };
          for (const one of CASES)
            await t.test(one.local, async () => {
              const recordId = await made(one, COMPANY);
              assert.deepEqual(await entries(recordId), []);
              await invoke(`custom_${one.local}_action_book`, {
                recordId,
                expectedRevision: 1,
              });
              assert.deepEqual(await entries(recordId), [[...one.posted]]);
              await invoke(`custom_${one.local}_action_undo`, {
                recordId,
                expectedRevision: 2,
              });
              const all = await entries(recordId);
              assert.equal(all.length, 2);
              assert.deepEqual(
                all[1],
                one.posted.map((line) =>
                  line.replace(/ ([DC]) /u, (_, side) =>
                    side === 'D' ? ' C ' : ' D ',
                  ),
                ),
              );
              const theirs = await made(one, second);
              await assert.rejects(
                invoke(`custom_${one.local}_action_book`, {
                  recordId: theirs,
                  expectedRevision: 1,
                }),
                /account/iu,
              );
              assert.deepEqual(await entries(theirs), []);
            });
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
