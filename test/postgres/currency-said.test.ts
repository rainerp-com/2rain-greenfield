// postgres-suite: postgres-574 (estimate 173 s)
/**
 * CURRENCY-1 on PostgreSQL: what is booked in another currency is said at home
 * before the yes, whichever way it is booked, and the report of money in and
 * out knows what a payment was for. Books in CAD, USD at 1.35; by hand:
 *
 *   a journal of USD 10,000.00           CAD 13,500.00, or refused at 1.36
 *   USD 100.00 between two own accounts  CAD    135.00
 *   a posting rule, USD 40.00            CAD     54.00
 *   a bill of USD 1,000.00, paid from the CAD bank, which shows 1,392.40
 *   a customer's USD 500.00, which arrives there as 670.10
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { dayInWords } from '../../packages/canonical-model/src/currency-words.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  boardTargets,
  defaultBoardChoices,
  draftBoardRevision,
} from '../../packages/customization/src/board-revision.js';
import { draftSettlement } from '../../packages/customization/src/linked-document-draft.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/session.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  cellsOf,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
  type Page,
} from '../helpers/monthly-books-world.js';
import {
  correctRate,
  runAfter,
  useOtherCurrencies,
} from '../helpers/other-currency.js';
import {
  basePatches,
  CUSTOMER,
  DEPOSIT,
  deposit,
  DEPOSIT_CLIENT,
  forfeitMember,
} from '../helpers/posting-rule-fixture.js';
import {
  booksReportUrl,
  cashFlowReport,
} from '../helpers/source-report-designs.js';
import { tickedButton } from '../helpers/ticked-buttons.js';
import { tickPresses } from '../helpers/tick-pages.js';
import { pageText } from '../helpers/visible-text.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
  PAID,
} from '../helpers/write-off-designs.js';

const REPORT = cashFlowReport();

/** Keeping one stops at what its customer may owe; another action may let it
 * through, with a reason. */
const limited = (type: string, letThrough?: Json): Json[] =>
  [
    {
      kind: 'addLink',
      entity: `${NS}:entity.${type}`,
      label: 'Customer',
      target: `${NS}:entity.party`,
      required: true,
    },
    {
      kind: 'guardMove',
      entity: `${NS}:entity.${type}`,
      action: 'Keep',
      requires: {
        kind: 'creditLimit',
        customer: `${NS}:relation.${type}_customer`,
        limit: `${NS}:field.party_credit_limit`,
        amount: { field: `${NS}:field.${type}_kept` },
        agreed: ['Taken'],
        ...(letThrough && { letThrough }),
      },
    },
  ] as unknown as Json[];

/** A made-up type that a rule posts when it is kept: hours times a price. What its step asks
 * for stands in the record only once it is taken. */
const hold = (label: string, asks: readonly string[], more: Json[] = []) => {
  const own = label.toLowerCase().replaceAll(' ', '_');
  const id = (kind: string, name: string) =>
    `${NS}:${kind}.custom_${own}${name}`;
  const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
  };
  const leg = (legId: string, side: string, kind: string) => ({
    legId,
    side,
    roleId: `northstar.ledger:role.${kind}`,
    scope: 'header',
    amount: { kind: 'field', fieldId: id('field', '_kept') },
  });
  const number = { type: 'decimal', scale: 2 };
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Kept on', type: 'date', required: true },
        { label: 'Hours', ...number, required: true },
        { label: 'Price', ...money, required: true },
        { label: 'Kept', ...money },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: id('entity', ''),
      initial: 'Held',
      states: [{ label: 'Held' }, { label: 'Taken' }, { label: 'Let go' }],
      transitions: [{ label: 'Let go', from: 'Held', to: 'Let go' }],
    },
    {
      kind: 'extendLifecycle',
      entity: id('entity', ''),
      states: [],
      transitions: [
        {
          label: 'Keep',
          from: 'Held',
          to: 'Taken',
          ...(asks.length && {
            asks: asks.map((one) => id('field', `_${one}`)),
          }),
        },
        { label: 'Give back', from: 'Taken', to: 'Held' },
      ],
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: id('entity', ''),
      value: {
        kind: 'derived',
        fieldId: id('field', '_kept'),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: id('field', '_hours') },
          right: { kind: 'field', fieldId: id('field', '_price') },
        },
      },
    },
    ...more,
    {
      kind: 'addPostingRule',
      switchedOn: true,
      schemaVersion: 'v6',
      entity: id('entity', ''),
      postStep: id('transition', '_keep'),
      reverseStep: id('transition', '_give_back'),
      dateField: id('field', '_kept_on'),
      currencyField: id('field', '_currency'),
      legs: [
        leg('kept_from_hold', 'debit', 'other_current_liability'),
        leg('hold_income', 'credit', 'other_income'),
      ],
    },
  ] as unknown as Json[];
};
const [BERTH, QUAY, CRANE, DOCK, PIER] = [
  'custom_berth_hold',
  'custom_quay_hold',
  'custom_crane_hold',
  'custom_dock_hold',
  'custom_pier_hold',
];

test(
  'what is booked in another currency is said at home before the yes',
  { timeout: 600_000 },
  async (t) => {
    const chain: Json[] = [supplierTypes(), mooringInvoice()];
    chain.push(mooringPayment(chain), logType);
    // Money that waits in the till until somebody brings it to the bank.
    const till = draftSettlement(booksAuthored(chain), 'Till payment', {
      target: `${NS}:entity.${MOORING}`,
      applicationLabel: 'Till use',
      prefix: 'TP',
    }) as unknown as Json;
    chain.push(till);
    const act = (kind: StepEngineKind, label: string) => {
      const made = bookButton(chain, LOG, kind, label);
      chain.push(made.button);
      return made;
    };
    const move = act('moveMoney', 'Move it');
    const start = act('startReconciliation', 'Start it');
    const fee = act('postBankLine', 'Post the fee');
    const bankIt = act('depositReceipts', 'Bank it');
    chain.push(
      ...(basePatches.slice(0, 4) as unknown as Json[]),
      forfeitMember as unknown as Json,
      REPORT,
    );
    chain.push(
      tickedButton(booksAuthored(chain), {
        list: `${NS}:surface.custom_deposit_list`,
        label: 'Keep these',
        action: `${NS}:operation.custom_deposit_action_forfeit`,
        together: 'each',
      }),
    );
    chain.push(
      // One asks for its day on its page, one for day and hours over ticked rows, and one
      // stops at the limit of its customer.
      ...hold('Berth hold', ['kept_on']),
      ...hold('Quay hold', ['kept_on', 'hours']),
      ...hold('Crane hold', [], limited(CRANE)),
    );
    chain.push(
      tickedButton(booksAuthored(chain), {
        list: `${NS}:surface.${QUAY}_list`,
        label: 'Take these',
        action: `${NS}:operation.${QUAY}_action_keep`,
        together: 'each',
        askOnce: [`${NS}:field.${QUAY}_kept_on`, `${NS}:field.${QUAY}_hours`],
      }),
    );
    // Two wait for the yes of a second person. One of them books nothing and
    // lets its customer owe more than agreed.
    chain.push(
      ...hold('Dock hold', []),
      ...([
        {
          kind: 'addRecordType',
          label: 'Pier hold',
          companyOwnership: 'entityOwned',
          fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Why', type: 'text' },
            {
              label: 'Kept',
              type: 'money',
              currency: { kind: 'fixed', code: 'CAD' },
            },
          ],
        },
        {
          kind: 'declareLifecycle',
          entity: `${NS}:entity.${PIER}`,
          initial: 'Held',
          states: [{ label: 'Held' }, { label: 'Taken' }],
          transitions: [
            { label: 'Keep', from: 'Held', to: 'Taken' },
            { label: 'Keep over the limit', from: 'Held', to: 'Taken' },
          ],
        },
      ] as unknown as Json[]),
      ...limited(PIER, {
        action: 'Keep over the limit',
        reason: `${NS}:field.${PIER}_why`,
      }),
      ...([
        [DOCK, 'Keep'],
        [PIER, 'Keep'],
        [PIER, 'Keep over the limit'],
      ].map(([type, action]) => ({
        kind: 'requireApproval',
        entity: `${NS}:entity.${type!}`,
        action,
      })) as unknown as Json[]),
    );
    const offer = boardTargets(
      normalizeApplicationPackage(booksAuthored(chain)) as never,
    ).find(({ frame }) => frame.entityId === DEPOSIT)!;
    const board = draftBoardRevision(
      offer,
      'Deposits',
      defaultBoardChoices(offer),
    );
    chain.push(board as unknown as Json);
    await withMonthlyBooks('currency-said', chain, async (w) => {
      const g = booksGaps(w);
      const day = firstOf(-1);
      const paidIn = firstOf(-2);
      const [dollars, till] = [randomUUID(), randomUUID()];
      await useOtherCurrencies(
        w.pool,
        COMPANY,
        {
          USD: [
            [paidIn, '1.35'],
            [day, '1.35'],
          ],
        },
        { accounts: { '1020': [dollars, 'USD'], '1025': [till, 'USD'] } },
      );
      for (const [code, kind] of [
        ['1950', 'currency_clearing'],
        ['2300', 'other_current_liability'],
        ['4900', 'other_income'],
      ] as const) {
        const id = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
          [COMPANY, id, code, `northstar.ledger:role.${kind}`],
        );
        w.accounts.set(`${COMPANY} ${code}`, id);
        if (kind !== 'currency_clearing')
          await w.asOwner(
            'INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1,$2,$3)',
            [COMPANY, `northstar.ledger:role.${kind}`, id],
          );
      }
      const rate = (on: string, to: string) =>
        correctRate(w.pool, COMPANY, 'USD', on, to);
      /** The last entry: its currency, and each line with its worth. */
      const last = async () =>
        (
          await w.asOwner<{ one: string }>(
            `SELECT x.currency_code||': '||string_agg(a.account_code||l.side||l.amount||'='||l.home_amount,' ' ORDER BY l.line_number) AS one
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
               JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
              WHERE x.company_id=$1 GROUP BY x.entry_number,x.currency_code ORDER BY x.entry_number DESC LIMIT 1`,
            [COMPANY],
          )
        )[0]?.one;
      const entries = async () => (await g.entries()).length;
      /** The one button of a record's page that does this, and its yes. */
      const pressed = async (
        type: string,
        recordId: string,
        operation: string,
        expectedRevision: number,
      ) => {
        const page = w.recordUrl(type, recordId);
        const read = await w.visit(page, {
          operationId: `${NS}:operation.${operation}`,
          recordId,
          expectedRevision: String(expectedRevision),
          idempotencyKey: randomUUID(),
        });
        const fields = Object.fromEntries(
          [
            ...read.html.matchAll(
              /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
            ),
          ].map(([, name, value]) => [name!, value!]),
        );
        return {
          read,
          yes: (): Promise<Page> => w.visit(page, fields),
        };
      };

      /** A journal typed on its own form, marked ready. */
      const journal = async (currency: string, amount: string) => {
        const recordId = await w.journal(
          day,
          'By hand',
          [
            [currency === 'CAD' ? '1010' : '1020', 'D', amount],
            ['2500', 'C', amount],
          ],
          COMPANY,
          currency,
        );
        await g.done('bookkeeping_draft_ready', {
          recordId,
          expectedRevision: 1,
        });
        return recordId;
      };
      const post = (recordId: string) =>
        pressed('bookkeeping_draft', recordId, 'bookkeeping_draft_post', 2);

      await t.test(
        'a journal by hand says its rate and what it is worth, and is posted at that rate alone',
        async () => {
          const loan = await journal('USD', '10000');
          const before = await entries();
          const seen = await post(loan);
          assert.match(
            seen.read.text,
            new RegExp(
              `USD 10000\\.00 at 1\\.35 of ${day}: CAD 13500\\.00\\.`,
              'u',
            ),
            seen.read.text.slice(0, 900),
          );
          // Somebody corrects the rate between the page and the press.
          await rate(day, '1.36');
          try {
            const late = await seen.yes();
            assert.equal(
              await entries(),
              before,
              'posted at a rate nobody was shown',
            );
            assert.match(
              late.text,
              /changed/iu,
              `nobody is told that the rate changed: ${late.text.slice(0, 600)}`,
            );
          } finally {
            await rate(day, '1.35');
          }
          const again = await post(loan);
          await again.yes();
          assert.equal(
            await last(),
            'USD: 1020D1000000=1350000 2500C1000000=1350000',
          );
          // Past the page nobody was shown anything: refused.
          const unseen = await journal('USD', '10');
          await assert.rejects(
            w.world.invoke('bookkeeping_draft_post', {
              recordId: unseen,
              expectedRevision: 2,
            } as never),
            /currencyNeedsReview: USD/u,
            'a journal in dollars was posted without its rate on a page',
          );
        },
      );

      await t.test(
        'a journal in the money of the books says and asks nothing more',
        async () => {
          const plain = await journal('CAD', '7');
          const seen = await post(plain);
          assert.doesNotMatch(seen.read.html, /worthSeen| at 1\./u);
          await seen.yes();
          assert.equal(await last(), 'CAD: 1010D700=700 2500C700=700');
          // And as every other door posts it.
          await g.done('bookkeeping_draft_post', {
            recordId: await journal('CAD', '8'),
            expectedRevision: 2,
          });
        },
      );

      await t.test(
        'without a rate for its day it is refused in words, before a yes',
        async () => {
          await w.asOwner(
            'UPDATE platform.ledger_companies SET books_start=$2 WHERE company_id=$1 AND books_start>$2',
            [COMPANY, firstOf(-8)],
          );
          const old = await w.journal(
            firstOf(-5),
            'Too early',
            [
              ['1020', 'D', '5'],
              ['2500', 'C', '5'],
            ],
            COMPANY,
            'USD',
          );
          await g.done('bookkeeping_draft_ready', {
            recordId: old,
            expectedRevision: 1,
          });
          const seen = await post(old);
          assert.match(
            seen.read.text,
            /There is no rate for USD on or before/u,
            seen.read.text.slice(0, 600),
          );
        },
      );

      await t.test(
        'money between two own accounts in dollars says it too',
        async () => {
          const at = g.at(LOG, await g.log('Low tide'), move.actionId);
          const asked = {
            company: COMPANY,
            from: '1020',
            to: '1025',
            amount: '100',
            currency: 'USD',
            day,
            words: '',
          };
          const review = await at.review(asked);
          assert.match(
            review.text,
            new RegExp(
              `USD 100\\.00 at 1\\.35 of ${day}: CAD 135\\.00\\.`,
              'u',
            ),
            review.text.slice(0, 900),
          );
          const before = await entries();
          await rate(day, '1.34');
          try {
            await at.yes(review);
            assert.equal(await entries(), before, 'booked at another rate');
          } finally {
            await rate(day, '1.35');
          }
          // And between its last look and its booking, where nobody is asked any more.
          try {
            const late = await runAfter(
              w.app.runtime,
              'moveMoney',
              { company: COMPANY },
              asked,
              () => rate(day, '1.34'),
            );
            assert.equal(
              await entries(),
              before,
              'money was moved at a rate that nobody read',
            );
            assert.equal(late.kind, 'refused', late.says);
            assert.match(
              late.says,
              /changed since you read it.*USD 100\.00 at 1\.34 of [\d-]+: CAD 134\.00\./u,
            );
          } finally {
            await rate(day, '1.35');
          }
          await at.yes(await at.review(asked));
          assert.equal(await last(), 'USD: 1025D10000=13500 1020C10000=13500');
        },
      );

      const kept = async (on: string) => {
        const client = randomUUID();
        await g.done(`${CUSTOMER.split('entity.')[1]!}_create`, {
          recordId: client,
          relations: {},
          values: { [`${NS}:field.custom_client_name`]: 'Heron' },
        });
        const recordId = randomUUID();
        await g.done('custom_deposit_create', {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [deposit('name')]: 'Kept',
            [deposit('currency')]: 'USD',
            [deposit('received_on')]: on,
            [deposit('amount')]: '100',
            [deposit('kept')]: '40',
          },
          relations: { [DEPOSIT_CLIENT]: client },
        });
        return recordId;
      };
      const forfeit = (recordId: string) =>
        w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            w.app.runtime.operationGateway.previewMoveWarnings(
              view,
              `${NS}:operation.custom_deposit_action_forfeit`,
              recordId,
              COMPANY,
            ),
        );
      await t.test(
        'a posting rule says what it books at home, and refuses in the same good words',
        async () => {
          const right = await kept(day);
          assert.deepEqual(await forfeit(right), [
            `Booked as USD 40.00 at 1.35 of ${day}: CAD 54.00. This step books on ${dayInWords(day)}: USD 40.00 to 2300 2300 (debit), USD 40.00 to 4900 4900 (credit).`,
          ]);
          // Past its page nobody read it: refused, as a journal is.
          const at = await entries();
          await assert.rejects(
            g.done('custom_deposit_action_forfeit', {
              recordId: right,
              expectedRevision: 1,
            }),
            /nobody read its rate/u,
            'a rule booked dollars that nobody was told of',
          );
          assert.equal(await entries(), at);
          await g.done('custom_deposit_action_forfeit', {
            recordId: right,
            expectedRevision: 1,
            ruleWorthSeen: (await forfeit(right))[0]!,
          });
          assert.equal(await last(), 'USD: 2300D4000=5400 4900C4000=5400');
          const early = await kept(firstOf(-5));
          const why =
            /^There is no rate for USD on or before .* Type one first\.$/u;
          assert.match(
            (await forfeit(early)).join(' '),
            why,
            'the rule refuses without saying why',
          );
          await assert.rejects(
            g.done('custom_deposit_action_forfeit', {
              recordId: early,
              expectedRevision: 1,
            }),
            (error: Error) => why.test(error.message),
          );
        },
      );

      await t.test(
        'the yes to a step of a posting rule holds for the rate its page showed',
        async () => {
          const recordId = await kept(day);
          const asked = () =>
            pressed(
              'custom_deposit',
              recordId,
              'custom_deposit_action_forfeit',
              1,
            );
          const at = await entries();
          const seen = await asked();
          assert.match(
            seen.read.text,
            /Booked as USD 40\.00 at 1\.35 of [\d-]+: CAD 54\.00\./u,
            seen.read.text.slice(0, 900),
          );
          await rate(day, '1.25');
          try {
            const late = await seen.yes();
            assert.equal(
              await entries(),
              at,
              'a rule booked at a rate that its page did not show',
            );
            assert.match(
              late.text,
              /changed since you read it.*USD 40\.00 at 1\.25 of [\d-]+: CAD 50\.00\./u,
              late.text.slice(0, 900),
            );
          } finally {
            await rate(day, '1.35');
          }
          await (await asked()).yes();
          assert.equal(await last(), 'USD: 2300D4000=5400 4900C4000=5400');
        },
      );

      /** Asked for by one person and approved by another, who may only that. */
      const approved = async (type: string, recordId: string, act = 'keep') => {
        const { entry, recordApprovals } = w.app.runtime;
        const as = (actor: string) => ({
          headers: { cookie: `northstar-demo-actor=${actor}` },
        });
        const approval = await entry.run(as('manager'), (view) =>
          recordApprovals.submit(
            view,
            `${NS}:operation.${type}_action_${act}`,
            { recordId, expectedRevision: 1 },
            COMPANY,
          ),
        );
        const second = await entry.run(as('buyer'), (view) =>
          Promise.resolve(view.principalId),
        );
        await w.pool.query(
          `WITH at AS (SELECT DISTINCT tenant_id, environment_id FROM platform.current_policy_memberships WHERE principal_id=$2),
                made AS (INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) SELECT tenant_id, environment_id, $1, $6 FROM at),
                may AS (INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                  SELECT tenant_id, environment_id, $1, permission, $4 FROM at, unnest($5::text[]) permission)
           INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           SELECT tenant_id, environment_id, gen_random_uuid(), $2, $1, $3 FROM at`,
          [
            randomUUID(),
            second,
            COMPANY,
            `${NS}:entity.${type}`,
            [`approve_${act}`, 'read'].map(
              (right) => `${NS}:permission.${type}_${right}`,
            ),
            `second-yes-${type}`,
          ],
        );
        assert.equal(
          await entry.run(as('buyer'), (view) =>
            recordApprovals.decide(view, approval, 'APPROVED', 'Checked'),
          ),
          'decided',
        );
      };
      const made = async (
        type: string,
        values: Record<string, string>,
        relations: Record<string, string> = {},
      ) => {
        const recordId = randomUUID();
        await g.done(`${type}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: Object.fromEntries(
            Object.entries({ name: 'Kept', ...values }).map(([name, value]) => [
              `${NS}:field.${type}_${name}`,
              value,
            ]),
          ),
          relations,
        });
        return recordId;
      };

      await t.test(
        'a step that a second person approved is pressed, and holds for the rate its page showed',
        async () => {
          const recordId = await made(DOCK, {
            currency: 'USD',
            kept_on: day,
            hours: '2',
            price: '20',
          });
          await approved(DOCK, recordId);
          const at = await entries();
          const asked = () => pressed(DOCK, recordId, `${DOCK}_action_keep`, 1);
          const seen = await asked();
          assert.match(
            seen.read.text,
            /Booked as USD 40\.00 at 1\.35 of [\d-]+: CAD 54\.00\./u,
            seen.read.text.slice(0, 900),
          );
          await rate(day, '1.25');
          try {
            const late = await seen.yes();
            assert.equal(await entries(), at, 'booked at a rate nobody read');
            assert.match(
              late.text,
              /changed since you read it.*USD 40\.00 at 1\.25 of/u,
              late.text.slice(0, 900),
            );
          } finally {
            await rate(day, '1.35');
          }
          const done = await (await asked()).yes();
          assert.equal(
            await entries(),
            at + 1,
            `an approved step was not booked: ${done.text.slice(0, 900)}`,
          );
          assert.equal(await last(), 'USD: 2300D4000=5400 4900C4000=5400');
        },
      );

      await t.test(
        'and one that goes over what its customer may owe, for the figures its page showed',
        async () => {
          const customer = randomUUID();
          await g.done('party_create', {
            recordId: customer,
            relations: {},
            values: {
              [`${NS}:field.party_number`]: 'LIMIT-PIER',
              [`${NS}:field.party_name`]: 'Member of the pier',
              [`${NS}:field.party_default_currency`]: `${NS}:option.party_default_currency_cad`,
              [`${NS}:field.party_credit_limit`]: '10',
            },
          });
          const recordId = await made(
            PIER,
            { kept: '40', why: 'They pay on Friday' },
            { [`${NS}:relation.${PIER}_customer`]: customer },
          );
          await approved(PIER, recordId, 'keep_over_the_limit');
          const asked = await pressed(
            PIER,
            recordId,
            `${PIER}_action_keep_over_the_limit`,
            1,
          );
          assert.match(
            asked.read.text,
            /10\.00/u,
            asked.read.text.slice(0, 900),
          );
          const done = await asked.yes();
          assert.doesNotMatch(
            done.text,
            /needs an approval/u,
            'an approved step over the limit was not taken',
          );
          assert.match(done.text, /Step 2 of 2 · Taken/u);
        },
      );

      await t.test(
        'the same over ticked rows, on a board and through the assistant',
        async () => {
          const at = await entries();
          const late = async (press: () => Promise<string>, where: string) => {
            await rate(day, '1.25');
            try {
              const said = await press();
              assert.equal(await entries(), at + done, `booked ${where}`);
              return said;
            } finally {
              await rate(day, '1.35');
            }
          };
          let done = 0;
          const list = w.listUrl('custom_deposit');
          const { tick, yes } = tickPresses(
            (form) => w.visit(list, form),
            'Keep these',
          );
          const ticked = await kept(day);
          const review = await tick([ticked]);
          assert.match(
            review.html,
            /Booked as USD 40\.00 at 1\.35 of/u,
            pageText(review.html).slice(0, 900),
          );
          assert.match(
            await late(
              async () => (await w.visit(list, yes(review))).text,
              'under a tick',
            ),
            /changed since you read it/u,
          );
          await w.visit(list, yes(await tick([ticked])));
          done += 1;
          assert.equal(await entries(), at + done);
          assert.equal(await last(), 'USD: 2300D4000=5400 4900C4000=5400');

          // The board.
          const card = await kept(day);
          const url = new URL(list);
          url.searchParams.set('surface', String(board.surfaceId));
          const send = async (form: Record<string, string>) =>
            (await w.visit(url.toString(), form)).html;
          const hidden = (html: string, name: string) =>
            new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1] ??
            assert.fail(`no ${name} in ${pageText(html).slice(0, 900)}`);
          const keep = offer.moves.find(({ label }) => label === 'Forfeit')!;
          const chosen = async () => {
            const own = {
              recordId: card,
              expectedRevision: '1',
              sourceState: keep.fromStateId,
            };
            const opened = await send({ boardAction: 'open', ...own });
            const read = await send({
              boardAction: 'choose',
              ...own,
              operationId: keep.operationId,
              idempotencyKey: hidden(opened, 'idempotencyKey'),
              boardTicket: hidden(opened, 'boardTicket'),
            });
            return {
              read,
              yes: () =>
                send({
                  boardAction: 'confirm',
                  ...own,
                  operationId: keep.operationId,
                  ...Object.fromEntries(
                    [
                      'idempotencyKey',
                      'boardTicket',
                      'confirmationGrant',
                      'ruleWorthSeen',
                    ].map((name) => [name, hidden(read, name)]),
                  ),
                }),
            };
          };
          const shown = await chosen();
          assert.match(shown.read, /Booked as USD 40\.00 at 1\.35 of/u);
          await late(shown.yes, 'from a board');
          await (await chosen()).yes();
          done += 1;
          assert.equal(await entries(), at + done);

          // The assistant: its card says it, and a rate typed since stops it.
          const own = await kept(day);
          const cards: PlanForApproval[] = [];
          const planned = async (between: () => Promise<unknown>) => {
            const assistant = new OperationsAgentSession({
              immediateEdits: [],
              runtime: w.app.runtime,
              personHeaders: { cookie: 'northstar-demo-actor=manager' },
              companyId: COMPANY,
              approve: (one) => {
                cards.push(one);
                return Promise.resolve(true);
              },
            });
            await assistant.call('erp_query', {
              queryId: `${NS}:query.custom_deposit_get`,
              arguments: { recordId: own },
            });
            const { planId } = (
              await assistant.call('erp_plan', {
                intents: [
                  {
                    operationId: `${NS}:operation.custom_deposit_action_forfeit`,
                    target: own,
                  },
                ],
              })
            ).content as { planId?: string };
            assert.ok(planId, 'no plan was made');
            await between();
            return JSON.stringify(
              (
                await assistant.call('erp_execute', {
                  planId,
                  executionIdempotencyKey: 'once',
                })
              ).content,
            );
          };
          try {
            const stopped = await planned(() => rate(day, '1.25'));
            assert.match(stopped, /has not read this/u);
            assert.equal(await entries(), at + done, 'the assistant booked it');
          } finally {
            await rate(day, '1.35');
          }
          assert.match(
            JSON.stringify(cards[0]),
            /Booked as USD 40\.00 at 1\.35 of/u,
            'the card leaves out what the step books',
          );
          assert.match(await planned(() => Promise.resolve()), /succeeded/u);
          assert.equal(await entries(), at + done + 1);
        },
      );

      /** A customer pays 80.00 at the till; its entry there, waiting for the bank. */
      const tillPaid = async (
        payer: string,
        company: string = COMPANY,
        currency = 'USD',
      ) => {
        const own = (local: string) =>
          `${NS}:field.custom_till_payment_${local}`;
        const recordId = randomUUID();
        await g.done('custom_till_payment_create', {
          recordId,
          legalEntityId: company,
          values: {
            [own('name')]: 'At the till',
            [own('currency')]: currency,
            [own('document_date')]: day,
            [own('amount')]: '80',
          },
          relations: {
            [`${NS}:relation.custom_till_payment_customer`]:
              await w.supplier(payer),
          },
        });
        await w.issue('custom_till_payment', recordId, undefined, company);
        const [waiting] = await w.asOwner<{ entry: string }>(
          `SELECT x.entry_number||CASE l.line_number WHEN 1 THEN '' ELSE ':'||l.line_number END AS entry FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
             JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id) WHERE x.company_id=$1 AND a.account_code='1050' ORDER BY x.entry_number DESC LIMIT 1`,
          [company],
        );
        return waiting!.entry;
      };
      await t.test(
        'a fee the bank took and a deposit say it too, and are booked at it alone',
        async () => {
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)',
            [COMPANY, randomUUID(), '6900', 'northstar.ledger:role.bank_fees'],
          );
          const record = await g.log('High tide');
          const on = (action: { readonly actionId: string }) =>
            g.at(LOG, record, action.actionId);
          const started = await on(start).yes(
            await on(start).review({
              company: COMPANY,
              bankAccountId: '1020',
              currency: 'USD',
              periodStart: day,
              periodEnd: day,
              openingBalance: '0',
              closingBalance: '-19.50',
              statementCsv: `Date,Amount,Description\n${day},-12.50,Fee\n${day},-7.00,Another fee`,
            }),
          );
          assert.match(started.text, /Done/u, started.text.slice(0, 600));
          const both = [
            [
              fee,
              'postBankLine',
              {
                company: COMPANY,
                bankAccountId: '1020',
                currency: '',
                statementLine: '1',
                accountId: '6900',
              },
              '12.50',
              'CAD 16.88',
              '6900D1250=1688 1020C1250=1688',
            ],
            [
              bankIt,
              'depositReceipts',
              {
                company: COMPANY,
                date: day,
                bankAccountId: '1020',
                receipts: '',
                expectedTotal: '80.00',
              },
              '80.00',
              'CAD 108.00',
              '1020D8000=10800 1050C8000=10800',
            ],
          ] as const;
          const waiting = await tillPaid('Member Two');
          for (const [action, kind, typed, amount, worth, booked] of both) {
            const asked = {
              ...typed,
              ...('receipts' in typed && { receipts: waiting }),
            };
            const at = await entries();
            try {
              const late = await runAfter(
                w.app.runtime,
                kind,
                {
                  company: COMPANY,
                  recordId: COMPANY,
                },
                asked,
                () => rate(day, '1.25'),
              );
              assert.ok(
                late.read.includes(
                  `USD ${amount} at 1.35 of ${day}: ${worth}.`,
                ),
                late.read,
              );
              assert.equal(
                await entries(),
                at,
                `${kind} booked at a rate that nobody read`,
              );
              assert.match(late.says, /changed since you read it/u);
            } finally {
              await rate(day, '1.35');
            }
            const fields =
              kind === 'depositReceipts'
                ? { ...asked, [`receipts@${waiting}`]: '1' }
                : asked;
            const review = await on(action).review(fields);
            assert.ok(review.text.includes(worth), review.text.slice(0, 900));
            const done = await on(action).yes(review);
            assert.match(done.text, /Done/u, done.text.slice(0, 600));
            assert.equal(await last(), `USD: ${booked}`);
          }
        },
      );

      await t.test(
        'who holds only the right of the bank, or only that of deposits, books with it: in a company of one currency, and in dollars with the rate',
        async () => {
          // A second company, which knows one currency.
          const one = randomUUID();
          await g.done('legal_entity_create', {
            recordId: one,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_name`]: 'One Yard',
              [`${NS}:field.legal_entity_code`]: 'ONE',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          await w.openBooks(one);
          const pages = new Map<string, string>([
            [one, await g.log('Low tide', one)],
            [COMPANY, await g.log('Low tide')],
          ]);
          const on = (
            action: { readonly actionId: string },
            company: string,
            actor = 'buyer',
          ) =>
            g.at(LOG, pages.get(company)!, action.actionId, { actor, company });
          const began = on(start, one, 'manager');
          assert.match(
            (
              await began.yes(
                await began.review({
                  company: one,
                  bankAccountId: '1010',
                  currency: 'CAD',
                  periodStart: day,
                  periodEnd: day,
                  openingBalance: '0',
                  closingBalance: '-12.50',
                  statementCsv: `Date,Amount,Description\n${day},-12.50,Fee`,
                }),
              )
            ).text,
            /Done/u,
          );
          const opens = ['legal_entity_read', `${LOG}_read`];
          const count = async (company: string) =>
            (await g.entries(company)).length;
          const feeOf = (company: string) => ({
            company,
            bankAccountId: company === one ? '1010' : '1020',
            currency: '',
            statementLine: company === one ? '1' : '2',
            accountId: company === one ? '6100' : '6900',
          });
          const depositOf = async (company: string) => {
            const waiting = await tillPaid(
              `Payer ${company === one ? 'One' : 'Two'}`,
              company,
              company === one ? 'CAD' : 'USD',
            );
            return {
              company,
              date: day,
              bankAccountId: company === one ? '1010' : '1020',
              receipts: waiting,
              [`receipts@${waiting}`]: '1',
              expectedTotal: '80.00',
            };
          };
          for (const [action, right, askedOf, worth] of [
            [
              fee,
              'bookkeeping_bank_reconcile',
              feeOf,
              /USD 7\.00 at 1\.35 of [\d-]+: CAD 9\.45\./u,
            ],
            [
              bankIt,
              'bookkeeping_bank_deposit',
              depositOf,
              /USD 80\.00 at 1\.35 of [\d-]+: CAD 108\.00\./u,
            ],
          ] as const)
            for (const company of [one, COMPANY]) {
              const asked = await askedOf(company);
              const at = await count(company);
              // Without the right, and with it in the other company alone.
              for (const [where, rights] of [
                [null, opens],
                [company === one ? COMPANY : one, [...opens, right]],
              ] as const) {
                await g.holdsOnly('buyer', where, rights);
                const no = await on(action, company).review(asked);
                assert.doesNotMatch(no.text, /Yes, book it|CAD \d/u, no.text);
              }
              const buyer = await g.holdsOnly('buyer', null, [...opens, right]);
              const review = await on(action, company).review(asked);
              assert.match(
                review.text,
                /Yes, book it/u,
                `who may do this cannot: ${review.text.slice(0, 700)}`,
              );
              if (company === one)
                assert.doesNotMatch(review.text, / at \d|: CAD \d/u);
              else assert.match(review.text, worth);
              const done = await on(action, company).yes(review);
              assert.match(done.text, /Done/u, done.text.slice(0, 700));
              assert.equal(await count(company), at + 1);
              // The right opens the figure in its own company and for its own act alone.
              const told = async (operation: string, principal = buyer) =>
                (
                  await w.asOwner<{ told: unknown }>(
                    "SELECT platform.currency_worth_read($1,'USD',$2,100,$3) AS told FROM set_config('north_star.principal_id',$4,true)",
                    [COMPANY, day, `${NS}:operation.${operation}`, principal],
                  )
                )[0]!.told;
              const acts = [
                'bookkeeping_bank_line_post',
                'bookkeeping_bank_deposit',
              ];
              const mine = acts[action === fee ? 0 : 1]!;
              const other = acts[action === fee ? 1 : 0]!;
              assert.ok(await told(mine));
              await assert.rejects(
                told(other),
                /ledger\.unavailable/u,
                'the right to one act opens the figure of another',
              );
              await assert.rejects(
                told('bookkeeping_bank_reopen'),
                /ledger\.unavailable/u,
              );
              await g.holdsOnly('buyer', one, [...opens, right]);
              await assert.rejects(
                told(mine),
                /ledger\.unavailable/u,
                'a right in one company opens the figures of another',
              );
            }
        },
      );

      await t.test(
        'a statement line that cannot be read has no yes, and nothing is booked',
        async () => {
          const record = await g.log('Fog');
          const at = await entries();
          await w.asOwner(
            'ALTER FUNCTION platform.bank_match_review(uuid,uuid,bigint,jsonb) RENAME TO bank_match_review_away',
          );
          try {
            const read = await g.at(LOG, record, fee.actionId).review({
              company: COMPANY,
              bankAccountId: '1020',
              currency: '',
              statementLine: '2',
              accountId: '6900',
            });
            assert.match(
              read.text,
              /The statement line could not be read\. Try again\./u,
              `a yes is offered for a line that nobody could read: ${read.text.slice(0, 700)}`,
            );
            assert.doesNotMatch(read.text, /Yes, book it/u);
          } finally {
            await w.asOwner(
              'ALTER FUNCTION platform.bank_match_review_away(uuid,uuid,bigint,jsonb) RENAME TO bank_match_review',
            );
          }
          assert.equal(await entries(), at);
        },
      );

      /** One of the made-up holds, of so many hours at 10.00. */
      const held = async (
        type: string,
        currency: string,
        hours = '4',
        relations: Json = {},
      ) => {
        const own = (local: string) => `${NS}:field.${type}_${local}`;
        const recordId = randomUUID();
        await g.done(`${type}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [own('name')]: 'Slip',
            [own('currency')]: currency,
            [own('kept_on')]: day,
            [own('hours')]: hours,
            [own('price')]: '10',
          },
          relations,
        });
        return recordId;
      };
      await t.test(
        'a step that asks for its day says and books the rate of the day that is answered, on its page and over ticked rows',
        async () => {
          const answered = new Date(Date.parse(day) + 3 * 86_400_000)
            .toISOString()
            .slice(0, 10);
          await rate(answered, '1.4');
          const at = await entries();
          const own = await held(BERTH, 'USD');
          const page = w.recordUrl(BERTH, own);
          const sent = {
            operationId: `${NS}:operation.${BERTH}_action_keep`,
            recordId: own,
            expectedRevision: '1',
            idempotencyKey: randomUUID(),
          };
          const read = await w.visit(page, {
            ...sent,
            moveAsked: 'yes',
            [`value:${NS}:field.${BERTH}_kept_on`]: answered,
          });
          assert.match(
            read.text,
            /Booked as USD 40\.00 at 1\.4 of [\d-]+: CAD 56\.00\./u,
            read.text.slice(0, 900),
          );
          assert.doesNotMatch(read.text, /at 1\.35/u, 'two rates are said');
          const fields = Object.fromEntries(
            [
              ...read.html.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
              ),
            ].map(([, name, value]) => [name!, value!]),
          );
          const done = await w.visit(page, fields);
          assert.equal(await entries(), at + 1, done.text.slice(0, 900));
          assert.equal(await last(), 'USD: 2300D4000=5600 4900C4000=5600');

          // Day and hours over ticked rows; the amount follows from the hours.
          const list = w.listUrl(QUAY);
          const rows = [await held(QUAY, 'USD'), await held(QUAY, 'USD')];
          const { tick, review, yes } = tickPresses(
            (form) => w.visit(list, form),
            'Take these',
          );
          const asked = await tick(rows);
          const named = (label: string) =>
            new RegExp(`<label for="([^"]+)"><span>${label}<`, 'u').exec(
              asked.html,
            )?.[1] ?? assert.fail(pageText(asked.html).slice(0, 900));
          const seen = await review(asked, {
            [named('Kept on')]: answered,
            [named('Hours')]: '5',
          });
          const words = pageText(seen.html);
          assert.match(
            words,
            /Booked as USD 50\.00 at 1\.4 of [\d-]+: CAD 70\.00\./u,
            words.slice(0, 1200),
          );
          assert.doesNotMatch(words, /at 1\.35|USD 40/u);
          const pressed = await w.visit(list, yes(seen));
          assert.equal(await entries(), at + 3, pressed.text.slice(0, 900));
          assert.equal(await last(), 'USD: 2300D5000=7000 4900C5000=7000');
        },
      );

      await t.test(
        'what a workflow proposes says its rate before the yes, and is booked at it alone',
        async () => {
          const recordId = await held(BERTH, 'USD');
          const at = await entries();
          const digest = 'a'.repeat(64);
          const proposalId = randomUUID();
          const act = `${NS}:operation.${BERTH}_action_keep`;
          // A workflow never fills in what the act asks of whoever does it.
          const input = { recordId };
          const given = { [`${NS}:field.${BERTH}_kept_on`]: day };
          // Only what the database holds of the workflow is made up, for this test alone.
          const row = {
            proposal_id: proposalId,
            run_id: randomUUID(),
            release_id: w.releaseId,
            workflow_id: 'made-up',
            company_id: COMPANY,
            record_type: `${NS}:entity.${BERTH}`,
            record_id: recordId,
            cursor: 1,
            act,
            plan: { release: w.releaseId, input, says: 'Keep it.', seen: [] },
            digest,
            status: 'open',
            proposed_at: `${day}T10:00:00Z`,
            seen_now: [],
            reads: [],
          };
          const functions = await w.asOwner<{
            name: string;
            asks: string;
            gives: string;
            was: string;
          }>(
            `SELECT proname AS name, pg_get_function_arguments(oid) AS asks, pg_get_function_result(oid) AS gives, pg_get_functiondef(oid) AS was
               FROM pg_proc WHERE pronamespace='platform'::regnamespace AND proname=ANY($1)`,
            [['workflow_proposal_rows', 'workflow_take_proposal']],
          );
          assert.equal(functions.length, 2);
          try {
            for (const { name, asks, gives } of functions)
              await w.asOwner(
                `CREATE OR REPLACE FUNCTION platform.${name}(${asks}) RETURNS ${gives} LANGUAGE sql VOLATILE SECURITY DEFINER
                   SET search_path = pg_catalog, pg_temp AS $held$ SELECT * FROM jsonb_to_recordset('${JSON.stringify(
                     name === 'workflow_take_proposal'
                       ? [{ answer: 'taken', seen: [] }]
                       : [row],
                   )}'::jsonb) AS x(${/^TABLE\((.*)\)$/su.exec(gives)![1]!}) $held$`,
              );
            const answers = w.app.runtime.workflowAnswers;
            const as = <T>(work: (view: never) => Promise<T>) =>
              w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) => work(view as never),
              );
            const read = async () => {
              const seen = await as((view) =>
                answers.read(view, proposalId, given),
              );
              assert.ok(
                seen?.status === 'review',
                `${String(seen?.status)} ${String((seen as { error?: unknown })?.error)}`,
              );
              return seen;
            };
            const seen = await read();
            assert.ok(
              seen.does.worth?.startsWith(
                `Booked as USD 40.00 at 1.35 of ${day}: CAD 54.00. This step books on ${dayInWords(day)}: `,
              ),
              String(seen.does.worth),
            );
            // The page says it.
            const page = await as(async (view) => {
              const engine = w.app.runtime.engines.of('sayYes')!;
              const thing = {
                entityId: null,
                recordId: null,
                rowId: proposalId,
                company: COMPANY,
              };
              const [ask] = await engine.asks!(view, thing);
              return engine.read(
                view,
                thing,
                { [ask!.id]: day },
                { filled: true, search: {} },
              );
            });
            assert.match(JSON.stringify(page), /at 1\.35 of [\d-]+: CAD 54/u);
            assert.equal(await entries(), at, 'the look left something');
            await rate(day, '1.25');
            try {
              const late = await as((view) =>
                answers.yes(view, proposalId, seen.digest, given),
              );
              assert.equal(await entries(), at, 'booked at a rate nobody read');
              assert.equal(late?.status, 'changed');
            } finally {
              await rate(day, '1.35');
            }
            const { digest: again } = await read();
            const done = await as((view) =>
              answers.yes(view, proposalId, again, given),
            );
            assert.equal(done?.status, 'answered');
            assert.equal(await entries(), at + 1);
            assert.equal(await last(), 'USD: 2300D4000=5400 4900C4000=5400');
          } finally {
            for (const { was } of functions) await w.asOwner(was);
          }
        },
      );

      await t.test(
        'a job over 200 records in the money of the books goes through a limit that is not reached; one in dollars is left for a person',
        async () => {
          // A customer of its own for each, who may owe 10,000.00.
          const slip = async (at: number, currency: string) => {
            const customer = randomUUID();
            await g.done('party_create', {
              recordId: customer,
              relations: {},
              values: {
                [`${NS}:field.party_number`]: `LIMIT-${String(at)}`,
                [`${NS}:field.party_name`]: `Member ${String(at)}`,
                [`${NS}:field.party_default_currency`]: `${NS}:option.party_default_currency_cad`,
                [`${NS}:field.party_credit_limit`]: '10000',
              },
            });
            return held(CRANE, currency, '4', {
              [`${NS}:relation.${CRANE}_customer`]: customer,
            });
          };
          const ids: string[] = [];
          await Promise.all(
            [1, 2, 3, 4].map(async (part) => {
              for (let n = 0; n < 50; n += 1)
                ids.push(await slip(part * 100 + n, 'CAD'));
            }),
          );
          const foreign = await slip(1, 'USD');
          const at = await entries();
          const jobs = w.app.runtime.bulkJobs!;
          const { job, left } = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const { job: made } = await jobs.prepare(view, COMPANY, {
                operationId: `${NS}:operation.${CRANE}_action_keep`,
                queryId: `${NS}:query.${CRANE}_list`,
                list: {
                  [`${NS}:parameter.${CRANE}_list_legal_entity_scope`]: COMPANY,
                },
                recordIds: [...ids, foreign],
                change: {},
              });
              await jobs.begin(view, COMPANY, made.jobId, randomUUID());
              let now = await jobs.advance(view, COMPANY, made.jobId, 60_000);
              // It says itself when it is done; a slow machine takes more turns.
              for (
                let turn = 0;
                now.state === 'running' && turn < 60;
                turn += 1
              )
                now = await jobs.advance(view, COMPANY, made.jobId, 60_000);
              return {
                job: now,
                left: await jobs.records(view, COMPANY, made.jobId, [
                  'skipped',
                  'failed',
                ]),
              };
            },
          );
          assert.deepEqual(
            [job.state, job.done, job.failed, left.map((one) => one.recordId)],
            ['done', 200, 1, [foreign]],
            `a job in home money stops: ${String(left[0]?.why)}`,
          );
          assert.match(
            String(left[0]!.why),
            /Booked as USD 40\.00 at 1\.35 of [\d-]+: CAD 54\.00\./u,
          );
          assert.equal(await entries(), at + 200);
        },
      );

      await t.test(
        'who may post no journal, or not take the step, is told no figure',
        async () => {
          await assert.rejects(
            w.asOwner(
              "SELECT platform.currency_worth_read($1,'USD',$2,100,NULL)",
              [COMPANY, day],
            ),
            /ledger\.unavailable/u,
            'somebody without the right reads what an amount is worth',
          );
          await assert.rejects(
            w.asOwner(
              "SELECT platform.currency_worth_read($1,'USD',$2,100,$3)",
              [COMPANY, day, `${NS}:operation.bookkeeping_bank_line_post`],
            ),
            /ledger\.unavailable/u,
            'an operation that is named opens it for who may not press it',
          );
          await assert.rejects(
            w.asOwner(
              'SELECT platform.posting_rule_worth_read($1,$2,$3,$4,NULL)',
              [
                w.releaseId,
                `${NS}:operation.custom_deposit_action_forfeit`,
                await kept(day),
                COMPANY,
              ],
            ),
            /ledger\.unavailable/u,
            'somebody without the step reads what it would book',
          );
        },
      );

      /** The rows of the report over the month of these payments. */
      const told = async () => {
        const report = await w.visit(
          booksReportUrl(w.app.baseUrl, REPORT, COMPANY, {
            from: paidIn,
            through: new Date(Date.parse(day) - 86_400_000)
              .toISOString()
              .slice(0, 10),
          }),
        );
        return cellsOf(report.html).map((cells) => cells.join(' '));
      };
      const paper = async (
        type: 'custom_office_payment' | typeof PAID,
        party: string,
        amount: string,
        moved: string,
      ) => {
        const own = (local: string) => `${NS}:field.${type}_${local}`;
        const recordId = randomUUID();
        await g.done(`${type}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [own('name')]: 'Paid',
            [own('currency')]: 'USD',
            [own('document_date')]: paidIn,
            [own('amount')]: amount,
          },
          relations: {
            [`${NS}:relation.${type}_${type === PAID ? 'customer' : 'supplier'}`]:
              party,
          },
        });
        await w.issue(
          type,
          recordId,
          w.accounts.get(`${COMPANY} 1010`),
          COMPANY,
          'manager',
          moved,
        );
        return recordId;
      };
      await t.test(
        'money in and out: paid from the bank in the money of the books, it went to a supplier',
        async () => {
          const supplier = await w.supplier('Rope maker');
          const bill = await w.bill(
            supplier,
            'Rope',
            '1000',
            paidIn,
            COMPANY,
            undefined,
            undefined,
            'USD',
          );
          const paid = await paper(
            'custom_office_payment',
            supplier,
            '1000',
            '1392.40',
          );
          const line = 'Suppliers and costs owed 0.00 1,392.40 -1,392.40';
          const rows = await told();
          assert.ok(rows.includes(line), rows.join(' | '));
          assert.ok(
            !rows.some((one) => /Not sorted/u.test(one)),
            rows.join(' | '),
          );
          await paper(PAID, await w.supplier('Member One'), '500', '670.10');
          const both = await told();
          assert.ok(both.includes(line), both.join(' | '));
          assert.ok(
            both.includes('Customers and sales 670.10 0.00 670.10'),
            both.join(' | '),
          );
          assert.ok(
            !both.some((one) => /Not sorted/u.test(one)),
            both.join(' | '),
          );
          assert.ok(bill);
          // Voided, it stands with the suppliers again, in the month of the void.
          await g.done('custom_office_payment_action_void', {
            recordId: paid,
            expectedRevision: 2,
            arguments: {},
          });
          const today = new Date().toISOString().slice(0, 10);
          const report = await w.visit(
            booksReportUrl(w.app.baseUrl, REPORT, COMPANY, {
              from: today,
              through: today,
            }),
          );
          const back = cellsOf(report.html).map((cells) => cells.join(' '));
          assert.ok(
            back.includes('Suppliers and costs owed 0.00 -1,392.40 1,392.40'),
            back.join(' | '),
          );
          assert.ok(
            !back.some((one) => /Not sorted/u.test(one)),
            back.join(' | '),
          );
        },
      );
    });
  },
);
