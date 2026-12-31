// postgres-suite: postgres-387 (estimate 149 s)
// AGEING-STATEMENTS-1: who owes what, and since when, over every declared
// open item, at a chosen day, beside the ledger's control account; and one
// customer's or supplier's statement.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier } from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import type { OpenAccountsAnswer } from '../../packages/canonical-model/src/open-item-history.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { previewPosting } from '../helpers/billing-drafts-world.js';
import {
  installableOpenItems,
  NOTE,
  NS,
  openItemAuthored,
  type Authored,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

type Direction = 'receivable' | 'payable';
type Kind = 'fee_note' | 'receipt' | 'credit_note';
type Accounts = Extract<OpenAccountsAnswer, { kind: 'accounts' }>;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const role = (name: string) => `northstar.ledger:role.${name}`;

/** The posting fixture, with the due date a charge ages by. */
function application(direction: Direction) {
  const { authored, bindings } = openItemAuthored({
    posting: true,
    payable: direction === 'payable',
    extraPatches: [
      {
        kind: 'addField',
        entity: NOTE,
        field: { label: 'Due date', type: 'date' },
      },
    ],
  });
  authored.openItems.find(
    (item: Authored) => item.entityId === NOTE,
  ).dueDateFieldId = authored.fields.find(
    (f: Authored) => f.entity.targetId === NOTE && f.label === 'Due date',
  ).fieldId;
  return installableOpenItems(authored, bindings);
}

for (const direction of ['receivable', 'payable'] as const)
  test(
    `${direction} balances by age and one account's statement`,
    { timeout: 900_000 },
    async (t) => {
      const slug = 'open-accounts-' + direction;
      await withEphemeralPostgres(
        slug,
        async ({ connection: c, pool }) => {
          const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
          const app = await startComposedApplication({
            compiledApplication: application(direction),
            port: 0,
            tenantSlug: slug,
            databaseUrl,
          });
          try {
            const world = worldOver(app.runtime, slug, databaseUrl, slug);
            const { tenantId, environmentId } = await app.runtime.entry.run(
              manager,
              async (view) => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
              }),
            );
            const scope = [tenantId, environmentId];
            const ok = async (
              local: string,
              input: Record<string, unknown>,
            ) => {
              const result = await world.invoke(local, input as never);
              assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
              return result;
            };
            const second = randomUUID();
            await ok('legal_entity_create', {
              recordId: second,
              relations: {},
              values: {
                [NS + ':field.legal_entity_name']: 'Second company',
                [NS + ':field.legal_entity_code']: 'OA2',
                [NS + ':field.legal_entity_is_default']: false,
                [NS + ':field.legal_entity_status']:
                  NS + ':option.legal_entity_status_active',
              },
            });
            const party = async (name: string) => {
              const recordId = randomUUID();
              await ok('custom_account_create', {
                recordId,
                relations: {},
                values: { [NS + ':field.custom_account_name']: name },
              });
              return recordId;
            };
            const aspen = await party('Aspen');
            const birch = await party('Birch & Co');
            const startBooks = async (company: string) => {
              await pool.query(
                `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')
                 ON CONFLICT (tenant_id,environment_id,company_id) DO UPDATE SET books_start=EXCLUDED.books_start`,
                [...scope, company],
              );
              await pool.query(
                'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
                [...scope, company],
              );
              for (const [code, kind] of [
                ['1000', 'undeposited_funds'],
                ['1100', 'receivable'],
                ['2000', 'payable'],
                ['4000', 'revenue'],
                ['6000', 'expense'],
              ] as const)
                await pool.query(
                  'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
                  [...scope, company, code, role(kind)],
                );
            };
            await startBooks(COMPANY);
            const issue = async (
              kind: Kind,
              amount: string,
              day: string,
              options: {
                party?: string;
                due?: string;
                currency?: string;
                company?: string;
              } = {},
            ) => {
              const company = options.company ?? COMPANY;
              const field = (suffix: string) =>
                `${NS}:field.custom_${kind}_${suffix}`;
              const recordId = randomUUID();
              const entered = String(Number(amount));
              await ok(`custom_${kind}_create`, {
                recordId,
                legalEntityId: company,
                values: {
                  [field('name')]: 'Document',
                  [field('currency')]: options.currency ?? 'CAD',
                  [field('document_date')]: day,
                  ...(options.due && { [field('due_date')]: options.due }),
                  ...(kind === 'receipt' && { [field('amount')]: entered }),
                },
                relations: {
                  [`${NS}:relation.custom_${kind}_account`]:
                    options.party ?? aspen,
                },
              });
              const line = randomUUID();
              if (kind !== 'receipt')
                await ok(`custom_${kind}_lines_create`, {
                  recordId: line,
                  legalEntityId: company,
                  values: {
                    [field('lines_line_number')]: '1',
                    [field('lines_amount')]: entered,
                    [field('lines_item')]: role(
                      direction === 'receivable' ? 'revenue' : 'expense',
                    ),
                  },
                  relations: {
                    [`${NS}:relation.custom_${kind}_lines_parent`]: recordId,
                  },
                });
              const action = `custom_${kind}_action_issue`;
              await ok(action, {
                recordId,
                expectedRevision: 1,
                arguments: {
                  total: amount,
                  postingDigest: (
                    await previewPosting(pool, world, action, recordId, company)
                  ).postingDigest,
                  ...(kind !== 'receipt' && {
                    lineSetDigest: openItemLineSetDigest([
                      { recordId: line, revision: 1 },
                    ]),
                  }),
                },
              });
              return recordId;
            };
            const read = (
              input: Partial<
                Parameters<typeof app.runtime.openAccounts.read>[1]
              > = {},
            ) =>
              app.runtime.entry.run(manager, (view) =>
                app.runtime.openAccounts.read(view, {
                  direction,
                  company: COMPANY,
                  ...input,
                }),
              );
            const accounts = async (
              input: Parameters<typeof read>[0] = {},
            ): Promise<Accounts> => {
              const answer = await read(input);
              assert.ok(answer.kind === 'accounts', JSON.stringify(answer));
              return answer;
            };
            const table = (answer: Accounts, currency = 'CAD') =>
              answer.ageing
                .find((a) => a.currency === currency)
                ?.rows.map((r) => [r.partyTitle, ...r.bands, r.credits, r.net]);

            const early = await issue('fee_note', '700.00', '2020-05-03', {
              due: '2020-06-02',
            });
            await issue('fee_note', '240.00', '2020-06-10', {
              due: '2020-07-10',
            });
            const withdrawn = await issue('fee_note', '90.00', '2020-05-20', {
              party: birch,
            });
            const paid = await issue('receipt', '300.00', '2020-06-15');
            await issue('credit_note', '50.00', '2020-06-20');
            await useOtherCurrencies(pool, COMPANY, {
              USD: [['2020-06-16', '1.35']],
            });
            await issue('receipt', '12.00', '2020-06-16', { currency: 'USD' });
            const matched = randomUUID();
            await ok('custom_receipt_application_create', {
              recordId: paid,
              expectedRevision: 2,
              arguments: {
                lines: [
                  {
                    applicationId: matched,
                    target: early,
                    amount: '300.00',
                  },
                ],
              },
            });
            await ok('custom_fee_note_action_void', {
              recordId: withdrawn,
              expectedRevision: 2,
              arguments: {},
            });

            await t.test(
              'an earlier day ignores what happened later',
              async () => {
                const june = await accounts({ day: '2020-06-12' });
                assert.deepEqual(
                  table(june),
                  [
                    [
                      'Aspen',
                      '240.00',
                      '700.00',
                      '0.00',
                      '0.00',
                      '0.00',
                      '0.00',
                      '0.00',
                      '940.00',
                    ],
                    [
                      'Birch & Co',
                      '0.00',
                      '0.00',
                      '0.00',
                      '0.00',
                      '0.00',
                      '90.00',
                      '0.00',
                      '90.00',
                    ],
                  ],
                  'a later payment or withdrawal reached an earlier day',
                );
                // Received by then, matched to its document only today.
                const later = await accounts({ day: '2020-06-30' });
                assert.deepEqual(table(later)![0], [
                  'Aspen',
                  '240.00',
                  '700.00',
                  '0.00',
                  '0.00',
                  '0.00',
                  '0.00',
                  '350.00',
                  '590.00',
                ]);
                const today = await accounts();
                assert.deepEqual(table(today), [
                  [
                    'Aspen',
                    '0.00',
                    '0.00',
                    '0.00',
                    '0.00',
                    '640.00',
                    '0.00',
                    '50.00',
                    '590.00',
                  ],
                ]);
              },
            );

            await t.test(
              'the business chooses where each group ends',
              async () => {
                const chosen = await accounts({
                  day: '2020-06-12',
                  ends: [7, 14],
                });
                assert.deepEqual(
                  chosen.bands.map((b) => b.label),
                  [
                    'Not yet due',
                    '1–7 days late',
                    '8–14 days late',
                    'Over 14 days late',
                  ],
                );
                assert.deepEqual(table(chosen)![0]!.slice(1, 5), [
                  '240.00',
                  '0.00',
                  '700.00',
                  '0.00',
                ]);
              },
            );

            await t.test(
              'each currency stands alone and equals its control account',
              async () => {
                for (const [day, cad, usd] of [
                  ['2020-06-12', '1030.00', null],
                  ['2020-06-30', '680.00', '-12.00'],
                  [undefined, '590.00', '-12.00'],
                ] as const) {
                  const answer = await accounts({ day });
                  assert.deepEqual(
                    answer.ageing.map((a) => [a.currency, a.total.net]),
                    [['CAD', cad], ...(usd ? [['USD', usd]] : [])],
                    'two currencies were added together',
                  );
                  assert.deepEqual(
                    answer.ledger,
                    {
                      kind: 'compared',
                      rows: [
                        {
                          currency: 'CAD',
                          listed: cad,
                          ledger: cad,
                          difference: '0.00',
                        },
                        ...(usd
                          ? [
                              {
                                currency: 'USD',
                                listed: usd,
                                ledger: usd,
                                difference: '0.00',
                              },
                            ]
                          : []),
                      ],
                    },
                    'the listed total is not the control account',
                  );
                }
              },
            );

            await t.test(
              'a statement runs from opening to closing',
              async () => {
                const { statement, ledger } = await accounts({
                  partyId: aspen,
                  since: '2020-06-01',
                  day: '2020-06-30',
                });
                assert.equal(ledger, null);
                assert.equal(statement?.partyTitle, 'Aspen');
                const [cad, usd] = statement.accounts;
                assert.deepEqual(
                  [cad!.opening, cad!.charges, cad!.credits, cad!.closing],
                  ['700.00', '240.00', '350.00', '590.00'],
                );
                assert.deepEqual(
                  cad!.lines.map((l) => [l.day, l.charge, l.credit, l.balance]),
                  [
                    ['2020-06-10', '240.00', null, '940.00'],
                    ['2020-06-15', null, '300.00', '640.00'],
                    ['2020-06-20', null, '50.00', '590.00'],
                  ],
                );
                assert.deepEqual(
                  [usd!.currency, usd!.opening, usd!.closing],
                  ['USD', '0.00', '-12.00'],
                );
                const birchs = await accounts({
                  partyId: birch,
                  since: '2020-01-01',
                });
                assert.deepEqual(
                  birchs.statement?.accounts[0]?.lines.map((l) => [
                    l.kind,
                    l.balance,
                  ]),
                  [
                    ['issued', '90.00'],
                    ['withdrawn', '0.00'],
                  ],
                );
              },
            );

            await t.test(
              'the pages show it and the statement prints',
              async () => {
                const get = async (query: string) => {
                  const response = await fetch(
                    `${app.baseUrl}/?${query}`,
                    manager,
                  );
                  return {
                    status: response.status,
                    html: await response.text(),
                  };
                };
                const list = await get(
                  `openAccounts=${direction}&company=${COMPANY}&day=2020-06-30&ends=30,60`,
                );
                assert.equal(list.status, 200);
                assert.match(
                  list.html,
                  /this total equals the ledger’s \w+ account, 680\.00/u,
                  'the page total is not the control account',
                );
                assert.match(list.html, /31–60 days late/u);
                assert.match(list.html, new RegExp(`party=${aspen}`, 'u'));
                const home = await get('');
                assert.match(
                  home.html,
                  new RegExp(`openAccounts=${direction}`, 'u'),
                );
                const print = await get(
                  `openAccounts=${direction}&company=${COMPANY}&party=${aspen}&since=2020-06-01&day=2020-06-30&print=yes`,
                );
                assert.equal(print.status, 200);
                assert.match(print.html, /class="print-document"/u);
                assert.match(
                  print.html,
                  /Opening balance[\s\S]*700\.00[\s\S]*Closing balance[\s\S]*590\.00/u,
                );
                // The paper itself. The demo's "Acting as" bar above it is a form
                // and brings the page's one script; a signed-in person has no bar
                // (`brought-buttons-saved.test.ts` holds a paper without a form).
                const paper = /<main[\s\S]*<\/main>/u.exec(print.html)?.[0];
                assert.ok(paper);
                assert.doesNotMatch(paper, /<form|<nav|<script/u);
                for (const [query, status] of [
                  ['ends=60,30', 422],
                  ['day=2999-01-01', 422],
                  ['day=2020-06-30&since=2020-07-01', 422],
                  ['day=30-06-2020', 422],
                  ['company=' + randomUUID(), 404],
                ] as const)
                  assert.equal(
                    (
                      await get(
                        `openAccounts=${direction}&${query.startsWith('company') ? '' : `company=${COMPANY}&`}${query}`,
                      )
                    ).status,
                    status,
                  );
              },
            );

            await t.test(
              'a stored amount its own history does not prove shows no figure',
              async () => {
                const noteTable = `north_star_module.${escapeIdentifier(physicalNameFor('table', NOTE))}`;
                const col = (suffix: string) =>
                  escapeIdentifier(
                    physicalNameFor(
                      'column',
                      `${NS}:field.custom_fee_note_${suffix}`,
                    ),
                  );
                const move = async (by: string) => {
                  const client = await pool.connect();
                  try {
                    await client.query('BEGIN');
                    await client.query(
                      "SET LOCAL session_replication_role='replica'",
                    );
                    const moved = await client.query(
                      `UPDATE ${noteTable} SET ${col('applied')}=${col('applied')}+$2::numeric, ${col('balance')}=${col('balance')}-$2::numeric WHERE record_id=$1`,
                      [early, by],
                    );
                    assert.equal(moved.rowCount, 1);
                    await client.query('COMMIT');
                  } finally {
                    client.release();
                  }
                };
                await move('100.00');
                const answer = await read({ day: '2020-06-30' });
                await move('-100.00');
                assert.deepEqual(
                  answer,
                  { kind: 'unproven' },
                  'a figure was shown that its own history does not prove',
                );
                await accounts();
              },
            );

            await t.test(
              'a payment taken back off a document leaves both open again',
              async () => {
                await ok('custom_receipt_application_archive', {
                  recordId: paid,
                  expectedRevision: 3,
                  arguments: { applicationIds: [matched] },
                });
                const answer = await accounts();
                assert.deepEqual(table(answer)![0]!.slice(5), [
                  '940.00',
                  '0.00',
                  '350.00',
                  '590.00',
                ]);
              },
            );

            await t.test(
              'one company never counts another, and a gap is stated',
              async () => {
                // Another company's document for the same customer, before that
                // company starts its books.
                await issue('fee_note', '5000.00', '2020-05-01', {
                  company: second,
                  due: '2020-05-31',
                });
                assert.equal(
                  (await accounts()).ageing[0]?.total.net,
                  '590.00',
                  'another company’s document was counted here',
                );
                const other = await accounts({ company: second });
                assert.equal(other.ageing[0]?.total.net, '5000.00');
                assert.notEqual(other.ledger?.kind, 'compared');
                await startBooks(second);
                const started = await accounts({ company: second });
                assert.deepEqual(
                  started.ledger,
                  {
                    kind: 'compared',
                    rows: [
                      {
                        currency: 'CAD',
                        listed: '5000.00',
                        ledger: '0.00',
                        difference: '5000.00',
                      },
                    ],
                  },
                  'the ledger disagreed without a word',
                );
                const page = await fetch(
                  `${app.baseUrl}/?openAccounts=${direction}&company=${second}`,
                  manager,
                );
                assert.equal(page.status, 200);
                assert.match(
                  await page.text(),
                  /this total does not equal the ledger\.<\/strong> Here 5,000\.00, the ledger’s \w+ account 0\.00, a difference of 5,000\.00/u,
                  'the page did not say by how much the ledger differs',
                );
              },
            );

            const revoke = (permission: string) =>
              pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL',
                [tenantId, permission],
              );
            await t.test(
              'without the posted books the page says it was not compared',
              async () => {
                await revoke('northstar.ledger:permission.journal_read');
                const answer = await accounts();
                assert.deepEqual(answer.ledger, { kind: 'notReadable' });
                assert.equal(answer.ageing.length, 2);
              },
            );
            await t.test(
              'one withheld list withholds the whole answer',
              async () => {
                await revoke(NS + ':permission.custom_credit_note_read');
                assert.deepEqual(
                  await read(),
                  { kind: 'unavailable' },
                  'a total was shown without a list the person may not read',
                );
              },
            );
          } finally {
            await app.close();
          }
        },
        LINEAGE_INSTALL_VOLUME,
      );
    },
  );
