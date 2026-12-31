/**
 * OUTSIDE-1-A4: whether the words of an action are agreed to for a record, and
 * the entry of the change document that keeps a yes. Who agreed and when are
 * the document's own; it is written in the action's own transaction and nothing
 * can change it (0006). The digest is that of the signature papers.
 */
import type { PoolClient } from 'pg';

import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
} from '../../canonical-model/src/move-condition.js';
import {
  agreedEntry,
  WORDS_READ,
  wordsKept,
  wordsOf,
  wordsReadOf,
} from '../../canonical-model/src/words-agreed.js';
import type { SemanticOperationExecutionRequest } from '../../runtime/src/semantic-operation-gateway.js';
import {
  tells,
  type Asked,
  type FactAnswer,
  type FactSubject,
} from './record-facts.js';
import { asRuntime } from './record-holds.js';
import { consentDigest } from './signature-receipt.js';

type WordsAgreed = Extract<CompiledMoveCondition, { kind: 'wordsAgreed' }>;

/** What this press agrees to. Only the page shows the words to a person, so
 * whatever comes by another way (a workflow, the assistant, an import, an app)
 * agrees to nothing, whatever it says. */
export const wordsReadBy = ({
  channel,
  input,
}: Pick<
  SemanticOperationExecutionRequest,
  'channel' | 'input'
>): readonly string[] =>
  channel === 'UI' && typeof input === 'object' && input !== null
    ? wordsReadOf((input as Record<string, unknown>)[WORDS_READ])
    : [];

type Press = Pick<
  SemanticOperationExecutionRequest,
  'channel' | 'input' | 'definition'
>;
/** The same, and whether some of it are words this action does not hold any
 * more: another version was ticked. */
export function wordsOfPress(
  request: Press,
): Pick<FactSubject, 'wordsRead' | 'olderRead'> {
  const wordsRead = wordsReadBy(request);
  if (!wordsRead.length) return {};
  const now = wordsOf(request.definition.effect).map(({ consent }) =>
    consentDigest(consent),
  );
  return { wordsRead, olderRead: wordsRead.some((one) => !now.includes(one)) };
}

/** The company a yes is kept for: none where the type has none, whatever
 * company the person works in. */
export const companyOfYes = (
  storage: {
    readonly entities: readonly {
      readonly entityId: string;
      readonly legalEntity?: unknown;
    }[];
  },
  entityId: string,
  company: string | null,
): string | null =>
  storage.entities.find((one) => one.entityId === entityId)?.legalEntity
    ? company
    : null;

/** The entries this press adds to its change document: each text of the action
 * that was ticked, as the release holds it now, for the company of the record.
 * A digest of other words, such as those of a design that changed meanwhile,
 * adds nothing. */
export function agreedNow(
  request: Press,
  company: string | null,
): readonly { readonly fieldId: string; readonly kept: string }[] {
  const read = new Set(wordsReadBy(request));
  if (!read.size) return [];
  return wordsOf(request.definition.effect).flatMap(({ consent }) => {
    const digest = consentDigest(consent);
    return read.has(digest)
      ? [{ fieldId: agreedEntry(digest, company), kept: wordsKept(consent) }]
      : [];
  });
}

/** Whether somebody agreed to these very words for this record before: the one
 * of this company, for the same ID may stand in another one. */
export async function agreedBefore(
  client: PoolClient,
  {
    entityId,
    recordId,
    company,
  }: Pick<FactSubject, 'entityId' | 'recordId' | 'company'>,
  digest: string,
): Promise<boolean> {
  const { rows } = await asRuntime(client, () =>
    client.query<{ agreed: boolean }>(
      `SELECT EXISTS (
         SELECT FROM platform.trust_business_change_documents d
          WHERE d.tenant_id = current_setting('north_star.tenant_id')::uuid
            AND d.environment_id = current_setting('north_star.environment_id')::uuid
            AND d.record_type = $1 AND d.record_id = $2
            AND d.invocation_outcome = 'SUCCEEDED'
            AND d.changes @> $3::jsonb) AS agreed`,
      [
        entityId,
        recordId,
        JSON.stringify([{ fieldId: agreedEntry(digest, company) }]),
      ],
    ),
  );
  return rows[0]!.agreed;
}

/** The one answer, for the press under its lock and for whoever only looks. */
export async function wordsAgreedFact({
  client,
  storage,
  given,
  condition,
}: Asked<WordsAgreed>): Promise<FactAnswer | null> {
  const digest = consentDigest(condition.consent);
  if (
    given.wordsRead?.includes(digest) ||
    (await agreedBefore(
      client,
      {
        ...given,
        company: companyOfYes(storage, given.entityId, given.company),
      },
      digest,
    ))
  )
    return null;
  const { title } = condition.consent;
  return tells(
    given.olderRead
      ? MOVE_CONDITION_SENTENCES.wordsChanged(title)
      : MOVE_CONDITION_SENTENCES.wordsNotAgreed(given.subject, title),
    given.entityId,
  );
}
