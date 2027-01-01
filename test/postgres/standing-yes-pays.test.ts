// postgres-suite: postgres-895 (estimate 150 s)
/**
 * STANDING-YES-1, slice 4, on PostgreSQL: one supplier's bill is booked as paid, whole,
 * by a company's own program under a standing yes; and by a person at the same button.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { workflowEngines } from '../../packages/postgres-provider/src/workflow-acts.js';
import { COMPANY } from '../agent/agent-world.js';
import { PARTY_ACCOUNT } from '../helpers/bank-file-designs.js';
import { openedRecordKey } from '../../packages/runtime/src/opened-record-run.js';
import {
  BILL_TYPE,
  booksAuthored,
  NS,
  PAYMENT_TYPE,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';
import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { changed } from '../helpers/part-for-record-designs.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import { changedAccount, partyAccount } from '../helpers/pay-file-designs.js';
import { standingOver, type YesTerms } from '../helpers/standing-yes-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import { J, NUDGE, nudgesFor } from '../helpers/workflow-prepared-world.js';

const PAY = 'northstar.steps:act.pay_whole';
const BILL_ISSUE = `${NS}:operation.custom_office_bill_action_issue`;
/** “Up to 100.00 each, and 150.00 and 5 a day.” */
const TERMS: YesTerms = {
  most_count: 5,
  measure: 'total',
  currency: 'CAD',
  most_one: 10_000,
  most_day: 15_000,
};

test(
  'a supplier’s bill is booked as paid by itself, whole and once, up to what was signed',
  { timeout: 900_000 },
  async () => {
    const authored = booksAuthored([
      supplierTypes(),
      NUDGE,
      partyAccount(),
      changedAccount(),
    ]);
    await withMonthlyBooks(
      'standing-pays',
      [],
      async (w) => {
        const url = new URL(w.databaseUrl);
        const connection = {
          user: url.username,
          host: url.hostname,
          port: Number(url.port),
          database: url.pathname.slice(1),
        };
        const desk = await deskOver(
          w.app.runtime,
          { ...w.connection, compiledApplication: w.compiledApplication },
          connection,
          w.pool,
          ['nudge'],
          (before) => ({ authored: before.reduce<Json>(changed, authored) }),
        );
        const [day] = (
          await w.pool.query<{ day: string; account: string }>(
            'SELECT current_date::text AS day',
          )
        ).rows;
        const cash = w.accounts.get(`${COMPANY} 1010`)!;
        const dollars = randomUUID();
        const made = nudgesFor({
          pay: {
            act: PAY,
            of: BILL_TYPE,
            answers: { day: day!.day, account: cash },
          },
          which: { act: PAY, of: BILL_TYPE, answers: { day: day!.day } },
          abroad: {
            act: PAY,
            of: BILL_TYPE,
            answers: { day: day!.day, account: dollars },
          },
          issue: { act: BILL_ISSUE },
        });
        await desk.automate(made);
        const y = await standingOver(desk, connection, w.pool, {
          asker: `workflow:${made.workflowId}`,
          rights: 'manager',
        });
        const done = async (what: string, bill: string, faults = 0) => {
          const at = await y.nudge(what, bill);
          await y.pass();
          const met = y.faults.splice(0);
          assert.equal(met.length, faults, met.map(String).join('\n'));
          return { at, seen: await y.ask(at) };
        };
        const bills = async () =>
          Object.fromEntries(
            (await w.documents(BILL_TYPE)).map((one) => [
              one.name,
              one.balance,
            ]),
          );
        try {
          // The keys of its parts are the same in the database as in the program.
          const some = randomUUID();
          const { rows } = await w.pool.query<{ key: string }>(
            "SELECT north_star_internal.opened_key($1,'settled record')::text AS key",
            [some],
          );
          assert.equal(rows[0]!.key, openedRecordKey(some, 'settled record'));

          const supplier = await w.supplier('Marsh Lane');
          // Who makes a bill and pays it: said on the page of either yes, from the moment
          // that the other one is written down.
          const signedText = async (id: string) =>
            (
              await w.pool.query<{
                said: Readonly<Record<string, string>>;
              }>(
                "SELECT north_star_internal.standing_yes_terms_of($1,$2,$3,$4,'standingYes','grant',$5) AS said",
                [
                  y.scopeOf.tenantId,
                  y.scopeOf.environmentId,
                  y.owner.principalId,
                  COMPANY,
                  id,
                ],
              )
            ).rows[0]!.said;
          const BOTH =
            /The same program may also make or issue the bills that it pays\. Nobody reads any of them first\./u;
          const paying = await y.prepare(PAY, TERMS);
          const alone = await signedText(paying);
          assert.doesNotMatch(alone.goodToKnow!, BOTH);
          assert.match(alone.goodToKnow!, /No bank is told, and the payment/u);
          const issuing = await y.prepare(BILL_ISSUE, TERMS);
          assert.match((await signedText(paying)).goodToKnow!, BOTH);
          assert.match((await signedText(issuing)).goodToKnow!, BOTH);
          await y.sign(paying);
          // And what else stands says whose it is and which act.
          assert.match(
            (await signedText(issuing)).allYesesTogether!,
            /^1 others stand in this company: “.+”, Book its payment: /u,
          );
          const rent = await w.bill(supplier, 'Rent', '80');
          const before = await w.books();
          const one = await done('pay', rent);
          assert.equal(one.seen?.state, 'done', J(one.seen));
          assert.deepEqual([one.seen.figure, one.seen.sum], ['8000', '8000']);
          assert.equal((await bills()).Rent, '0');
          const after = await w.books();
          assert.equal(
            Number(after['1010'] ?? 0) - Number(before['1010'] ?? 0),
            -8000,
          );
          assert.equal(Number(after['2000']) - Number(before['2000']), 8000);
          const payments = async () => (await w.documents(PAYMENT_TYPE)).length;
          assert.equal(await payments(), 1);
          // Every part of it says who did it, who answers, and under which use.
          const grants = async () =>
            (
              await w.pool.query<{ n: number; robot: boolean; one: boolean }>(
                `SELECT count(*)::int AS n, bool_and(g.principal_id=a.robot_principal_id AND g.human_id=a.holder_principal_id) AS robot, count(DISTINCT q.proposal_id)=1 AS one
                   FROM platform.open_item_approval_grants g JOIN platform.standing_yes_asks q ON q.used_lease=g.standing_ask JOIN platform.standing_authorities a USING (authority_id) WHERE g.invocation_id IS NOT NULL`,
              )
            ).rows[0];
          assert.deepEqual(await grants(), { n: 2, robot: true, one: true });

          // The history of the payment names the program at each of its three parts.
          const { rows: parts } = await w.pool.query<{ id: string }>(
            `SELECT c.change_document_id::text AS id FROM platform.trust_business_change_documents c
               JOIN platform.workflow_proposals p ON p.made_id::text=c.record_id WHERE p.proposal_id=$1`,
            [one.at],
          );
          assert.equal(parts.length, 3);
          const told = await y.asOwner<{ document_id: string }>(
            'SELECT document_id FROM platform.standing_yes_told($1)',
            [parts.map(({ id }) => id)],
          );
          assert.equal(new Set(told.map((row) => row.document_id)).size, 3);

          // What was paid is read at the named document, whole, in this company,
          // on a signed day. Each condition alone stops it. Nothing of this stays.
          const figure = async (moved: string, values: readonly unknown[]) => {
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query('SET LOCAL session_replication_role=replica');
              const { rowCount } = await client.query(moved, [...values]);
              assert.ok(rowCount, moved);
              return (
                await client.query<{ n: string }>(
                  `SELECT north_star_internal.standing_yes_figure(p,y)::text AS n FROM platform.workflow_proposals p
                     JOIN platform.standing_yes_asks q USING (proposal_id) JOIN platform.standing_yes_terms y ON y.authority_id=q.authority_id WHERE p.proposal_id=$1`,
                  [one.at],
                )
              ).rows[0]!.n;
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          const use = w.table(`${NS}:entity.custom_office_allocation`);
          const link = use.column(
            `${NS}:relation.custom_office_allocation_bill`,
          );
          const source = use.column(
            `${NS}:relation.custom_office_allocation_payment`,
          );
          const same = await w.bill(supplier, 'Same', '80');
          const onto = `UPDATE ${use.name} SET ${link}=$1 WHERE ${link}=$2`;
          assert.equal(await figure(onto, [rent, rent]), '8000');
          await assert.rejects(
            figure(onto, [same, rent]),
            /standing\.otherRecord/u,
          );
          await assert.rejects(
            figure(
              `UPDATE ${use.name} SET ${source}=gen_random_uuid() WHERE ${link}=$1`,
              [rent],
            ),
            /standing\.otherRecord/u,
            'the application used another payment',
          );
          // The same 80.00, all used on the right bill and below the limit,
          // cannot stand for payment in full of 120.00.
          const bill = w.table(BILL_TYPE);
          const total = bill.column(`${NS}:field.custom_office_bill_total`);
          const balance = bill.column(`${NS}:field.custom_office_bill_balance`);
          await assert.rejects(
            figure(
              `UPDATE ${bill.name} SET ${total}=120, ${balance}=40 WHERE record_id=$1`,
              [rent],
            ),
            /standingYes\.otherFigure/u,
            'the payment left a balance',
          );
          // A matching record ID alone does not identify a company's row.
          for (const [part, table, key, id] of [
            ['application', use.name, link, rent],
            [
              'payment',
              w.table(PAYMENT_TYPE).name,
              'record_id',
              openedRecordKey(one.at, 'settled record'),
            ],
            ['bill', bill.name, 'record_id', rent],
          ] as const)
            await assert.rejects(
              figure(
                `UPDATE ${table} SET legal_entity_id=gen_random_uuid() WHERE ${key}=$1`,
                [id],
              ),
              /standingYes\.otherCompany/u,
              `the ${part} belonged to another company`,
            );
          // Another company's open bill may have this ID. Only our paid bill counts.
          const {
            rows: [copy],
          } = await w.pool.query<{ names: string; values: string }>(
            `SELECT string_agg(quote_ident(attname),', ' ORDER BY attnum) AS names,
                string_agg(CASE WHEN attname='legal_entity_id' THEN 'gen_random_uuid()'
                  WHEN attname=$2 THEN '40' WHEN attname=$3 THEN '120'
                  ELSE quote_ident(attname) END,', ' ORDER BY attnum) AS values
              FROM pg_catalog.pg_attribute WHERE attrelid=$1::regclass AND attnum>0
                AND NOT attisdropped AND attgenerated='' AND attidentity=''`,
            [bill.name, balance.slice(1, -1), total.slice(1, -1)],
          );
          assert.equal(
            await figure(
              `INSERT INTO ${bill.name} (${copy!.names})
                SELECT ${copy!.values} FROM ${bill.name} WHERE record_id=$1 AND legal_entity_id=$2`,
              [rent, COMPANY],
            ),
            '8000',
          );
          assert.equal((await bills()).Rent, '0');
          const entry = (set: string) =>
            `UPDATE platform.ledger_entries SET written_xact=pg_current_xact_id(),${set} WHERE record_id::text IN (SELECT made_id::text FROM platform.workflow_proposals WHERE proposal_id=$1)`;
          await assert.rejects(
            figure(entry('company_id=gen_random_uuid()'), [one.at]),
            /standingYes\.otherCompany/u,
          );
          await assert.rejects(
            figure(entry('accounting_date=accounting_date-9'), [one.at]),
            /standingYes\.otherDay/u,
          );

          // It is paid once: asked again, nothing is left to pay.
          const twice = await done('pay', rent);
          assert.match(String(twice.seen?.why), /^The act itself refused/u);
          assert.equal(await payments(), 1);

          // Above the limit, and above the day, nothing of it stays.
          const phone = await w.bill(supplier, 'Phone', '120');
          const above = await done('pay', phone);
          assert.equal(
            above.seen?.why,
            'CAD 120.00 is above 100.00, the most for one.',
          );
          const water = await w.bill(supplier, 'Water', '71');
          const more = await done('pay', water);
          assert.match(
            String(more.seen?.why),
            /^CAD 151\.00 that day would be above 150\.00/u,
          );
          assert.deepEqual(
            [(await bills()).Phone, (await bills()).Water, await payments()],
            ['120', '71', 1],
          );
          // Which of two accounts it leaves only who knows says.
          await y.signed(PAY, { ...TERMS, most_day: 90_000 });
          const power = await w.bill(supplier, 'Power', '10');
          const open = await done('which', power, 1);
          assert.equal(open.seen?.state, 'waits', J(open.seen));
          assert.equal(await payments(), 1);

          // Two wishes for one bill, answered at the same moment: it is paid once.
          const twin = await w.bill(supplier, 'Twin', '10');
          const both = [await y.nudge('pay', twin), await y.nudge('pay', twin)];
          await Promise.all([y.pass(), y.pass()]);
          y.faults.splice(0);
          await y.pass();
          const ends = await Promise.all(both.map((at) => y.ask(at)));
          assert.equal(
            ends.filter((one) => one?.state === 'done').length,
            1,
            J(ends),
          );
          assert.equal((await bills()).Twin, '0');
          assert.equal(await payments(), 2);

          // Who took over the pages pays another bill under this yes: the day sees
          // which one the payment was used on.
          const { prepared } = y.host;
          Object.assign(y.host, {
            prepared: {
              read: (
                view: never,
                act: string,
                thing: object,
                ...rest: [never, never, never]
              ) =>
                prepared.read(
                  view,
                  act,
                  { ...thing, recordId: water } as never,
                  ...rest,
                ),
            },
          });
          y.faults.splice(0);
          const other = await done('pay', power);
          Object.assign(y.host, { prepared });
          assert.equal(other.seen?.why, 'It would also change another record.');
          assert.deepEqual(
            [(await bills()).Power, (await bills()).Water, await payments()],
            ['10', '71', 2],
          );

          // A person at the same button: read, booked, and gone the second time.
          const look = (view: never, recordId: string) =>
            prepared.read(
              view,
              PAY,
              { entityId: BILL_TYPE, recordId, company: COMPANY, rowId: null },
              { day: day!.day, account: cash },
              {},
              { filled: true, search: {} },
            );
          const press = () =>
            y.as('manager', async (_, view) => {
              const seen = await look(view as never, phone);
              if (seen.kind !== 'review') return seen;
              assert.match(J(seen.parts), /1010 Bank/u);
              assert.match(J(seen.parts), /120\.00/u);
              assert.equal((await bills()).Phone, '120', 'a look is no act');
              return seen.run({
                requestKey: randomUUID(),
                proof: null,
                carry: null,
                stillAgreed: () => true,
              });
            });
          assert.equal((await press()).kind, 'done');
          assert.equal((await bills()).Phone, '0');
          assert.equal((await press()).kind, 'refused');
          assert.equal(await payments(), 3);
          assert.equal((await grants())?.n, 4);

          // What the company warns of before a payment stops the program, and the
          // person who is asked instead reads it: at the wish, and at the button.
          const moved = await w.supplier('Moved Lane');
          const party = await w.world.invoke('party_update', {
            recordId: moved,
            expectedRevision: 1,
            patch: { [PARTY_ACCOUNT]: '00002 543' },
          } as never);
          assert.equal(party.outcome, 'succeeded', J(party));
          const lamp = await w.bill(moved, 'Lamp', '12');
          const held = await done('pay', lamp);
          assert.match(String(held.seen?.why), /a warning/u);
          const WARNING =
            /^“Bank account” of .* was changed on .* You can still confirm\.$/u;
          const first = (parts: readonly { readonly kind: string }[]) =>
            (
              parts.findLast(({ kind }) => kind === 'follows') as unknown as {
                readonly sentences: readonly string[];
              }
            ).sentences[0]!;
          await y.as('manager', async (answers, view) => {
            const seen = await look(view as never, lamp);
            assert.ok(seen.kind === 'review', J(seen));
            assert.match(first(seen.parts), WARNING);
            const wish = await workflowEngines(answers, prepared as never)
              .find(({ kind }) => kind === 'sayYes')!
              .read(
                view,
                {
                  entityId: BILL_TYPE,
                  recordId: lamp,
                  company: COMPANY,
                  rowId: held.at,
                },
                {},
                { filled: true, search: {} },
              );
            assert.ok(wish.kind === 'review', J(wish));
            assert.match(first(wish.parts), WARNING);
          });
          assert.equal((await bills()).Lamp, '12');

          // Of a bill that is paid in part only what is left is paid and counted.
          const hall = await w.bill(supplier, 'Hall', '120');
          const part = randomUUID();
          const own = (local: string) =>
            `${NS}:field.custom_office_payment_${local}`;
          const ok = (said: { readonly outcome: string }) =>
            assert.equal(said.outcome, 'succeeded', J(said));
          ok(
            await w.world.invoke('custom_office_payment_create', {
              recordId: part,
              legalEntityId: COMPANY,
              values: {
                [own('name')]: 'By hand',
                [own('currency')]: 'CAD',
                [own('document_date')]: day!.day,
                [own('amount')]: '50',
              },
              relations: {
                [`${NS}:relation.custom_office_payment_supplier`]: supplier,
              },
            } as never),
          );
          await w.issue('custom_office_payment', part, cash);
          ok(
            await w.world.invoke('custom_office_allocation_create', {
              recordId: part,
              expectedRevision: 2,
              arguments: {
                lines: [
                  { applicationId: randomUUID(), target: hall, amount: '50' },
                ],
              },
            } as never),
          );
          const rest = await done('pay', hall);
          assert.equal(rest.seen?.state, 'done', J(rest.seen));
          assert.equal(rest.seen.figure, '7000');
          assert.equal((await bills()).Hall, '0');

          // Taken is what is done: another version of the document is read by a person.
          Object.assign(y.host, {
            prepared: {
              read: async (...of: Parameters<typeof prepared.read>) => {
                const seen = await prepared.read(...of);
                return 'revision' in seen
                  ? { ...seen, revision: Number(seen.revision) + 1 }
                  : seen;
              },
            },
          });
          const moment = await done('pay', power);
          Object.assign(y.host, { prepared });
          assert.equal(
            moment.seen?.why,
            'Somebody changed its record at the moment the program did it.',
          );

          // Where the books are closed for that day a program is refused as a person is.
          const stays = await payments();
          await w.closeThrough(day!.day);
          const shut = await y.nudge('pay', power);
          await y.pass();
          y.faults.splice(0);
          assert.equal((await y.ask(shut))?.state, 'waits');
          await w.closeThrough(null);
          assert.deepEqual(
            [(await bills()).Power, await payments()],
            ['10', stays],
          );

          // In a second currency the yes names that one; what the rate makes of it in the
          // books stands beside it and is not counted.
          const earlier = new Date(Date.parse(day!.day) - 5 * 86_400_000)
            .toISOString()
            .slice(0, 10);
          await useOtherCurrencies(
            w.pool,
            COMPANY,
            {
              USD: [
                [earlier, '1.35'],
                [day!.day, '1.4'],
              ],
            },
            { accounts: { '1020': [dollars, 'USD'] } },
          );
          const rope = await w.bill(
            supplier,
            'Rope',
            '30',
            earlier,
            COMPANY,
            undefined,
            undefined,
            'USD',
          );
          const foreign = await done('abroad', rope);
          assert.equal(foreign.seen?.why, 'Its amount is in another currency.');
          assert.equal((await bills()).Rope, '30');
          await y.signed(PAY, { ...TERMS, currency: 'USD' });
          const paid = await done('abroad', rope);
          assert.equal(paid.seen?.state, 'done', J(paid.seen));
          assert.equal(paid.seen.figure, '3000');
          assert.equal((await bills()).Rope, '0');

          // An approval that the company asks for from now on: the yes ends with it, and a
          // person is told in words where to ask for it.
          await desk.publish({
            kind: 'requireApproval',
            entity: PAYMENT_TYPE,
            action: 'Issue',
          });
          const asked = await done('pay', power);
          assert.match(
            String(asked.seen?.why),
            /^The act changed since the standing yes was signed: it needs an approval/u,
          );
          await y.as('manager', async (_, view) => {
            const seen = await look(view as never, power);
            assert.ok(seen.kind === 'refused', J(seen));
            assert.match(seen.sentence!, /^Your company asks for an approval/u);
          });
          await desk.publish({
            kind: 'requireApproval',
            entity: PAYMENT_TYPE,
            action: 'Issue',
            required: false,
          });

          // It opens by a word of its own, the last of all: with the books open and this
          // one shut nothing is paid, and nobody signs for it.
          const { text } = (
            await w.pool.query<{ text: string }>(
              "SELECT pg_get_functiondef('north_star_internal.code_open(text)'::regprocedure) AS text",
            )
          ).rows[0]!;
          await w.pool.query(
            text.replace(
              /WHEN 'alonePays' THEN .*$/mu,
              "WHEN 'alonePays' THEN false",
            ),
          );
          const none = await done('pay', power);
          assert.notEqual(none.seen?.state, 'done');
          assert.equal((await bills()).Power, '10');
          await assert.rejects(y.prepare(PAY, TERMS), /standingYes\.closed/u);
          await y.prepare(BILL_ISSUE, TERMS);
        } finally {
          await y.close();
        }
      },
      { authored },
    );
  },
);
