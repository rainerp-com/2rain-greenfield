/**
 * BANK-RULES-1: what a thing that a row is does when something is made of it.
 * `row-make.ts` makes the record and knows no thing by name; a thing that has to
 * be told (a line of the bank is matched with what was posted) registers its half
 * here, by its own name. A thing without one is only kept as made.
 */
import type { Pool, PoolClient } from 'pg';

import { BANK_LINE_THING } from '../../canonical-model/src/standing-open-sources.js';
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
import { withRecordWrite } from './record-writer-transaction.js';

/** What was made of the row, or is about to be. */
export interface RowMade {
  readonly entityId: string;
  readonly recordId: string;
}
/** A refusal of a host, as the engine's own refusals are said. */
export class RowRefusal extends Error {
  override readonly name = 'RowRefusal';
  constructor(
    readonly reason: string,
    readonly sentence?: string,
  ) {
    super(sentence ?? reason);
  }
}
export interface RowHost {
  readonly thing: string;
  /** Beside the rights of what is made: whether this person may do it here. */
  may(view: RequestRuntimeView, company: string): Promise<boolean>;
  /** Takes what the thing holds, first of all in the transaction, and refuses a
   * row that is gone, or done where it is to be booked. */
  hold(
    view: RequestRuntimeView,
    company: string,
    key: string,
    books: boolean,
  ): Promise<void>;
  /** Ties the row to what was posted: the books have the row by it. */
  tie(
    view: RequestRuntimeView,
    company: string,
    key: string,
    made: RowMade,
    requestKey: string,
  ): Promise<void>;
  /** Lets it go again, before what was made is taken back. */
  untie(
    view: RequestRuntimeView,
    company: string,
    key: string,
    made: RowMade,
    requestKey: string,
  ): Promise<void>;
}

interface Held {
  readonly refused?: string;
  readonly company: number;
  readonly left: string;
  readonly amount: string;
  readonly finished: boolean;
  readonly entries: readonly {
    readonly entryId: string;
    readonly lineNumber: number;
    readonly left: string;
  }[];
  readonly matchSet: string | null;
}

/** A line of a statement: booked only as a part of its match (BANK-MATCH-1). */
export function bankLineHost(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
}): RowHost {
  const { pool, operationGateway, mediation } = options;
  type Held_ = Parameters<typeof operationGateway.invoke>[0];
  const matchOf = (view: RequestRuntimeView): string | null =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'registeredCapabilityEffect' &&
        effect.capability.targetId === 'northstar.ledger:capability.bank_match',
    )?.operationId ?? null;
  const NOBODY: RowMade = {
    entityId: 'none',
    recordId: '00000000-0000-0000-0000-000000000000',
  };
  const held = async (
    view: RequestRuntimeView,
    company: string,
    key: string,
    { entityId, recordId }: RowMade = NOBODY,
    books = true,
  ): Promise<Held> => {
    const { rows } = await withRecordWrite(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client: PoolClient) =>
        client.query<{ held: Held | null }>(
          'SELECT platform.bank_row_hold($1,$2,$3,$4,$5,$6) AS held',
          [
            company,
            view.release.releaseId,
            view.pointer.fence,
            key,
            entityId,
            recordId,
          ],
        ),
    );
    const found = rows[0]!.held;
    if (!found) throw new RowRefusal('notAllowed');
    if (found.refused) throw new RowRefusal('notFound');
    if (books && found.finished)
      throw new RowRefusal(
        'refused',
        'This statement is finished. Reopen it first. Nothing was changed.',
      );
    return found;
  };
  const match = async (
    view: RequestRuntimeView,
    company: string,
    revision: number,
    args: Readonly<Record<string, unknown>>,
    requestKey: string,
  ) => {
    const operationId = matchOf(view);
    if (!operationId) throw new RowRefusal('unavailable');
    const input = {
      recordId: company,
      expectedRevision: revision,
      arguments: args,
    } as never;
    const done = await operationGateway.invoke(
      view as Held_,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: requestKey,
        confirmationGrant: mediation.issueConfirmationGrant(
          view as Held_,
          operationId,
          input,
        ),
      },
      mediation.issueInvocation(view as Held_, 'UI', company),
    );
    if (done.outcome !== 'succeeded') throw new RowRefusal('unavailable');
  };
  return Object.freeze({
    thing: BANK_LINE_THING,
    may: async (view: RequestRuntimeView, company: string) => {
      const operationId = matchOf(view);
      return (
        operationId !== null &&
        (await operationGateway.previewTaskEligibility(
          view as Held_,
          [operationId],
          company,
        )) === 'eligible'
      );
    },
    hold: async (view, company, key, books) => {
      const { left, amount } = await held(view, company, key, NOBODY, books);
      if (books && left !== amount)
        throw new RowRefusal(
          'refused',
          'This line is matched already. Nothing was done.',
        );
    },
    tie: async (view, company, key, made, requestKey) => {
      const {
        company: revision,
        left,
        entries,
      } = await held(view, company, key, made);
      // It is in the books, so the line would be booked a second time.
      if (!entries.length)
        throw new RowRefusal(
          'refused',
          'What is made does not touch the account of the line in its currency. Look at the rule in Customize. Nothing was done.',
        );
      const [entry, more] = entries;
      if (more || entry!.left !== left)
        throw new RowRefusal(
          'refused',
          'What is made does not come to the amount of the line on its own account. Nothing was done.',
        );
      await match(
        view,
        company,
        revision,
        {
          act: 'match',
          parts: [
            {
              lineId: key,
              entryId: entry!.entryId,
              lineNumber: entry!.lineNumber,
              amount: Number(left),
            },
          ],
        },
        requestKey,
      );
    },
    untie: async (view, company, key, made, requestKey) => {
      const { company: revision, matchSet } = await held(
        view,
        company,
        key,
        made,
      );
      if (matchSet)
        await match(
          view,
          company,
          revision,
          { act: 'undo', matchSet },
          requestKey,
        );
    },
  } satisfies RowHost);
}
