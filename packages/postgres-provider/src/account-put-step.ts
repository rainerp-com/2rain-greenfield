/**
 * BOOKS-IN-1: one account of a company for each row of a list, behind the catalogue
 * (`putAccounts`), through the ledger's own Put account and under its right. An
 * account cannot be deleted: taking a list back switches off those that nothing
 * rests on, and names the others. Nothing here knows a page or a file.
 */
import type { Pool } from 'pg';

import { accountKindLabel } from '../../canonical-model/src/account-kinds.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { booksRefused } from './books-refused.js';
import { refusedAs } from './journal-post-step.js';
import { getOf } from './line-stock-position-read.js';
import {
  withRecordRead,
  withRecordWrite,
} from './record-writer-transaction.js';
import { cleanWords, foldedKey } from './row-matches.js';
import type { StepEngine, StepRefused, StepThing } from './step-engines.js';

interface Account {
  readonly code: string;
  readonly label: string;
  readonly kind: string;
  readonly active: boolean;
  readonly rests: boolean;
}
const ENGINE = 'northstar.ledger:capability.ledger_account_put';
const NOT_ALLOWED: StepRefused = { kind: 'refused', reason: 'notAllowed' };
const called = ({ code, label, kind }: Omit<Account, 'active' | 'rests'>) =>
  `${code} “${label}”, ${accountKindLabel(kind)}`;

export function putAccountEngine(options: {
  readonly pool: Pool;
  readonly operationGateway: SemanticOperationGateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
}): StepEngine {
  const { pool, operationGateway, mediation, queryGateway } = options;
  type View = Parameters<typeof operationGateway.invoke>[0];
  const putOf = (view: RequestRuntimeView) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      ({ effect, lifecycle }) =>
        lifecycle === 'active' &&
        effect.kind === 'registeredCapabilityEffect' &&
        effect.capability.targetId === ENGINE,
    )?.operationId;
  const accountOf = async (
    view: RequestRuntimeView,
    { company }: StepThing,
    code: string,
  ) => {
    const { told } = (
      await withRecordRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: readonly Account[] | null }>(
            'SELECT platform.ledger_account_rests($1,$2) AS told',
            [company, [code]],
          ),
      )
    ).rows[0]!;
    return told && { now: told[0] };
  };
  /** Whether a setting names it without a key, as a repeating journal does: the
   * ledger's own answer, which every way back of an account asks. */
  const named = async (
    view: RequestRuntimeView,
    { company }: StepThing,
    code: string,
  ) =>
    (
      await withRecordWrite(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ used: string | null }>(
            'SELECT platform.ledger_account_used($1,$2) AS used',
            [company, code],
          ),
      )
    ).rows[0]!.used !== null;
  /** The version of the company, which the operation names. */
  const versionOf = async (
    view: RequestRuntimeView,
    { entityId, company }: StepThing,
  ) => {
    const queryId = getOf(entityId!);
    const scope = registeredQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    const { records } = await queryGateway.invoke(view as never, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId: company,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company!],
        }),
      },
    });
    return records[0]?.revision;
  };
  const press = async (
    view: RequestRuntimeView,
    thing: StepThing,
    operationId: string,
    was: Account | undefined,
    becomes: Omit<Account, 'rests'>,
    requestKey: string,
  ) => {
    const revision = await versionOf(view, thing);
    if (revision === undefined) return NOT_ALLOWED;
    const input = {
      recordId: thing.company!,
      expectedRevision: revision,
      arguments: {
        code: becomes.code,
        kind: becomes.kind,
        label: becomes.label,
        active: becomes.active ? 'yes' : 'no',
        ...(was && {
          expectedLabel: was.label,
          expectedActive: was.active ? 'yes' : 'no',
        }),
      },
    };
    try {
      const done = await operationGateway.invoke(
        view as View,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: requestKey,
          // The person's one yes covers what `agreed` holds.
          confirmationGrant: mediation.issueConfirmationGrant(
            view as View,
            operationId,
            input,
          ),
        },
        mediation.issueInvocation(view as View, 'UI', thing.company),
      );
      return done.outcome === 'succeeded'
        ? { kind: 'done' as const, says: [], revision }
        : ({ kind: 'refused', reason: 'unavailable' } as const);
    } catch (error) {
      if (error instanceof Error && error.message === 'ledger.unavailable')
        return NOT_ALLOWED;
      const books = booksRefused(error);
      if (books) return refusedAs('refused', books);
      throw error;
    }
  };

  return Object.freeze({
    kind: 'putAccounts',
    async may(view, thing) {
      const put = putOf(view);
      return (
        put !== undefined &&
        (await operationGateway.previewTaskEligibility(
          view as View,
          [put],
          thing.company,
        )) === 'eligible'
      );
    },
    async read(view, thing, answers, { filled }) {
      const put = putOf(view);
      if (!put || !thing.company || !thing.entityId)
        return { kind: 'refused', reason: 'unavailable' };
      const [code, name] = [answers.code, answers.name].map((one) =>
        cleanWords(one ?? ''),
      ) as [string, string];
      const kind = answers.kind ?? '';
      const back = answers.way === 'back';
      if (!filled && !back)
        return {
          kind: 'ask',
          parts: [
            {
              kind: 'follows',
              sentences: [
                'Each row adds one account. An account that is here already with the same name and kind is not added again; with another name or kind its row is refused and both are shown.',
                'The kind of an account is fixed for its whole life, so read it before you say yes. Money that customers paid ahead, credits and money paid ahead to suppliers are written by payments only: where the old books hold a balance on them, give it an account of the kind Other current debts, or Other current assets, here.',
                'An account cannot be deleted. Taking the list back switches off those that nothing rests on.',
              ],
            },
          ],
          starts: {},
          problem: null,
        };
      if (!code) return { kind: 'refused', reason: 'unavailable' };
      const found = await accountOf(view, thing, code);
      if (!found) return NOT_ALLOWED;
      const { now } = found;
      if (back) {
        if (!now?.active)
          return refusedAs(
            'already',
            `Account ${code} is switched off already.`,
          );
        if (now.rests || (await named(view, thing, code)))
          return refusedAs(
            'refused',
            `Account ${called(now)} was used, or a setting names it. It stays as it is.`,
          );
      } else if (now) {
        const same =
          foldedKey(now.label) === foldedKey(name) && now.kind === kind;
        if (!same)
          return refusedAs(
            'refused',
            `${called(now)}, is here already, and the list says ${called({ code, label: name, kind })}. ${now.kind === kind ? 'Correct the name in one of the two' : 'The kind of an account is fixed: give the one of the list another number'}.`,
          );
        if (now.active)
          return refusedAs(
            'already',
            `Account ${called(now)} is here already.`,
          );
      } else if (!name || !kind)
        return { kind: 'refused', reason: 'unavailable' };
      const becomes = back
        ? { ...now!, active: false }
        : { code, label: now?.label ?? name, kind, active: true };
      return {
        kind: 'review',
        parts:
          !back && now
            ? [
                {
                  kind: 'follows',
                  sentences: [
                    'Some of these accounts are here and switched off: they are switched on again.',
                  ],
                },
              ]
            : [],
        agreed: { becomes, was: now ? { ...now } : null },
        locks: null,
        run: ({ requestKey }) =>
          press(view, thing, put, now, becomes, requestKey),
      };
    },
  } satisfies StepEngine);
}
