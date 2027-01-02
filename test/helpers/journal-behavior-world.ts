/**
 * PICK-2: a journal by hand and its opposite, pressed at the gateway: as its
 * page does it today, and as the choices do it (`journal-by-hand-behavior.ts`).
 * Both end at the same record writer and the same Post.
 */
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type {
  Journal,
  JournalDoors,
} from '../../packages/postgres-provider/src/journal-by-hand-behavior.js';
import {
  turnJournalBack,
  writeJournal,
} from '../../packages/postgres-provider/src/journal-by-hand-behavior.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import type { LedgerDesk } from './config-ledger-world.js';
import { id } from './config-made-up.js';

const DRAFT = 'bookkeeping_draft';
const field = (name: string) => id(`field.${DRAFT}_${name}`);
const option = (name: string) => id(`option.${DRAFT}_${name}`);
type Values = Record<string, ImmutableJsonValue>;

/** What is typed: a box that is left out is not there. */
export interface TypedLine {
  readonly [box: string]: string | undefined;
}
export type TypedJournal = {
  readonly [box in 'kind' | 'currency' | 'day' | 'memo' | 'reverseOn']?: string;
} & { readonly lines?: readonly TypedLine[] };

/** A press that was refused, by the code alone. */
export class Refusal extends Error {}
const codeOf = (said: string) =>
  /\b(?:ledger|noBillYet|calendar|bank|fixedAsset)\.\w+/u.exec(said)?.[0] ??
  said.split(':')[0]!;
const refused = (error: unknown): never => {
  const { code, message, cause } = error as Error & { code?: string };
  throw new Refusal(
    codeOf(
      `${String(code)}: ${message} ${cause instanceof Error ? cause.message : ''}`,
    ),
  );
};
/** What came of it: “went”, or the code it was refused by. */
export const outcomeOf = (work: Promise<unknown>): Promise<string> =>
  work.then(
    () => 'went',
    (error: unknown) => {
      if (error instanceof Refusal) return error.message;
      const { code } = error as { code?: unknown };
      if ((error as Error).name === 'BehaviorRefusal') return String(code);
      throw error;
    },
  );

export function journalDesk(desk: LedgerDesk, design: Row) {
  const { driver, at, books } = desk;
  const press = async (act: string, input: Values) => {
    const said = await driver.invoke(
      driver.owner(),
      id(`operation.${act}`),
      input as never,
      false,
    );
    if (said !== 'succeeded') throw new Refusal(codeOf(said));
  };
  const revisionOf = async (recordId: string) =>
    (await at.world.read(DRAFT, recordId)).revision;
  const filled = (values: Readonly<Record<string, string | undefined>>) =>
    Object.fromEntries(
      Object.entries(values).filter(([, one]) => one !== undefined),
    ) as Values;

  /** As its page saves and posts it: the journal, each line, ready, Post. */
  const save = async (recordId: string, typed: TypedJournal) => {
    await press(`${DRAFT}_create`, {
      ...{ recordId, legalEntityId: COMPANY, relations: {} },
      values: filled({
        [field('kind')]: typed.kind && option(`kind_${typed.kind}`),
        [field('currency')]: typed.currency,
        [field('date')]: typed.day,
        [field('memo')]: typed.memo,
        [field('reverse_on')]: typed.reverseOn,
      }),
    });
    for (const line of typed.lines ?? []) {
      const { number, account, side, amount, ...bookedFor } = line;
      await press(`${DRAFT}_line_create`, {
        ...{ recordId: randomUUID(), legalEntityId: COMPANY },
        values: filled({
          [field('line_number')]: number,
          [field('line_account_code')]: account,
          [field('line_side')]: side && option(`line_side_${side}`),
          [field('line_amount')]: amount,
        }),
        relations: filled({
          [id(`relation.${DRAFT}_line_draft`)]: recordId,
          ...bookedFor,
        }),
      });
    }
    await press(`${DRAFT}_ready`, {
      recordId,
      expectedRevision: await revisionOf(recordId),
    });
    // In another money the yes is to its rate, which its page reads out first.
    const worth = await driver
      .owner()((view) =>
        at.runtime.operationGateway.reviewWorth(
          view,
          id(`operation.${DRAFT}_post`),
          recordId,
          COMPANY,
        ),
      )
      .catch(refused);
    await press(
      `${DRAFT}_post`,
      (worth?.input as Values | undefined) ?? {
        recordId,
        expectedRevision: await revisionOf(recordId),
      },
    );
  };
  /** The button “Turn back this journal”, on the day that was typed. */
  const onADay = async (recordId: string, day: string | undefined) => {
    const [plan] = await books.trusted([
      'SELECT digest FROM north_star_internal.ledger_turn_back_plan($1,$2,$3,$4::date)',
      [COMPANY, id(`entity.${DRAFT}`), recordId, day ?? '2026-06-02'],
    ]);
    const input = {
      ...{ recordId, expectedRevision: await revisionOf(recordId) },
      // A day that nobody typed arrives as nothing.
      arguments: {
        reversalDigest: String(plan?.digest ?? '0'.repeat(64)),
        reverseOn: day ?? '',
      },
    };
    const { operationGateway, operationMediation } = at.runtime;
    const post = id(`operation.${DRAFT}_post`);
    await driver
      .owner()((view) =>
        operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            ...{ operationId: post, input, idempotencyKey: randomUUID() },
            confirmationGrant: operationMediation.issueTurnBackGrant(
              view as never,
              post,
              input,
            ),
          },
          operationMediation.issueInvocation(view, 'UI', COMPANY),
        ),
      )
      .catch(refused);
  };
  /** The reversal that the journal names itself, put in the books by a person. */
  const onItsNamedDay = async (recordId: string) =>
    press(`${DRAFT}_post`, {
      recordId,
      expectedRevision: await revisionOf(recordId),
    });
  const read: JournalDoors<void>['read'] = (sql, values) =>
    books.trusted([sql, values]);
  return {
    read,
    today: {
      /** The place of a line is given by its page, unless a test leaves it out. */
      post: (recordId: string, { lines, ...typed }: TypedJournal) =>
        save(recordId, {
          // Its page stands on the one kind that it offers.
          kind: 'manual',
          ...typed,
          ...(lines && {
            lines: lines.map((line, n) => ({ number: String(n + 1), ...line })),
          }),
        }),
      ...{ onADay, onItsNamedDay },
    },
    blocks: {
      post: (recordId: string, given: TypedJournal) =>
        writeJournal<void>(
          {
            read,
            post: ({ memo, reverseOn, lines, ...journal }: Journal) =>
              save(recordId, {
                ...journal,
                ...(memo === null ? {} : { memo }),
                ...(reverseOn === null ? {} : { reverseOn }),
                lines: lines.map(({ bookedFor, ...line }) => ({
                  ...line,
                  ...bookedFor,
                })),
              } as TypedJournal),
          },
          design,
          { company: COMPANY, given },
        ),
      back: (recordId: string, given: { readonly day?: string }) =>
        turnJournalBack<void>(
          { read, onADay, onItsNamedDay },
          { company: COMPANY, journal: recordId, given },
        ),
    },
    /** What was saved of the journal itself, and of its lines in their order. */
    saved: async (recordId: string) => {
      const column = (name: string) =>
        `l.${physicalNameFor('column', field(`line_${name}`))}`;
      return [
        (await at.world.read(DRAFT, recordId)).values,
        ...(await books.trusted([
          `SELECT ${column('number')}::text AS number, ${column('account_code')} AS account, ${column('side')}::text AS side,
                  ${column('amount')}::text AS amount
             FROM north_star_module.${physicalNameFor('table', id(`entity.${DRAFT}_line`))} l
            WHERE l.${physicalNameFor('column', `${id(`relation.${DRAFT}_line_draft`)}/target-record-id`)} = $1 ORDER BY 1, 2`,
          [recordId],
        ])),
      ];
    },
    /** Every row of the books that came of it: whole rows, without the numbers
     * and moments that no two entries share. */
    async wrote(recordId: string): Promise<readonly Row[]> {
      return books.trusted([
        `WITH own AS (SELECT x.entry_id FROM platform.ledger_entries x WHERE x.record_id = $1),
              all_of AS (SELECT x.* FROM platform.ledger_entries x
                WHERE x.entry_id IN (SELECT entry_id FROM own) OR x.reverses_entry_id IN (SELECT entry_id FROM own))
         SELECT to_jsonb(x) - ARRAY['entry_id','record_id','recorded_at','entry_number','entry_ordinal','operation_receipt_id',
                  'inputs_digest','reverses_entry_id','follows_entry','written_xact'] AS entry,
                x.reverses_entry_id IS NOT NULL AS opposite, x.inputs_digest IS NULL AS undigested,
                (SELECT jsonb_agg(to_jsonb(l) - 'entry_id' || jsonb_build_object('account', a.account_code)
                    ORDER BY l.line_number) FROM platform.ledger_lines l
                  JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
                 WHERE l.entry_id = x.entry_id) AS lines,
                (SELECT jsonb_agg(to_jsonb(r) - ARRAY['original_entry_id','reversal_entry_id','last_error_at','retry_after'])
                   FROM platform.ledger_scheduled_reversals r WHERE r.original_entry_id = x.entry_id) AS named
           FROM all_of x ORDER BY x.entry_number`,
        [recordId],
      ]);
    },
  };
}
