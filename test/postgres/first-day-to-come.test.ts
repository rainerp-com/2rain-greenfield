// postgres-suite: postgres-979 (estimate 60 s)
/**
 * ADOPT-4 on PostgreSQL: a company set the first day of its books, and that day
 * is still to come. Until then it issues, is paid, credits and voids as a company
 * without books. When the day comes, each such paper is an older one and enters
 * by its own yes; from then on nothing is issued into last year. The day comes by
 * the clock of the company, not by a change of the day.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { oldBills, TAKES_OLD_BILLS } from '../helpers/old-bills.js';
import {
  BOOKS_RIGHT,
  CREDIT,
  EVE,
  firstOf,
  INVOICE,
  issueRight,
  NS,
  PAYMENT,
  saidBy,
  START,
  withOlderPapers,
  type Paper,
} from '../helpers/older-papers-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

const DAY = 86_400_000;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
/** A first day and two places: in the one it is still the day before, in the
 * other that day has come. It holds whatever the hour of the run is. */
const now = Date.now();
const early = new Date(now).getUTCHours() < 11;
const FIRST = early ? dayOf(now) : dayOf(now + DAY);
const DAY_BEFORE = dayOf(Date.parse(FIRST) - DAY);
const BEFORE = early ? 'Etc/GMT+12' : 'UTC';
const COME = early ? 'UTC' : 'Etc/GMT-14';

test(
  'a first day that is still to come stops nobody, and what was issued before it enters when it comes',
  { timeout: 900_000 },
  async (t) => {
    await withOlderPapers(
      'first-day-to-come',
      async (w) => {
        const { bringOld, notes, asPerson, firstDay, taxInside } = oldBills(w);
        const party = await w.supplier('Party A');
        const clock = (timeZone: string) =>
          seedBusinessCalendar(w.pool, {
            tenantId: w.tenantId,
            timeZone,
            boundary: '00:00',
          });
        const told = async (at: string, by?: string) =>
          (
            await asPerson<{
              begun: boolean;
              sets_up: boolean;
              day_set: boolean;
            }>(
              'SELECT begun, sets_up, day_set FROM platform.books_first_day($1)',
              [at],
              by,
            )
          )[0];

        for (const turned of [false, true])
          await t.test(
            `papers of a company whose first day is months away${turned ? ', in the other order' : ''}`,
            async () => {
              const at = await w.company(turned ? 'AWAYB' : 'AWAYA');
              await w.begin(at, firstOf(2));
              const paper = async (
                type: string,
                amount: string,
              ): Promise<Paper> => [
                type,
                await w.paper(at, type, party, amount),
              ];
              const invoice = await paper(INVOICE, '100');
              const second = await paper(INVOICE, '50');
              const payment = await paper(PAYMENT, '60');
              const credit = await paper(CREDIT, '30');
              const wrong = await paper(INVOICE, '10');
              const off = await w.use(payment, [invoice[1], '40']);
              await w.use(credit, [second[1], '20']);
              const old = await bringOld(at, INVOICE, party, 'T-1', '15');
              // Without books a tax is in the way of no void, as ever.
              await taxInside(at, wrong);
              await w.voidIt(wrong);
              for (const one of [invoice, second, payment, credit, old])
                assert.deepEqual(await notes(one), [
                  'openItem.issue booksNotStarted',
                ]);
              assert.equal(await w.entriesOf(at), 0, 'booked before its day');
              const clerk = await w.person(at, [issueRight(INVOICE)]);
              const keeper = await w.person(at, [BOOKS_RIGHT]);
              assert.deepEqual(await told(at, clerk), {
                begun: false,
                sets_up: false,
                day_set: false,
              });
              assert.deepEqual(await told(at, keeper), {
                begun: false,
                sets_up: true,
                day_set: true,
              });

              await firstDay(at, START);
              assert.deepEqual(await told(at, keeper), {
                begun: true,
                sets_up: true,
                day_set: true,
              });
              // Nothing is issued any more into the time before the books.
              assert.match(
                await saidBy(w.paper(at, INVOICE, party, '5')),
                /ledger\.beforeBooksStart/u,
                'a paper was issued into last year',
              );
              const groups = [[invoice, payment], [credit, second], [old]];
              const yes = await w.agree(at, groups);
              for (const one of turned ? [3, 2, 1] : [1, 2, 3]) {
                await w.enter(at, yes, one);
                const { papers, account } = await w.tie(at);
                assert.equal(papers, account, `after group ${String(one)}`);
              }
              await w.stands(at, 7500, 'all of them entered');
              const fresh: Paper = [
                PAYMENT,
                await w.paper(at, PAYMENT, party, '15', { day: w.today() }),
              ];
              assert.deepEqual(await notes(fresh), ['openItem.issue entry']);
              const acts = [
                () => w.use(fresh, [old[1], '15']),
                off,
                () => w.voidIt(invoice),
              ];
              for (const act of turned
                ? [acts[1]!, acts[2]!, acts[0]!]
                : acts) {
                await act();
                const { papers, account } = await w.tie(at);
                assert.equal(papers, account, 'after a later act');
              }
              await w.stands(at, -4000, 'after every later act');
            },
          );

        await t.test(
          'another currency before the first day asks for no rate, and enters at the rate of the last day before',
          async () => {
            const at = await w.company('ABROAD');
            await w.begin(at, firstOf(2));
            await useOtherCurrencies(w.pool, at, {
              USD: [[EVE, '1.3527']],
            });
            const usd = { currency: 'USD' };
            const invoice: Paper = [
              INVOICE,
              await w.paper(at, INVOICE, party, '100', usd),
            ];
            const payment: Paper = [
              PAYMENT,
              await w.paper(at, PAYMENT, party, '40', usd),
            ];
            const off = await w.use(payment, [invoice[1], '40']);
            await off();
            assert.equal(await w.entriesOf(at), 0, 'booked before its day');
            await firstDay(at, START);
            await w.enter(at, await w.agree(at, [[payment], [invoice]], usd));
            assert.deepEqual(await w.tie(at, '1100', 'USD'), {
              papers: -4000,
              account: -4000,
            });
          },
        );

        await t.test(
          'the day comes at midnight: before it a note, from it on an entry',
          async () => {
            await clock(BEFORE);
            const at = await w.company('MIDNIGHT');
            await w.begin(at, FIRST);
            const day = { day: DAY_BEFORE };
            const invoice: Paper = [
              INVOICE,
              await w.paper(at, INVOICE, party, '100', day),
            ];
            const payment: Paper = [
              PAYMENT,
              await w.paper(at, PAYMENT, party, '40', day),
            ];
            await w.use(payment, [invoice[1], '40']);
            const gone: Paper = [
              INVOICE,
              await w.paper(at, INVOICE, party, '9', day),
            ];
            await w.voidIt(gone);
            assert.equal(await w.entriesOf(at), 0, 'booked before midnight');
            assert.match(
              await saidBy(w.paper(at, INVOICE, party, '5', { day: FIRST })),
              /openItemPost\.forwardDate/u,
            );

            // Read before midnight, pressed after it.
            const draft = randomUUID();
            const field = (local: string) => `${NS}:field.${PAYMENT}_${local}`;
            await w.world.invoke(`${PAYMENT}_create`, {
              recordId: draft,
              legalEntityId: at,
              values: {
                [field('name')]: 'At midnight',
                [field('currency')]: 'CAD',
                [field('document_date')]: DAY_BEFORE,
                [field('amount')]: '3',
              },
              relations: { [`${NS}:relation.${PAYMENT}_customer`]: party },
            } as never);
            const operationId = `${NS}:operation.${PAYMENT}_action_issue`;
            const pressed = await saidBy(
              w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) => {
                  const { operationGateway, operationMediation } =
                    w.app.runtime;
                  const { review, grant } =
                    await operationGateway.prepareIssueConfirmation(
                      view,
                      operationId,
                      draft,
                      at,
                      undefined,
                      w.accounts.get(`${at} 1010`),
                      true,
                    );
                  await clock(COME);
                  const done = await operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId,
                      input: review.input,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: grant,
                    },
                    operationMediation.issueInvocation(view, 'UI'),
                  );
                  throw new Error(JSON.stringify(done));
                },
              ),
            );
            assert.match(
              pressed,
              /beforeBooksStart|previewChanged/u,
              'what was read before midnight was pressed after it',
            );
            assert.deepEqual(await notes([PAYMENT, draft]), []);

            const first = await w.paper(at, INVOICE, party, '7', {
              day: FIRST,
            });
            assert.deepEqual(await notes([INVOICE, first]), [
              'openItem.issue entry',
            ]);
            const said = { said: { booksStart: FIRST } };
            await w.enter(at, await w.agree(at, [[invoice, payment]], said));
            await w.stands(at, 6700, 'all that was issued before midnight');

            // The clock put back: what is in the books goes back by its opposite.
            const late: Paper = [
              INVOICE,
              await w.paper(at, INVOICE, party, '8', { day: FIRST }),
            ];
            await clock(BEFORE);
            const extra: Paper = [
              INVOICE,
              await w.paper(at, INVOICE, party, '11', day),
            ];
            await clock(COME);
            await w.enter(at, await w.agree(at, [[extra]], said));
            await w.stands(at, 8600, 'entered');
            await clock(BEFORE);
            await w.voidIt(extra);
            await w.stands(
              at,
              7500,
              'a paper that is in the books was made void without its opposite',
            );
            await clock(COME);
            await w.voidIt(late);
            await w.stands(at, 6700, 'void on the first day');
          },
        );

        await t.test(
          'the last day before: an old bill is booked on it, as ever',
          async () => {
            await clock(BEFORE);
            const at = await w.company('EVE');
            await w.begin(at, FIRST);
            const old = await bringOld(at, INVOICE, party, 'E-1', '15');
            assert.deepEqual(await notes(old), ['openItem.carryIn entry']);
            await w.stands(at, 1500, 'booked on the last day');
            await w.voidIt(old);
            await w.stands(at, 0, 'void on the last day');
            await clock('UTC');
          },
        );
      },
      TAKES_OLD_BILLS,
    );
  },
);
