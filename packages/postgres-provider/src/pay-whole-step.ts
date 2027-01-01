/**
 * STANDING-YES-1: one open document is paid whole, on its own page: the engine of the
 * entry `payWhole`. It is `settle-rows.ts` for one row and adds nothing to it: one
 * payment is made, issued into the books and used on the document, each by the
 * operation its own button runs, all in one transaction or nothing.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import { MOVE_APPROVAL_REQUIRED } from '../../canonical-model/src/move-approval.js';
import {
  TickRefusal,
  TickRowsLeft,
  TickStopped,
  type TickResult,
} from '../../runtime/src/tick-engine.js';
import { booksRefused } from './books-refused.js';
import { storageOf } from './charge-so-far.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  commitConfirmedSteps,
  insideWhole,
  rehearseConfirmedSteps,
  withRecordRead,
} from './record-writer-transaction.js';
import {
  cashChoices,
  readOpenRows,
  SETTLE_ACCOUNT,
  SETTLE_DATE,
  type settling,
  type Shape,
} from './settle-rows.js';
import type {
  FormReceipts,
  StepDone,
  StepEngine,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { leftOf } from './write-off-step.js';

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const PART = 'settled';
/** What the steps behind it refuse, in the words of this act. */
const whyNot = (error: unknown): StepRefused => {
  const why = error instanceof TickStopped ? error.cause : error;
  if (why instanceof TickRowsLeft) return refused('changed');
  if (why instanceof TickRefusal) return refused('refused', why.message);
  if ((why as { readonly code?: unknown }).code === MOVE_APPROVAL_REQUIRED)
    return refused('needsApproval');
  // What the company itself wrote: why this may not be issued now.
  const { sentence } = (why ?? {}) as { readonly sentence?: unknown };
  if (typeof sentence === 'string' && sentence)
    return refused('refused', sentence);
  const message = why instanceof Error ? why.message : '';
  if (message.startsWith('ledger.ambiguousRole')) return refused('account');
  if (
    /^openItem\.(?:targetNotOpen|exceedsBalance|recordChanged)/u.test(message)
  )
    return refused('changed');
  const books = booksRefused(why);
  if (books) return refused('refused', books);
  throw error;
};

export function payWholeEngine(options: {
  readonly pool: Pool;
  readonly settles: ReturnType<typeof settling>;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
  readonly receipts: FormReceipts;
}): StepEngine {
  const { pool, settles } = options;
  /** The payment that this release makes for such a document. */
  const actionOf = async (
    view: RequestRuntimeView,
    entityId: string | null,
  ): Promise<{ shape: Shape; apply: string } | null> => {
    if (entityId === null) return null;
    const uses = parsePinnedOperationCatalog(view.projections.operation.payload)
      .flatMap((one) =>
        one.lifecycle === 'active' &&
        'openItem' in one &&
        one.openItem?.bindingVersion === 'openItem.apply/v1' &&
        one.openItem.target.entityId === entityId
          ? [one.operationId]
          : [],
      )
      .sort();
    for (const operationId of uses) {
      const shape = await settles.shapeOf(view, {
        on: [{ entityId, operationId }],
      });
      if (shape) return { shape, apply: operationId };
    }
    return null;
  };
  const reading = async <T>(
    view: RequestRuntimeView,
    read: (client: Parameters<typeof cashChoices>[0]) => Promise<T>,
  ) =>
    // Inside a list of steps it sees what that list did.
    withRecordRead(pool, trustedContextForRequestRuntimeView(view), read);
  /** The document with something left of it, and today at its company. */
  const standing = async (
    view: RequestRuntimeView,
    { opens }: Shape,
    { company, entityId, recordId }: StepThing,
  ) => {
    const target = await storageOf(pool, view);
    return reading(view, (client) =>
      withModuleRuntimeRole(client, async () => ({
        row: (
          await readOpenRows(
            client,
            target,
            opens,
            company!,
            [{ entityId: entityId!, recordId: recordId! }],
            true,
          )
        )[0],
        today: (
          await readCompanyCivilDays(client, company!, new Date(), [0])
        ).get(0)!.day,
      })),
    );
  };
  const doneAs = (
    { pays }: Shape,
    company: string | null,
    key: string,
  ): StepDone => ({
    kind: 'done',
    says: ['Its payment is booked, and nothing is left to pay of it.'],
    made: [
      {
        entityId: pays.entityId,
        recordId: openedRecordKey(key, `${PART} record`),
        ...(company && { company }),
        label: 'The payment',
      },
    ],
  });

  return Object.freeze({
    kind: 'payWhole',
    may: async (view: RequestRuntimeView, thing: StepThing) => {
      const found = await actionOf(view, thing.entityId);
      if (!found || !thing.company) return false;
      const { apply, shape } = found;
      for (const operationId of [shape.create, shape.issue, apply])
        if (
          (await options.operationGateway.previewTaskEligibility(
            view as never,
            [operationId],
            thing.company,
          )) !== 'eligible'
        )
          return false;
      return settles.mayReadAll(view, thing.company, shape);
    },
    there: async (view: RequestRuntimeView, thing: StepThing) => {
      const found = await actionOf(view, thing.entityId);
      if (!found || !thing.company || !thing.recordId) return null;
      return (await standing(view, found.shape, thing)).row ? {} : null;
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ) => {
      const found = await actionOf(view, thing.entityId);
      return found &&
        (await options.receipts(
          view,
          [found.apply],
          openedRecordKey(requestKey, `${PART} apply ${thing.entityId!}`),
        ))
        ? doneAs(found.shape, thing.company, requestKey)
        : null;
    },
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
      { account = '', day = '' }: Readonly<Record<string, string>>,
      { filled, requestKey: given }: Parameters<StepEngine['read']>[3],
    ): ReturnType<StepEngine['read']> {
      const found = await actionOf(view, thing.entityId);
      const { company, entityId, recordId } = thing;
      if (!found || !company || !entityId || !recordId)
        return refused('unavailable');
      const { apply, shape } = found;
      const { row, today } = await standing(view, shape, thing);
      if (!row) return refused('notOpen');
      const accounts = await reading(view, (client) =>
        cashChoices(client, view, shape, company),
      );
      const left = leftOf(row, shape.pays.scale);
      if (!filled || !day)
        return {
          kind: 'ask',
          parts: [],
          starts: {
            day: today,
            ...(accounts.length === 1 && { account: accounts[0]!.accountId }),
          },
          choices: {
            account: accounts.map(({ accountId, code, label }) => ({
              id: accountId,
              label: `${code} ${label}`,
            })),
          },
          hints: [`${row.currency} ${left} is left to pay.`],
          problem: null,
        };
      if (day > today)
        return refused(
          'day',
          `Today is ${today}. Name that day or an earlier one.`,
        );
      const chosen = accounts.find(({ accountId }) => accountId === account);
      if (account && !chosen) return refused('account');
      const context = trustedContextForRequestRuntimeView(view);
      const press = async (key: string): Promise<TickResult> =>
        (
          await settles.run(
            {
              view,
              company,
              key,
              action: {
                on: [{ entityId, operationId: apply }],
                operationId: apply,
                button: 'Payment',
              } as never,
              rows: [
                { entityId, recordId, revision: row.revision, answers: {} },
              ],
              answers: {
                once: {
                  [SETTLE_DATE]: day,
                  ...(account && { [SETTLE_ACCOUNT]: account }),
                },
              },
            },
            () => PART,
          )
        )[0]!;
      // In a list of confirmed steps nothing can be tried and undone: there it is done
      // once, now, under the key it has, and what follows ends all of it or keeps it.
      const whole = given !== undefined && insideWhole(pool, context);
      const key = whole ? given : randomUUID();
      let read: TickResult;
      try {
        read = await rehearseConfirmedSteps(pool, context, key, () =>
          press(key),
        );
      } catch (error) {
        // Nothing can be asked after it there: the whole list ends with it.
        if (whole) throw error;
        return whyNot(error);
      }
      const figures = ({ columns, read: said, rows, summary }: TickResult) => ({
        summary,
        columns: columns.map(String),
        rows: rows.map((cells) => cells.map(String)),
        ...(said && { said }),
      });
      const agreed = {
        row: { ...row },
        day,
        account: chosen ? [chosen.accountId, chosen.code, chosen.label] : null,
        ...figures(read),
      };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              { label: 'On', value: day },
              ...(chosen
                ? [
                    {
                      label: 'It leaves',
                      value: `${chosen.code} ${chosen.label}`,
                    },
                  ]
                : []),
            ],
          },
          {
            kind: 'totals',
            rows: [{ label: 'Paid', amount: left, currency: row.currency }],
          },
          {
            kind: 'table',
            title: 'What is posted',
            columns: agreed.columns.map((label) => ({ label })),
            rows: agreed.rows,
          },
          {
            kind: 'follows',
            sentences: [
              ...(read.warned ?? []),
              ...read.said,
              'One payment is made, issued and used on this document, and nothing is left to pay of it.',
              'No bank is told: make the payment at your bank yourself.',
            ],
          },
        ],
        agreed,
        ...(read.warned?.length && { warnings: read.warned }),
        money: { currency: row.currency, total: left },
        revision: row.revision,
        locks: null,
        run: async ({ requestKey }) => {
          if (whole && requestKey === key)
            return doneAs(shape, company, requestKey);
          try {
            await commitConfirmedSteps(pool, context, requestKey, async () => {
              const now = figures(await press(requestKey));
              if (JSON.stringify(now) !== JSON.stringify(figures(read)))
                throw new TickRowsLeft([recordId]);
            });
          } catch (error) {
            return whyNot(error);
          }
          return doneAs(shape, company, requestKey);
        },
      };
    },
  } satisfies StepEngine);
}
