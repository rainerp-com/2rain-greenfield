/**
 * REPEAT-BILL-1 behind the catalogue (TICK-ACT-1): "Prepare what is due" is what
 * the daily run does, pressed by a person and under that person's own rights. It
 * goes through the records in the order of their IDs for a bounded time, and the
 * same yes goes on from there. The same press twice drafts nothing twice: each
 * record's Generate charges looks at what is charged already, under its lock.
 */
import type { Pool } from 'pg';

import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { preparedBills, preparedRules } from './prepared-bills.js';
import { readRecordLabels, UNTITLED_RECORD } from './record-labels.js';
import type { StepEngine, StepThing } from './step-engines.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';

/** How long one part goes on before the page tells how far it came. */
const PART_MS = 15_000;
const records = (n: number) => `${String(n)} ${n === 1 ? 'record' : 'records'}`;
const counted = (value: string | undefined) =>
  /^\d{1,9}$/u.test(value ?? '') ? Number(value) : 0;

/** How it ended. It never says that nothing was due when something was refused. */
export const preparedWords = (prepared: number, refused: number): string =>
  prepared
    ? `Drafts were prepared for ${records(prepared)}.${refused ? ` ${records(refused)} could not be prepared.` : ''}`
    : refused
      ? `Nothing was prepared. ${records(refused)} could not be prepared.`
      : 'Nothing was due that is not billed already.';

export function prepareDueEngine(
  pool: Pool,
  queryGateway: SemanticQueryGateway,
  operations: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >,
  mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation' | 'issueOrdinaryGrant'
  >,
): StepEngine {
  type OperationView = Parameters<typeof operations.invoke>[0];
  const bills = preparedBills(pool, queryGateway);
  /** The presses of this invoice type that this person may make here. */
  const pressesOf = async (
    view: RequestRuntimeView,
    { entityId, company }: StepThing,
  ) => {
    const own: string[] = [];
    for (const generate of entityId && company
      ? bills.generatesFor(view, entityId)
      : [])
      if (
        (await operations.previewTaskEligibility(
          view as OperationView,
          [generate],
          company,
        )) === 'eligible'
      )
        own.push(generate);
    return own;
  };
  return Object.freeze({
    kind: 'prepareDue',
    may: async (view: RequestRuntimeView, thing: StepThing) =>
      (await pressesOf(view, thing)).length > 0,
    soFar: (carry: Readonly<Record<string, string>>) => {
      const prepared = counted(carry.prepared);
      return prepared ? [`Drafts were prepared for ${records(prepared)}.`] : [];
    },
    async read(
      view: RequestRuntimeView,
      thing: StepThing,
    ): ReturnType<StepEngine['read']> {
      const presses = await pressesOf(view, thing);
      const company = thing.company!;
      if (!presses.length) return { kind: 'refused', reason: 'notAllowed' };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'follows',
            sentences: [
              'Every period that is due and not billed yet gets a draft invoice of its own. Nothing is issued or sent: a person checks each draft.',
              'With many records it takes a while. After your press the page goes on by itself, a part at a time; leave it to stop. What was prepared stays.',
            ],
          },
        ],
        agreed: { entityId: thing.entityId, company, presses },
        locks: null,
        run: async ({ requestKey, carry }) => {
          const [at, after] = [counted(carry?.at), carry?.after ?? ''];
          if (carry && (at >= presses.length || !WHOLE_ID.test(after)))
            return { kind: 'refused', reason: 'changed' };
          const began = performance.now();
          let prepared = counted(carry?.prepared);
          let refused = counted(carry?.refused);
          const left: string[] = [];
          for (const [k, generate] of presses.entries()) {
            if (k < at) continue;
            const { entityId } = preparedRules(view, generate);
            const notPrepared = async (recordId: string, why: string) => {
              refused += 1;
              const name = (
                await readRecordLabels(
                  queryGateway,
                  view as never,
                  entityId,
                  [recordId],
                  company,
                )
              ).get(recordId);
              left.push(
                `${name && name !== UNTITLED_RECORD ? name : 'A record without a name'}: not prepared. ${why}`,
              );
            };
            let from = k === at && carry ? after : null;
            for (;;) {
              const page = await bills.due(view, generate, company, from);
              for (const due of page.due) {
                const ready = await bills.input(view, generate, company, due);
                if ('nothing' in ready) continue;
                if ('refused' in ready) {
                  await notPrepared(due.recordId, ready.refused);
                  continue;
                }
                const pressed = await bills.pressed(() =>
                  operations.invoke(
                    view as OperationView,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: generate,
                      input: ready.input,
                      idempotencyKey: openedRecordKey(
                        requestKey,
                        `prepared ${due.recordId}`,
                      ),
                      confirmationGrant: mediation.issueOrdinaryGrant(
                        view as OperationView,
                        generate,
                        ready.input as ImmutableJsonValue,
                      ),
                    },
                    mediation.issueInvocation(
                      view as OperationView,
                      'UI',
                      company,
                    ),
                  ),
                );
                if ('refused' in pressed)
                  await notPrepared(due.recordId, pressed.refused);
                else if (pressed.done.outcome === 'succeeded') prepared += 1;
                else
                  await notPrepared(
                    due.recordId,
                    'You may not generate its charges.',
                  );
              }
              from = page.next;
              if (from === null) break;
              if (performance.now() - began >= PART_MS)
                return {
                  kind: 'done',
                  says: [
                    `Drafts were prepared for ${records(prepared)} so far.`,
                  ],
                  left,
                  carry: {
                    at: String(k),
                    after: from,
                    prepared: String(prepared),
                    refused: String(refused),
                  },
                };
            }
          }
          return {
            kind: 'done',
            says: [preparedWords(prepared, refused)],
            left,
          };
        },
      };
    },
  });
}
