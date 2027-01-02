// postgres-suite: postgres-879 (estimate 115 s)
/**
 * ADOPT-1 on PostgreSQL: papers issued before the books began enter them as
 * themselves. An invoice of 100.00 with 40.00 paid and 10.00 credited enters as
 * 100.00, 40.00 and 10.00, all three or none; after every later act what the
 * papers say is what the account holds, to the cent.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BILL,
  BILL_PAYMENT,
  CREDIT,
  EVE,
  firstOf,
  INVOICE,
  LINE_CREDIT,
  NS,
  PAYMENT,
  saidBy,
  START,
  withOlderPapers,
  type Paper,
} from '../helpers/older-papers-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

test(
  'older papers enter the books whole, with the papers that hold their money',
  { timeout: 900_000 },
  async (t) => {
    await withOlderPapers('adopt-papers', async (w) => {
      const party = await w.supplier('Party A');
      const pair = async (at: string) => {
        const invoice = [
          INVOICE,
          await w.paper(at, INVOICE, party, '100'),
        ] as const;
        const payment = [
          PAYMENT,
          await w.paper(at, PAYMENT, party, '40'),
        ] as const;
        const off = await w.use(payment, [invoice[1], '40']);
        return { invoice, payment, off };
      };
      /** The two lines of the one entry a paper came in with. */
      const entryOf = async ([type, id]: Paper) =>
        (
          await w.pool.query<{ line: string }>(
            `SELECT x.accounting_date::text||' '||x.entry_kind||' '||a.account_code||' '||l.side||' '||l.amount AS line
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
               JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.account_id)=(l.tenant_id,l.environment_id,l.account_id)
              WHERE x.source_type_id=$1 AND x.record_id=$2 ORDER BY a.account_code`,
            [`${NS}:entity.${type}`, id],
          )
        ).rows.map((r) => r.line);

      await t.test(
        'four groups under one yes, and every later act leaves papers and account equal',
        async () => {
          const at = await w.company('WHOLE');
          const { invoice, payment, off } = await pair(at);
          const named = [
            LINE_CREDIT,
            await w.paper(at, LINE_CREDIT, party, '10', {
              credits: invoice[1],
            }),
          ] as const;
          const offNamed = await w.use(named, [invoice[1], '10']);
          const spare = [
            PAYMENT,
            await w.paper(at, PAYMENT, party, '25'),
          ] as const;
          const credit = [
            CREDIT,
            await w.paper(at, CREDIT, party, '30'),
          ] as const;
          const second = [
            INVOICE,
            await w.paper(at, INVOICE, party, '50'),
          ] as const;
          await w.use(credit, [second[1], '20']);
          const bill = [BILL, await w.paper(at, BILL, party, '80')] as const;
          const paid = [
            BILL_PAYMENT,
            await w.paper(at, BILL_PAYMENT, party, '90'),
          ] as const;
          const offBill = await w.use(paid, [bill[1], '80']);
          await w.begin(at);

          const yes = await w.agree(at, [
            [invoice, payment, named],
            [spare],
            [credit, second],
            [bill, paid],
          ]);
          assert.equal(await w.entriesOf(at), 0, 'a yes booked something');
          await w.enter(at, yes, 1);
          await w.stands(at, 5000, 'the first group');
          await w.enter(at, yes, 2);
          await w.stands(at, 2500, 'money that is left');
          await w.enter(at, yes, 3);
          await w.stands(at, 4500, 'a credit and its invoice');
          await w.enter(at, yes, 4);
          await w.stands(at, 1000, 'a bill and its payment', '2000');
          assert.deepEqual(
            await entryOf(invoice),
            [`${EVE} opening 1100 D 10000`, `${EVE} opening 3900 C 10000`],
            'a paper entered with something else than its total',
          );
          assert.deepEqual(await entryOf(payment), [
            `${EVE} opening 1100 C 4000`,
            `${EVE} opening 3900 D 4000`,
          ]);
          assert.deepEqual(await entryOf(bill), [
            `${EVE} opening 2000 C 8000`,
            `${EVE} opening 3900 D 8000`,
          ]);
          assert.deepEqual(await entryOf(paid), [
            `${EVE} opening 2000 D 9000`,
            `${EVE} opening 3900 C 9000`,
          ]);

          const fresh = [
            PAYMENT,
            await w.paper(at, PAYMENT, party, '15', { day: w.today() }),
          ] as const;
          await w.stands(at, 3000, 'new money');
          const offFresh = await w.use(fresh, [invoice[1], '10']);
          await w.stands(at, 3000, 'new money on an older invoice');
          await w.use(spare, [invoice[1], '5']);
          await w.stands(at, 3000, 'older money on an older invoice');
          await offFresh();
          await w.stands(at, 3000, 'new money taken off');
          await offNamed();
          await w.voidIt(named);
          await w.stands(at, 4000, 'the credit that named the invoice is void');
          await off();
          await w.stands(at, 4000, 'the older money is off');
          await w.voidIt(payment);
          await w.stands(at, 8000, 'the older payment is void');
          await offBill();
          await w.voidIt(paid);
          await w.stands(at, -8000, 'the older payment is void', '2000');
          await w.voidIt(bill);
          await w.stands(at, 0, 'the bill is void', '2000');
          assert.deepEqual(
            (await entryOf(payment)).sort(),
            [
              `${EVE} opening 1100 C 4000`,
              `${EVE} opening 1100 D 4000`,
              `${EVE} opening 3900 C 4000`,
              `${EVE} opening 3900 D 4000`,
            ],
            'a void is not the exact opposite on the same day',
          );
        },
      );

      await t.test(
        'the older money is taken off and the invoice made void: -60.00, not wrong by 40.00',
        async () => {
          const at = await w.company('OFFVOID');
          const invoice = [
            INVOICE,
            await w.paper(at, INVOICE, party, '100'),
          ] as const;
          // Something is left on both, so that what is left would agree at first.
          const payment = [
            PAYMENT,
            await w.paper(at, PAYMENT, party, '60'),
          ] as const;
          const off = await w.use(payment, [invoice[1], '40']);
          await w.begin(at);
          await w.bring(at, [payment, invoice]);
          await w.stands(at, 4000, 'entered');
          await off();
          await w.voidIt(invoice);
          await w.stands(at, -6000, 'a paper entered with what was left on it');
          await w.voidIt(payment);
          await w.stands(at, 0, 'both are void');
        },
      );

      await t.test(
        'half a group stays out, either half, and by whatever way it comes',
        async () => {
          const at = await w.company('HALF');
          const { invoice, payment } = await pair(at);
          await w.begin(at);
          for (const half of [invoice, payment])
            assert.match(
              await saidBy(w.agree(at, [[half]])),
              /openItemAdopt\.usedOutside/u,
              'half a group was agreed to',
            );
          assert.match(
            await saidBy(w.agree(at, [[invoice], [payment]])),
            /openItemAdopt\.usedOutside/u,
            'two halves stood in two groups',
          );
          // Not by this road: the note of one paper alone, written by the owner of the tables.
          const by = async (paper: Paper) => {
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [w.tenantId, w.environmentId],
              );
              const [entity, grant] = [
                `${NS}:entity.${paper[0]}`,
                randomUUID(),
              ];
              await client.query(
                `INSERT INTO platform.open_item_approval_grants(tenant_id,environment_id,grant_id,capability_id,principal_id,human_id,release_id,fence,operation_id,request_key,input,channel)
                 VALUES ($1,$2,$3,'northstar.openitem:capability.some_other_way',$4,$4,$5,1,'some:operation.other',gen_random_uuid(),'{}','UI')`,
                [w.tenantId, w.environmentId, grant, w.manager, w.releaseId],
              );
              const accounts = w.accountsFor(at, [[paper]])[0]!;
              const { rows } = await client.query<{ entry: string }>(
                `SELECT north_star_internal.ledger_write_entry($1,$2,'opening',$3,'CAD',$4,$5,NULL) AS entry`,
                [
                  w.releaseId,
                  at,
                  { civil: EVE },
                  JSON.stringify([
                    {
                      accountId: accounts.control,
                      side: paper[0] === PAYMENT ? 'C' : 'D',
                      amount: 4000,
                    },
                    {
                      accountId: accounts.against,
                      side: paper[0] === PAYMENT ? 'D' : 'C',
                      amount: 4000,
                    },
                  ]),
                  {
                    reasonCode: 'openItem.carryIn',
                    sourceTypeId: entity,
                    recordId: paper[1],
                    operationReceiptId: randomUUID(),
                    entryOrdinal: 1,
                  },
                ],
              );
              await client.query(
                `INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code)
                 VALUES ($1,$2,$3,$4,$5,'openItem.carryIn',$6,$7,'CAD')`,
                [
                  w.tenantId,
                  w.environmentId,
                  at,
                  entity,
                  paper[1],
                  grant,
                  rows[0]!.entry,
                ],
              );
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          };
          for (const half of [invoice, payment])
            assert.match(
              await saidBy(by(half)),
              /openItemAdopt\.usedOutside/u,
              'half a group stood in the books by another way',
            );
          assert.equal(await w.entriesOf(at), 0);
          await w.bring(at, [invoice, payment]);
          await w.stands(at, 6000, 'the whole group');
        },
      );

      await t.test(
        'what may not enter is refused by name, and nothing of its group stands',
        async () => {
          const at = await w.company('NAMED');
          const other = await w.company('OTHER');
          const make = async (day?: string): Promise<Paper> => [
            INVOICE,
            await w.paper(at, INVOICE, party, '10', { ...(day && { day }) }),
          ];
          const good = await make();
          const inside = await make(w.today());
          const gone = await make();
          await w.voidIt(gone);
          const taxed = await make();
          const owed = await make();
          const elsewhere = [
            INVOICE,
            await w.paper(other, INVOICE, party, '10'),
          ] as const;
          const leaver = await w.supplier('Party gone');
          const left = [
            INVOICE,
            await w.paper(at, INVOICE, leaver, '10'),
          ] as const;
          /** The stored evidence of a tax, as the issue of a taxed paper leaves it. */
          const evidence = async (
            record: string,
            total: string,
            own: string,
          ) => {
            const id = randomUUID();
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role = 'replica'",
              );
              await client.query(
                `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,invocation_id,
                   direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
                 VALUES ($1,$2,$3,$4,$5,$6,gen_random_uuid(),'output','charge','CAD',$7,'documentDate',2,10,$8::numeric,10+$8::numeric)`,
                [
                  w.tenantId,
                  w.environmentId,
                  id,
                  at,
                  `${NS}:entity.${INVOICE}`,
                  record,
                  EVE,
                  total,
                ],
              );
              await client.query(
                `INSERT INTO platform.document_tax_component_totals(tenant_id,environment_id,assessment_id,component_id,jurisdiction_id,taxable_base,exempt_base,
                   unrounded,tax,recoverable,self_assessed) VALUES ($1,$2,$3,'tax-s','place-1',10,0,$4::numeric,$4::numeric,0,true)`,
                [w.tenantId, w.environmentId, id, own],
              );
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          };
          await evidence(taxed[1], '0.50', '0');
          await evidence(owed[1], '0', '0.50');
          const draft = randomUUID();
          await w.world.invoke(`${INVOICE}_create`, {
            recordId: draft,
            legalEntityId: at,
            values: {
              [`${NS}:field.${INVOICE}_name`]: 'Draft',
              [`${NS}:field.${INVOICE}_currency`]: 'CAD',
              [`${NS}:field.${INVOICE}_document_date`]: EVE,
            },
            relations: { [`${NS}:relation.${INVOICE}_customer`]: party },
          } as never);
          // A name with papers is not archived by hand; a merge or an older program may have.
          await w.pool.query(
            `UPDATE ${w.table(`${NS}:entity.party`).name} SET archived_at=clock_timestamp() WHERE record_id=$1`,
            [leaver],
          );
          await w.begin(at);
          const drafted = [
            { ...(await w.read([good]))[0]!, record: draft },
          ] as const;

          for (const [what, group, word] of [
            ['a paper dated inside the books', [inside], 'datedInsideTheBooks'],
            ['a void paper', [gone], 'paperVoid'],
            ['sales tax on the paper', [taxed], 'taxInside'],
            ['tax the company owes itself', [owed], 'taxInside'],
            ['a paper of another company', [elsewhere], 'paperUnavailable'],
            ['an archived name', [left], 'nameUnavailable'],
          ] as const)
            assert.match(
              await saidBy(w.agree(at, [[good], [...group]])),
              new RegExp(`openItemAdopt\\.${word}: ${group[0][1]}`, 'u'),
              `${what} was agreed to`,
            );
          assert.match(
            await saidBy(w.agree(at, [[good]], { listed: [drafted] })),
            /openItemAdopt\.notIssued/u,
            'a draft was agreed to',
          );
          const [read] = await w.read([good]);
          for (const wrong of [
            { total: '9.00' },
            { left: '9.00' },
            { revision: read!.revision + 1 },
          ])
            assert.match(
              await saidBy(
                w.agree(at, [[good]], { listed: [[{ ...read!, ...wrong }]] }),
              ),
              /openItemAdopt\.paperChanged/u,
              `another figure was agreed to: ${JSON.stringify(wrong)}`,
            );
          assert.match(
            await saidBy(w.agree(at, [[good]], { listed: [[read!], [read!]] })),
            /openItemAdopt\.paperTwice/u,
          );
          assert.equal(await w.entriesOf(at), 0);
          await w.bring(at, [good]);
          await w.stands(at, 1000, 'the good one');
          assert.match(
            await saidBy(w.agree(at, [[good]])),
            /openItemAdopt\.alreadyIn/u,
            'a paper that is in was agreed to again',
          );
        },
      );

      await t.test(
        'tax that shows up behind the yes keeps the group out',
        async () => {
          const at = await w.company('TAXLATER');
          const invoice = [
            INVOICE,
            await w.paper(at, INVOICE, party, '10'),
          ] as const;
          await w.begin(at);
          const yes = await w.agree(at, [[invoice]]);
          await w.pool.query(
            `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,invocation_id,
               direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,gen_random_uuid(),'output','charge','CAD',$6,'documentDate',2,9.50,0.50,10)`,
            [
              w.tenantId,
              w.environmentId,
              at,
              `${NS}:entity.${INVOICE}`,
              invoice[1],
              EVE,
            ],
          );
          assert.match(
            await saidBy(w.enter(at, yes)),
            /openItemAdopt\.taxInside/u,
          );
          assert.equal(await w.entriesOf(at), 0);
        },
      );

      await t.test(
        'another currency: whole at the rate of that day, and never with an older use on it',
        async () => {
          const at = await w.company('MONEY2');
          const usd = { currency: 'USD' };
          const invoice = [
            INVOICE,
            await w.paper(at, INVOICE, party, '333.33', usd),
          ] as const;
          const payment = [
            PAYMENT,
            await w.paper(at, PAYMENT, party, '150', usd),
          ] as const;
          const off = await w.use(payment, [invoice[1], '111.11']);
          await w.begin(at);
          await useOtherCurrencies(w.pool, at, {
            USD: [
              [EVE, '1.3527'],
              [w.today(), '1.40'],
            ],
          });
          const both = [[invoice, payment]] as const;
          assert.match(
            await saidBy(w.agree(at, both, usd)),
            /openItemAdopt\.useInOtherCurrency/u,
            'an older use without a worth at home entered',
          );
          await off();
          await w.enter(at, await w.agree(at, both, usd));
          assert.deepEqual(await w.tie(at, '1100', 'USD'), {
            papers: 18333,
            account: 18333,
          });
          await w.use(payment, [invoice[1], '111.11']);
          assert.deepEqual(await w.tie(at, '1100', 'USD'), {
            papers: 18333,
            account: 18333,
          });
        },
      );

      await t.test(
        'nothing enters a closed month, before the eve is over, or with nothing on it',
        async () => {
          const at = await w.company('SHUT');
          const one = [
            INVOICE,
            await w.paper(at, INVOICE, party, '10'),
          ] as const;
          const none = [
            INVOICE,
            await w.paper(at, INVOICE, party, '0'),
          ] as const;
          await w.begin(at);
          assert.match(
            await saidBy(w.agree(at, [[one], [none]])),
            new RegExp(`openItemAdopt\\.nothingOnIt: ${none[1]}`, 'u'),
          );
          const yes = await w.agree(at, [[one]]);
          await w.closeThrough(EVE, at);
          assert.match(
            await saidBy(w.enter(at, yes)),
            /ledger\.closedBooks/u,
            'a paper entered a closed month',
          );
          await w.closeThrough(null, at);
          assert.equal(await w.entriesOf(at), 0);
          const ahead = await w.company('AHEAD');
          const early = [
            INVOICE,
            await w.paper(ahead, INVOICE, party, '10'),
          ] as const;
          const later = firstOf(2);
          await w.begin(ahead, later);
          assert.match(
            await saidBy(
              w.agree(ahead, [[early]], { said: { booksStart: later } }),
            ),
            /openItemCarryIn\.cutoverNotReached/u,
            'a paper entered on a day still to come',
          );
        },
      );

      await t.test('the old way in with what is left is gone', async () => {
        const { rows } = await w.pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM platform.open_item_carry_ins WHERE mode='adopt' AND outstanding <= 0`,
        );
        assert.equal(rows[0]!.n, 0);
        assert.equal(START > EVE, true);
        assert.doesNotMatch(
          (
            await w.one<{ said: string }>(
              `SELECT pg_get_functiondef('platform.open_item_carry_in(uuid,uuid,text,uuid)'::regprocedure) AS said`,
            )
          ).said,
          /adopt/u,
        );
      });
    });
  },
);
