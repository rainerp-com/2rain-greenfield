import { createHash, randomUUID } from 'node:crypto';

import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { billPressClock } from './bill-day-at-press.js';
import { lockCovers } from './bill-rules-read.js';
import { inActionList } from './record-writer-transaction.js';
import {
  BAND_TABLE_ROW_CAP,
  billableCents,
  compareDecimal,
  DOCGEN_CAPABILITY,
  DOCGEN_COLLECT_CAP,
  selectRow,
  type BandRow,
  type DocumentGenerationBillTarget,
  type DocumentGenerationDeclaration,
  type DocumentGenerationTimeLines,
} from '../../canonical-model/src/document-generation.js';
import { COVERED_SENTENCE } from '../../canonical-model/src/bill-rules.js';
import { approvableAgain } from '../../canonical-model/src/clock-stages.js';
import {
  inTaxCatalog,
  taxOfLine,
} from '../../canonical-model/src/document-tax.js';
import { nothingToCredit } from '../../canonical-model/src/let-go.js';
import { isOpenItemIssue } from '../../canonical-model/src/open-item.js';
import {
  billedSeconds,
  dayWords,
  daysWords,
  durationWords,
  rateWords,
  timeDeclarationDigest,
  TIME_ENTRIES_PER_LINE,
  timeLineText,
  timeSupplyKey,
  timeSupplyKeyPrefix,
} from '../../canonical-model/src/time-billing.js';
import {
  correctedTimeKey,
  timeCents,
  settleTime,
  type BilledTimeTerms,
} from '../../canonical-model/src/time-corrected.js';
import {
  backOf,
  chainStands,
  nowOf,
  timeBackButton,
  timeBackLines,
  timeChains,
  type TimeChain,
  type TimeSource,
} from './corrected-time-plan.js';
import { letGoLines } from './let-go.js';
import { centsText } from './return-credit-plan.js';
import { TIME_ENTRIES_READ_BINDING } from '../../canonical-model/src/time-clock.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import {
  readablePressNotes,
  readableRecordTypes,
  sayFor,
  storedPressNotes,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import { billStop } from '../../runtime/src/bill-stages.js';
import { pressStop, pressStopReads } from './billed-stands.js';
import { firstStageOf } from './first-stage.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type RegisteredCapabilityOperationExecutionRequest,
  type SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import {
  briefName,
  oneSentenceEach,
  sourceStateFieldId,
} from './docgen-bill.js';
import {
  draftedElsewhere,
  draftReads,
  draftWords,
  invoiceTypesOf,
  lockRecordDraft,
  openDraftsOf,
} from './docgen-open-drafts.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  recordSuppliedLines,
  suppliedClaims,
  suppliedLineStates,
  writeSuppliedDraft,
  type ReplacedLine,
  type SuppliedHeaderCell,
  type SuppliedHold,
  type SuppliedLine,
} from './open-item-capability-executor.js';
import { droppedWordsNotes, textLength } from './supplied-line-words.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import {
  NOTHING_WORKED,
  workedMoved,
  workedReads,
  writeWorked,
} from './worked-lines.js';
import { holdBusinessWriteFence } from './write-fence.js';

/**
 * HOURS-TO-BILL-1: one press on a record drafts the time people clocked on it
 * onto an invoice, at a selling rate, through the open-item core's supply API
 * (as Bill and Collect do), in one transaction:
 *
 * 1. the record's own lock serializes presses on its time, whichever button;
 * 2. the entries come from the Time list's own read, under the presser's own
 *    permission to see that record's time; nothing here reads a pay rate;
 * 3. every ended entry that is not on an issued invoice (and, when the owner
 *    asked for approved time, that ended before the record was approved) is
 *    rounded once, priced and grouped; the draft lines that already say
 *    exactly that stay, the others are withdrawn and drafted again;
 * 4. an entry on an issued invoice is never drafted again until that invoice
 *    is voided. One that changed or disappeared since is named;
 * 5. a draft of ANOTHER invoice type (the button billed there before) is
 *    looked up too, as Collect does: while it is live its hours stay on it
 *    and the press names it; once it or its line was removed they are billed
 *    here.
 *
 * Notes are stored with the receipt, so they name days, never a person, and
 * are shown only to somebody who may see the record's time. A refusal goes to
 * the presser alone, who may, and names people.
 */
type Entity = StorageTargetPayloadV1['entities'][number];
type TimeBill = DocumentGenerationBillTarget & {
  readonly lines: DocumentGenerationTimeLines;
};

function refused(
  reason: string,
  /** STAGE-BILLS-1: nothing went wrong, and this is why nothing was billed. */
  nothingLeft: readonly string[] = [],
): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    ...(nothingLeft.length && { nothingLeft }),
  });
}
/** The key of one press at a time on the clocked time of a record. */
export const timeBillingKey = (
  scope: readonly string[],
  entityId: string,
  recordId: string,
): string =>
  `northstar.docgen.time:${JSON.stringify([...scope, entityId, recordId])}`;
const STALE = 'Something changed while you were billing; try again.';
const SENTENCES = 4;
const some = (
  sentences: readonly PressSentence[],
): readonly PressSentence[] => {
  if (sentences.length <= SENTENCES) return sentences;
  const more = `And ${String(sentences.length - SENTENCES)} more.`;
  return [
    ...sentences.slice(0, SENTENCES),
    { text: more, plain: more, about: [] },
  ];
};
/** People one refusal names before it counts the rest. */
const PEOPLE = 5;
/** "A, B and C"; a long name is cut, so the reason is never crowded out. */
const peopleWords = (names: readonly string[]) => {
  const all = names.map(briefName);
  const said =
    all.length > PEOPLE
      ? [
          ...all.slice(0, PEOPLE),
          `${String(all.length - PEOPLE)} more ${all.length === PEOPLE + 1 ? 'person' : 'people'}`,
        ]
      : all;
  return said.length < 2
    ? (said[0] ?? '')
    : `${said.slice(0, -1).join(', ')} and ${said.at(-1)!}`;
};
const blank = (v: string | null | undefined) =>
  v === null || v === undefined || v === '' ? null : v;

interface TimeEntry {
  readonly entryId: string;
  readonly revision: number;
  readonly state: string;
  readonly personName: string;
  readonly workerRecordId: string;
  readonly workDay: string;
  readonly endedAt: string | null;
  readonly seconds: number | null;
  /** CLOCK-FIX-1: when somebody last corrected or added it. */
  readonly statedAt?: string;
}
/** What a drafted line keeps of each entry it billed. */
interface BilledEntry {
  readonly revision: number;
  readonly seconds: number;
  readonly day: string;
}
interface SuppliedRow {
  readonly line_id: string;
  readonly item_id: string;
  readonly line_revision: string;
  readonly supply_key: string;
  readonly counterparty_id: string;
  readonly currency: string;
  readonly sources: readonly TimeSource[];
  readonly declaration_digest: string | null;
  readonly header_fence: readonly SuppliedHeaderCell[];
  readonly issued: boolean;
  readonly released: boolean;
}

/**
 * The second the record entered its current run of `states`, from its own
 * change documents; undefined when they do not say (then nothing is approved).
 */
async function enteredAt(
  client: PoolClient,
  scope: readonly [string, string],
  entityId: string,
  recordId: string,
  stateFieldId: string,
  states: readonly string[],
  current: string | null,
): Promise<number | undefined> {
  const { rows } = await client.query<{ state: string; second: string }>(
    `SELECT c#>>'{newState,value}' AS state,
            floor(extract(epoch FROM d.recorded_at))::text AS second
       FROM platform.trust_business_change_documents d
      CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
      WHERE d.tenant_id=$1 AND d.environment_id=$2 AND d.record_type=$3 AND d.record_id=$4
        AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=$5
        AND c#>>'{newState,value}' IS NOT NULL
      ORDER BY d.revision DESC`,
    [...scope, entityId, recordId, auditFieldId(stateFieldId)],
  );
  if (rows[0]?.state !== current) return undefined;
  let entered: number | undefined;
  for (const row of rows) {
    if (!states.includes(row.state)) break;
    entered = Number(row.second);
  }
  return entered;
}

export async function executeBillTime(
  ctx: PostgresCapabilityOperationExecutorContext,
  r: RegisteredCapabilityOperationExecutionRequest,
  generation: DocumentGenerationDeclaration,
  bill: TimeBill,
  storage: StorageTargetPayloadV1,
  company: string,
  sourceId: string,
  expectedRevision: number,
  unbound: () => Error,
): Promise<SemanticOperationResultEnvelope> {
  const time = bill.lines;
  const entityOf = (entityId: string): Entity => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity) throw unbound();
    return entity;
  };
  const column = (entity: Entity, key: string): string => {
    if (key === '$company') return identifier(entity.legalEntity!.column);
    const name =
      entity.columns.find((c) => c.canonicalFieldId === key)?.physicalName ??
      entity.derivedStateFields.find((d) => d.fieldId === key)?.physicalName ??
      storage.relations.find(
        (x) => x.relationId === key && x.sourceEntityId === entity.entityId,
      )?.relationColumn.physicalName;
    if (name === undefined) throw unbound();
    return identifier(name);
  };
  const operations = r.view.projections.operation.payload;
  const catalog = parsePinnedOperationCatalog(operations);
  const source = entityOf(generation.sourceEntityId);
  const issue = catalog
    .flatMap((o) => ('openItem' in o && o.openItem ? [o.openItem] : []))
    .find(
      (binding) =>
        isOpenItemIssue(binding) &&
        binding.item.entityId === bill.documentEntityId,
    );
  const blockId = catalog
    .flatMap((o) =>
      o.lifecycle === 'active' && 'timeClock' in o && o.timeClock
        ? [o.timeClock]
        : [],
    )
    .find((clock) => clock.entityId === source.entityId)?.blockId;
  /** One binding per invoice type with lines; the button's own type first. */
  const invoiceTypes = invoiceTypesOf(operations, bill.documentEntityId);
  /** The invoice type each credit note type takes back. */
  const invoiceOfCredit = new Map(
    catalog.flatMap((o) =>
      'openItem' in o &&
      o.openItem &&
      isOpenItemIssue(o.openItem) &&
      o.openItem.item.credits
        ? [
            [
              o.openItem.item.entityId,
              o.openItem.item.credits.invoice.entityId,
            ] as const,
          ]
        : [],
    ),
  );
  const timeQuery = (
    r.view.projections.query.payload as {
      readonly queries?: readonly {
        readonly queryId?: string;
        readonly permissionId?: string;
        readonly sourceEntityId?: string;
        readonly readModel?: { readonly binding?: string };
      }[];
    }
  ).queries?.find(
    (q) =>
      q.sourceEntityId === source.entityId &&
      q.readModel?.binding === TIME_ENTRIES_READ_BINDING,
  );
  const timeRead = timeQuery?.permissionId;
  if (
    !source.legalEntity ||
    !isOpenItemIssue(issue) ||
    !issue.item.lines ||
    !blockId ||
    !timeRead ||
    !timeQuery?.queryId
  )
    throw unbound();
  /** What it takes to read a sentence about this record's time. */
  const told = [source.entityId, timeQuery.queryId];
  const partyEntityId = storage.relations.find(
    (x) => x.relationId === bill.counterpartyRelationId,
  )?.targetEntityId;
  const OF_TIME = 'Ask someone who may see the time on this record.';
  const OF_TIME_AND_BILL =
    'Ask someone who may see the time on this record and that invoice.';
  const ofTime = (
    text: string,
    plain: string,
    also: readonly string[] = [],
  ): PressSentence => ({
    text,
    plain: `${plain} ${also.length ? OF_TIME_AND_BILL : OF_TIME}`,
    about: [...told, ...also],
  });
  const describeLength = textLength(
    entityOf(issue.item.lines.entityId),
    time.describeFieldId,
  );
  const stateFieldId = sourceStateFieldId(operations, source.entityId);
  const gate = generation.gateStateIds;
  const holdStates = bill.holdStateIds;
  if (
    (gate?.length || holdStates?.length || time.approvedStateIds?.length) &&
    !stateFieldId
  )
    throw unbound();
  const taxFieldId =
    time.taxCode && 'fieldId' in time.taxCode
      ? time.taxCode.fieldId
      : undefined;
  const fenceKeys = [
    ...new Set([
      bill.counterpartyRelationId,
      ...('fieldId' in bill.currency ? [bill.currency.fieldId] : []),
      '$company',
      ...(taxFieldId ? [taxFieldId] : []),
      ...(bill.fenceFieldIds ?? []),
    ]),
  ];
  const { rate } = time;
  const matches = rate.kind === 'lookup' ? (rate.match ?? []) : [];
  const nameColumn = source.columns.find(
    (c) => c.fieldContract.fieldKind === 'textFieldType',
  )?.physicalName;
  const cells: readonly (readonly [string, string])[] = [
    ...fenceKeys.map((key) => [`fence:${key}`, column(source, key)] as const),
    ...(stateFieldId ? [['state', column(source, stateFieldId)] as const] : []),
    ...(nameColumn ? [['name', identifier(nameColumn)] as const] : []),
    ...(rate.kind === 'field'
      ? [['rate', column(source, rate.fieldId)] as const]
      : rate.kind === 'linked'
        ? [['rateLink', column(source, rate.relationId)] as const]
        : []),
    ...matches.map(
      (m, k) => [`key${String(k)}`, column(source, m.recordKey)] as const,
    ),
  ];
  const scope = [r.context.tenantId, r.context.environmentId] as const;
  const tenantScope = {
    tenantId: r.context.tenantId,
    environmentId: r.context.environmentId,
  };
  const declared = timeDeclarationDigest(bill);
  /** A company-owned table is read in the invoice's company only. */
  const inCompany = (entity: Entity, parameter: string) =>
    entity.legalEntity
      ? ` AND ${identifier(entity.legalEntity.column)} = ${parameter}::uuid`
      : ` AND ${parameter}::text IS NOT NULL`;

  // Asked before the press opens its transaction, as Bill does.
  const readable = await readableRecordTypes(
    r.view,
    ctx.queryGateway,
    company,
    [
      ...told,
      ...(partyEntityId ? [partyEntityId] : []),
      ...invoiceTypes.flatMap(draftReads),
      ...workedReads(r.view, source.entityId, bill.documentEntityId),
      ...pressStopReads(r.view, storage, source.entityId),
    ],
  );
  const mutation = new PostgresTrustService(
    ctx.pool,
  ).executeIdempotentAcceptedMutation(
    r.context,
    await ctx.actorIssuer.issue(r.context),
    {
      actionId: r.definition.operationId,
      idempotencyKey: r.idempotencyKey,
      inputDigest: r.inputDigest,
      releaseContentHash: r.view.release.contentHash,
      releaseId: r.view.release.releaseId,
      pointerId: r.view.pointer.pointerId,
      fence: r.view.pointer.fence,
    },
    async (client: PoolClient) => {
      const clock = billPressClock(client, bill, company, ctx.currentInstant);
      if (
        !(await holdBusinessWriteFence(client, {
          ...r.view.pointer,
          releaseId: r.view.release.releaseId,
        }))
      )
        throw unbound();
      // STAGE-BILLS-1: as the button that bills lines, in the same order.
      await lockCovers(client, r.view, scope, source.entityId, sourceId);
      // 1. One press at a time on this record's time, whichever button.
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [timeBillingKey(scope, source.entityId, sourceId)],
      );
      // MANY-MAKERS-1: and the key of the draft the record's buttons share.
      await lockRecordDraft(
        client,
        scope,
        company,
        source.entityId,
        bill.documentEntityId,
        sourceId,
      );
      const head = (
        await withModuleRuntimeRole(client, () =>
          client.query<{
            revision: string;
            cells: Record<string, string | null>;
          }>(
            `SELECT revision::text AS revision,
                    jsonb_build_object(${cells.map(([k, c]) => `'${k}', ${c}::text`).join(',')}) AS cells
               FROM ${fulfillmentTable(source)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                AND ${identifier(source.legalEntity!.column)}=$4 AND archived_at IS NULL`,
            [...scope, sourceId, company],
          ),
        )
      ).rows[0];
      if (!head || Number(head.revision) !== expectedRevision) refused(STALE);
      const recordName = briefName(blank(head.cells.name) ?? generation.label);
      const state = blank(head.cells.state);
      const party = blank(head.cells[`fence:${bill.counterpartyRelationId}`]);
      const currency =
        'code' in bill.currency
          ? bill.currency.code
          : blank(head.cells[`fence:${bill.currency.fieldId}`]);
      if (party === null || currency === null)
        refused(
          `${recordName} has no customer or currency to bill.`,
          party === null ? [`${recordName} names nobody to bill.`] : [],
        );
      // BILLED-STANDS-1: nor without the work it was started for, or beside
      // an agreed price.
      const first = firstStageOf(source, stateFieldId);
      const beside = billStop(r.view, generation, state, first)
        ? null
        : await withModuleRuntimeRole(client, () =>
            pressStop(
              { client, storage, view: r.view, company },
              { entityId: source.entityId, recordId: sourceId },
              { state, name: recordName },
              null,
            ),
          );

      // 2. The time, under the presser's own permission to see it.
      const entries = await client
        .query<{ entries: readonly TimeEntry[] }>(
          'SELECT platform.time_entries_for_record($1,$2,$3,$4,$5) AS entries',
          [
            r.view.release.releaseId,
            timeRead,
            source.entityId,
            sourceId,
            company,
          ],
        )
        .then(
          (read) => read.rows[0]!.entries,
          (error: unknown) => {
            if (
              error instanceof Error &&
              error.message === 'timeClock.readRefused'
            )
              return refused(
                'You may not see the time on this record, so you cannot bill it.',
              );
            throw error;
          },
        );
      const current = new Map(entries.map((entry) => [entry.entryId, entry]));

      // The live lines that billed this record's time.
      const supplied = (
        await client.query<SuppliedRow>(
          `SELECT line_id::text, item_id::text, line_revision::text, supply_key, counterparty_id::text, currency, sources, declaration_digest,
                  header_fence, issued, released
             FROM platform.open_item_supplied_by_key_prefix($1,$2,$3)`,
          [
            DOCGEN_CAPABILITY,
            company,
            timeSupplyKeyPrefix(source.entityId, blockId, sourceId),
          ],
        )
      ).rows.filter((row) => !row.released);
      const billedBy = (row: SuppliedRow) =>
        Object.entries(row.sources[0]?.entries ?? {});
      const undecided = supplied.filter((row) => !row.issued);
      const states = await suppliedLineStates(
        client,
        storage,
        issue,
        tenantScope,
        undecided.map((row) => row.line_id),
        suppliedClaims(r.view, undecided),
      );
      // Draft lines the button's invoice type does not hold: every other
      // invoice type is asked, as Collect does.
      const elsewhere = await draftedElsewhere(
        client,
        storage,
        invoiceTypes.slice(1),
        tenantScope,
        undecided.map((row) => row.line_id).filter((id) => !states.has(id)),
        suppliedClaims(r.view, undecided),
      );

      const notes: PressSentence[] = [];
      /** The customer an issued line named; only who may read customers sees
       * the sentence it stands in. */
      const partyName = async (partyId: string) => {
        const name = partyEntityId?.replace(':entity.', ':field.');
        const party = partyEntityId ? entityOf(partyEntityId) : undefined;
        const field = party?.columns.find(
          (c) => c.canonicalFieldId === `${name!}_name`,
        );
        if (!party || !field) return 'another customer';
        const { rows: found } = await withModuleRuntimeRole(client, () =>
          client.query<{ name: string | null }>(
            `SELECT ${identifier(field.physicalName)}::text AS name FROM ${fulfillmentTable(party)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3::uuid`,
            [...scope, partyId],
          ),
        );
        return briefName(blank(found[0]?.name) ?? 'another customer');
      };
      /** The way out for time billed too much on one invoice. */
      const backWay = (itemId: string) => {
        const label = timeBackButton(
          r.view,
          source.entityId,
          (credit) => invoiceOfCredit.get(credit),
          bill.documentEntityId,
        );
        return label && itemId
          ? `Press “${label}” to draft the credit.`
          : 'Credit it by hand on that invoice.';
      };
      const covered = new Set<string>();
      // CLOCK-FIX-1: what is left to settle for time that was invoiced: its
      // cost now, less what stands on live lines, plus what credits gave back.
      const chains = timeChains(supplied.filter((row) => row.issued)).filter(
        (chain) => chain.terms !== null,
      );
      const backs = chains.length
        ? await timeBackLines(client, company, source.entityId, sourceId)
        : [];
      // MONEY-ASKS-1: billed, so never again, and nothing to give back.
      const letGo = await letGoLines(
        client,
        supplied.flatMap((row) => (row.issued ? [row.line_id] : [])),
      );
      const more: { chain: TimeChain; cents: bigint }[] = [];
      /** Lines of a removed draft of another invoice type: free again. */
      const strandedRows: SuppliedRow[] = [];
      /** Lines that wait on a live draft of another type, by draft. */
      const waitingOn = new Map<
        string,
        { binding: (typeof invoiceTypes)[number]; of: SuppliedRow[] }
      >();
      const unfound: SuppliedRow[] = [];
      /** CLOCK-FIX-1: invoiced time whose difference waits on such a draft. */
      const waitsElsewhere = new Set<string>();
      /** "2 h of Kitchen", or whose difference these lines bill. */
      const linesWords = (of: readonly SuppliedRow[]) => {
        const more = of.filter((row) => row.sources[0]?.corrects !== undefined);
        const seconds = of
          .filter((row) => !more.includes(row))
          .flatMap(billedBy)
          .reduce((sum, [, billed]) => sum + billed.seconds, 0);
        return [
          ...(seconds || !more.length
            ? [`${durationWords(seconds)} of ${recordName}`]
            : []),
          ...(more.length
            ? [
                `what a correction added to the time of ${daysWords(more.flatMap(billedBy).map(([, billed]) => billed.day))} on ${recordName}`,
              ]
            : []),
        ]
          .join(' and ')
          .replace(/^w/u, 'W');
      };
      for (const row of supplied) {
        if (!row.issued) {
          if (states.has(row.line_id)) continue;
          const other = elsewhere.get(row.line_id);
          if (other && !other.live) {
            strandedRows.push(row);
            continue;
          }
          // On a live draft its hours stay there. A line no invoice type
          // holds is never released on a guess, but it is said.
          for (const [entryId] of billedBy(row)) covered.add(entryId);
          const corrects = row.sources[0]?.corrects;
          if (corrects !== undefined) waitsElsewhere.add(corrects);
          if (other)
            waitingOn.set(row.item_id, {
              binding: other.binding,
              of: [...(waitingOn.get(row.item_id)?.of ?? []), row],
            });
          else unfound.push(row);
          continue;
        }
        for (const [entryId] of billedBy(row)) covered.add(entryId);
        const terms = row.sources[0];
        // Settled below with the other lines of the same time.
        if (terms?.corrects !== undefined || terms?.rate !== undefined)
          continue;
        if (letGo.has(row.line_id)) continue;
        for (const [entryId, billed] of billedBy(row)) {
          const now = current.get(entryId);
          if (!now || now.seconds === null)
            notes.push(
              ofTime(
                `Time of ${dayWords(billed.day)} (${durationWords(billed.seconds)}) was invoiced and is no longer on ${recordName}. Void that invoice, or correct it by hand.`,
                'Time of this record is no longer there after it was invoiced.',
              ),
            );
          else if (now.revision !== billed.revision)
            notes.push(
              ofTime(
                `Time of ${dayWords(billed.day)} changed after it was invoiced: ${durationWords(billed.seconds)} was billed, it is now ${durationWords(now.seconds)}. Void that invoice, or correct it by hand.`,
                'Time of this record changed after it was invoiced.',
              ),
            );
        }
      }
      for (const chain of chains) {
        const now = nowOf(chain.entries, current);
        const owed = timeCents(
          now.map((one) => one.seconds),
          chain.terms!,
        );
        if (owed === undefined) continue;
        const settled = settleTime(
          owed,
          chain.lines.map((line) => ({
            lineId: line.lineId,
            cents: line.cents,
            back: backOf(backs, line.lineId),
            other: 0n,
          })),
        );
        const { toBill } = settled;
        const days = daysWords(now.map((one) => one.billed.day));
        const nowWords = durationWords(
          now.reduce((sum, one) => sum + one.seconds, 0),
        );
        // Named below with the draft that holds it, never drafted beside it.
        if (toBill > 0n && !waitsElsewhere.has(chain.baseId)) {
          if (chain.partyId === party && chain.currency === currency)
            more.push({ chain, cents: toBill });
          else {
            // It is owed by whom the time was invoiced to, never by whoever
            // the record names now.
            const amount = `${chain.currency} ${centsText(toBill)}`;
            notes.push(
              ofTime(
                `Time of ${days} was invoiced to ${await partyName(chain.partyId)} in ${chain.currency} and is ${nowWords} now: ${amount} more is due from them. ${recordName} names another ${chain.partyId === party ? 'currency' : 'customer'} now, so it is not put on this bill. Bill ${amount} to them by hand.`,
                'Corrected time of this record is due from the customer it was invoiced to, and is not put on this bill.',
                partyEntityId ? [partyEntityId] : [],
              ),
            );
          }
        }
        const free = settled.takes.filter(({ lineId }) => letGo.has(lineId));
        const toBack = free.reduce(
          (sum, one) => sum - one.cents,
          settled.toBack,
        );
        if (free.length)
          notes.push(
            ofTime(
              `Time of ${days} is ${nowWords} now. What was billed for more was ${nothingToCredit(free.map(({ lineId }) => letGo.get(lineId)!))}.`,
              'Time of this record was corrected, and nothing is to credit for a voided invoice of it.',
            ),
          );
        if (toBack > 0n) {
          const last = chain.lines.at(-1)!;
          notes.push(
            ofTime(
              `Time of ${days} was corrected after it was invoiced: ${durationWords(Object.values(last.entries).reduce((sum, one) => sum + one.seconds, 0))} was billed, it is now ${nowWords}. The invoice stays as it is; ${chain.currency} ${centsText(toBack)} was billed too much, less what was credited for it by hand. ${backWay(last.itemId)}`,
              'Time of this record was corrected to less after it was invoiced.',
            ),
          );
        }
      }
      for (const [draftId, { binding, of }] of waitingOn)
        notes.push(
          ofTime(
            `${linesWords(of)} is already on ${await draftWords(client, storage, binding, { ...tenantScope, company }, draftId)} and is not billed here. Issue that draft, or remove the line there and press again.`,
            'Time of this record is already on another draft invoice.',
            draftReads(binding),
          ),
        );
      if (unfound.length)
        notes.push(
          ofTime(
            `${linesWords(unfound)} was drafted onto a kind of invoice this application no longer has, so it is not billed here. Bring that kind of invoice back in Customize to issue it or to remove the line.`,
            'Time of this record was drafted onto a kind of invoice this application no longer has.',
          ),
        );

      // 3. What may be billed now.
      const approved = time.approvedStateIds;
      // BILL-LINES-STAGE-1: not billed in this stage, and why.
      const stop = billStop(r.view, generation, state, first);
      const ready = !stop && !beside;
      const approvedAt =
        approved && ready
          ? await enteredAt(
              client,
              scope,
              source.entityId,
              sourceId,
              stateFieldId!,
              approved,
              state,
            )
          : undefined;
      const isApproved = (entry: TimeEntry) =>
        !approved ||
        (approvedAt !== undefined &&
          // CLOCK-FIX-1: approved as it was then, not as it was made since.
          (entry.statedAt === undefined ||
            Math.floor(Date.parse(entry.statedAt) / 1000) < approvedAt) &&
          Math.floor(Date.parse(entry.endedAt!) / 1000) < approvedAt);
      const ended = entries.filter(
        (entry) => entry.seconds !== null && !covered.has(entry.entryId),
      );
      const running = entries.filter((entry) => entry.seconds === null).length;
      const underTotal =
        !!beside && COVERED_SENTENCE.test(sayFor([beside], readable)[0]!.text);
      if (running)
        notes.push(
          ofTime(
            underTotal
              ? `${running === 1 ? 'One clock is' : `${String(running)} clocks are`} still running; that total stands for its time as well.`
              : running === 1
                ? 'One clock is still running; its time is not billed yet.'
                : `${String(running)} clocks are still running; their time is not billed yet.`,
            'Some time of this record is not billed yet.',
          ),
        );
      const open = ready ? ended.filter(isApproved) : [];
      const late = ended.filter(
        (entry) => entry.statedAt !== undefined && !isApproved(entry),
      ).length;
      // A difference is billed once the corrected time is approved like any.
      const moreNow = ready
        ? more.filter(({ chain }) =>
            Object.entries(chain.entries).every(([id, billed]) => {
              const now = current.get(id);
              return (
                !now || now.revision === billed.revision || isApproved(now)
              );
            }),
          )
        : [];
      // CLOCK-CLOSED-1: where nobody can approve it again, by hand.
      const again = approvableAgain(
        catalog,
        source.entityId,
        state,
        approved ?? [],
      )
        ? 'Approve it again, then press again.'
        : `${recordName} cannot be approved again: bill that time by hand.`;
      const waiting = ready
        ? ended.length - open.length + (more.length - moreNow.length)
        : 0;
      if (waiting)
        notes.push(
          ofTime(
            `${String(waiting)} time ${waiting === 1 ? 'entry is' : 'entries are'} not approved: ${
              approvedAt === undefined
                ? `the history of ${recordName} does not show when it was approved. ${again}`
                : late || more.length > moreNow.length
                  ? `it ended, or was corrected, after ${recordName} was approved. ${again}`
                  : `${waiting === 1 ? 'it' : 'they'} did not end before ${recordName} was approved.`
            }`,
            'Some time of this record is not approved and was not billed.',
          ),
        );

      // The selling rate of each entry.
      /** `kept` is stored with the receipt, so it names no person. */
      const refusals: {
        readonly said: string;
        readonly kept: PressSentence;
      }[] = [];
      const both = (sentence: string, plain: string) => ({
        said: sentence,
        kept: ofTime(sentence, plain),
      });
      let rows: readonly BandRow[] = [];
      let single: string | null = null;
      if (rate.kind === 'field') single = blank(head.cells.rate);
      else if (rate.kind === 'linked') {
        const holder = entityOf(
          storage.relations.find((x) => x.relationId === rate.relationId)
            ?.targetEntityId ?? '',
        );
        single = blank(
          (
            await withModuleRuntimeRole(client, () =>
              client.query<{ rate: string | null }>(
                `SELECT ${column(holder, rate.fieldId)}::text AS rate FROM ${fulfillmentTable(holder)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3::uuid AND archived_at IS NULL${inCompany(holder, '$4')}`,
                [...scope, blank(head.cells.rateLink), company],
              ),
            )
          ).rows[0]?.rate,
        );
      } else if (open.length) {
        const table = entityOf(rate.tableEntityId);
        const keys = [
          ...(rate.personRelationId ? [rate.personRelationId] : []),
          ...matches.map((m) => m.tableKey),
        ];
        const read = await withModuleRuntimeRole(client, () =>
          client.query<{ rate: string | null; keys: (string | null)[] }>(
            `SELECT ${column(table, rate.valueFieldId)}::text AS rate,
                    ARRAY[${keys.map((key) => `${column(table, key)}::text`).join(',')}]::text[] AS keys
               FROM ${fulfillmentTable(table)}
              WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL${inCompany(table, '$3')}
              LIMIT ${String(BAND_TABLE_ROW_CAP + 1)}`,
            [...scope, company],
          ),
        );
        if (read.rows.length > BAND_TABLE_ROW_CAP)
          refused(
            `The rate table holds more than ${String(BAND_TABLE_ROW_CAP)} rows; split it before billing.`,
          );
        rows = read.rows.map((row) => ({
          from: null,
          price: blank(row.rate),
          keys: row.keys.map(blank),
        }));
      }
      const unpriced = new Set<string>();
      /** The people each problem with a rate leaves unbilled, by problem. */
      const without = new Map<string, string[]>();
      const rateOf = (entry: TimeEntry): string | undefined => {
        let price = single;
        let twice = false;
        if (rate.kind === 'lookup') {
          const keys = [
            ...(rate.personRelationId ? [entry.workerRecordId] : []),
            ...matches.map((_, k) => blank(head.cells[`key${String(k)}`])),
          ];
          const found = selectRow(
            rows,
            keys,
            keys.map(() => false),
          );
          twice = found.kind === 'twice';
          price = found.kind === 'price' ? found.price : null;
        }
        const wrong = price === null || (compareDecimal(price, '0') ?? -1) < 0;
        if (!wrong) return price!;
        const who =
          rate.kind === 'lookup' && rate.personRelationId
            ? entry.workerRecordId
            : '';
        if (!unpriced.has(who)) {
          unpriced.add(who);
          const problem = twice
            ? 'more than one selling rate fits'
            : price === null
              ? 'no selling rate is set'
              : 'the selling rate is not an amount of 0 or more';
          without.set(problem, [
            ...(without.get(problem) ?? []),
            ...(who ? [entry.personName] : []),
          ]);
        }
        return undefined;
      };

      const code = time.taxCode;
      const taxCode =
        code === undefined
          ? undefined
          : 'code' in code
            ? code.code
            : blank(head.cells[`fence:${code.fieldId}`]);
      if (
        (open.length || moreNow.length) &&
        (taxCode === null || (taxCode !== undefined && !inTaxCatalog(taxCode)))
      )
        refusals.push(
          both(
            `${recordName} has no tax code from the tax catalog.`,
            'This record has no tax code to bill its time with.',
          ),
        );

      // Entries that are billed on one line, in the order they were clocked.
      const groups = new Map<string, { rate: string; of: TimeEntry[] }>();
      for (const entry of open) {
        const price = rateOf(entry);
        if (price === undefined) continue;
        const key = JSON.stringify(
          time.detail === 'entry'
            ? [entry.entryId]
            : [
                price,
                ...(time.detail === 'person' ? [entry.workerRecordId] : []),
              ],
        );
        const group = groups.get(key) ?? { rate: price, of: [] };
        group.of.push(entry);
        groups.set(key, group);
      }
      for (const [problem, people] of without)
        refusals.push({
          said: `For the time ${people.length ? `of ${peopleWords(people)} ` : ''}on ${recordName}, ${problem}; nothing was billed. Correct the rate and press again.`,
          kept: ofTime(
            `For some time on ${recordName}, ${problem}; nothing was billed. Correct the rate and press again.`,
            'Some time of this record has no selling rate, so nothing was billed.',
          ),
        });
      let nothing = 0;
      const wanted: {
        readonly supplyKey: string;
        readonly digest: string;
        readonly cents: bigint;
        readonly text: string;
        readonly earned: string;
        readonly entries: Readonly<Record<string, BilledEntry>>;
        readonly terms: BilledTimeTerms;
      }[] = [];
      for (const { rate: price, of } of groups.values())
        for (let at = 0; at < of.length; at += TIME_ENTRIES_PER_LINE) {
          const part = of.slice(at, at + TIME_ENTRIES_PER_LINE);
          const seconds = part.reduce(
            (sum, entry) => sum + billedSeconds(entry.seconds!, time.rounding),
            0,
          );
          const cents = billableCents(String(seconds), price, 3600n);
          if (cents === undefined) throw unbound();
          if (cents === 0n) {
            nothing += part.length;
            continue;
          }
          const days = part.map((entry) => entry.workDay).sort();
          const text = timeLineText(
            {
              ...(time.detail !== 'total' && {
                person: part.at(-1)!.personName,
              }),
              seconds,
              rate: price,
              currency,
              from: days[0]!,
              to: days.at(-1)!,
            },
            describeLength,
          );
          const billed = Object.fromEntries(
            part.map((entry) => [
              entry.entryId,
              {
                revision: entry.revision,
                seconds: entry.seconds!,
                day: entry.workDay,
              },
            ]),
          );
          wanted.push({
            supplyKey: timeSupplyKey(
              source.entityId,
              blockId,
              sourceId,
              part.map((entry) => entry.entryId).sort(),
            ),
            digest: createHash('sha256')
              .update(
                JSON.stringify([
                  declared,
                  cents.toString(),
                  text,
                  taxCode ?? null,
                  part.map((entry) => [entry.entryId, entry.revision]),
                ]),
              )
              .digest('hex'),
            cents,
            text,
            earned: days.at(-1)!,
            entries: billed,
            terms: {
              rate: price,
              rounding: time.rounding,
              cents: cents.toString(),
            },
          });
        }
      // CLOCK-FIX-1: what a correction added to an issued line, at its rate.
      for (const { chain, cents } of moreNow) {
        const terms = chain.terms!;
        const now = nowOf(chain.entries, current).flatMap((one) =>
          one.now ? [{ ...one, now: one.now }] : [],
        );
        const days = now.map((one) => one.now.workDay).sort();
        const text =
          `Corrected time of ${daysWords(days)}: ${durationWords(now.reduce((sum, one) => sum + billedSeconds(one.seconds, terms.rounding!), 0))} at ${currency} ${rateWords(terms.rate!)} an hour, less what was invoiced`.slice(
            0,
            describeLength,
          );
        wanted.push({
          supplyKey: correctedTimeKey(
            source.entityId,
            blockId,
            sourceId,
            now.map((one) => one.entryId).sort(),
            chain.baseId,
            chain.next,
          ),
          digest: createHash('sha256')
            .update(
              JSON.stringify([
                declared,
                cents.toString(),
                text,
                taxCode ?? null,
                now.map((one) => [one.entryId, one.now.revision]),
              ]),
            )
            .digest('hex'),
          cents,
          text,
          earned: days.at(-1)!,
          entries: Object.fromEntries(
            now.map((one) => [
              one.entryId,
              {
                revision: one.now.revision,
                seconds: one.seconds,
                day: one.now.workDay,
              },
            ]),
          ),
          terms: {
            ...terms,
            corrects: chain.baseId,
            cents: cents.toString(),
            stands: chainStands(chain, backs).toString(),
          },
        });
      }
      if (nothing)
        notes.push(
          ofTime(
            `${String(nothing)} time ${nothing === 1 ? 'entry comes' : 'entries come'} to 0.00 and ${nothing === 1 ? 'was' : 'were'} not billed.`,
            'Some time of this record comes to nothing and was not billed.',
          ),
        );
      if (beside)
        refusals.push({
          said: sayFor([beside], readable)[0]!.text,
          kept: beside,
        });
      else if (stop && (ended.length || more.length || stop.ended))
        refusals.push(
          both(
            stop.sentence(recordName),
            'This record is not in a state its time is billed in.',
          ),
        );
      if (wanted.length > DOCGEN_COLLECT_CAP)
        refusals.push(
          both(
            `${String(wanted.length)} lines are more than one press drafts (${String(DOCGEN_COLLECT_CAP)}); ask whoever builds your forms for a button with one line per person, or one for all time.`,
            'This record has more lines of time than one press drafts.',
          ),
        );

      // The draft lines that stay, and the ones withdrawn.
      const fenceNow: SuppliedHeaderCell[] = fenceKeys.map((key) => ({
        entityId: source.entityId,
        recordId: sourceId,
        key,
        value: blank(head.cells[`fence:${key}`]),
      }));
      const held =
        !beside &&
        (holdStates?.length ? holdStates.includes(state ?? '') : !stop);
      const kept = new Set<string>();
      const withdraw: string[] = [];
      const candidates = new Set<string>();
      let removed = 0;
      for (const row of supplied) {
        const now = row.issued ? undefined : states.get(row.line_id);
        if (!now) continue;
        const live = now.documentDraft && !now.documentArchived;
        const fits =
          now.counterpartyId === party &&
          now.currency === currency &&
          now.company === company;
        if (live && fits) candidates.add(row.item_id);
        const sound =
          held &&
          live &&
          fits &&
          !now.archived &&
          now.revision === Number(row.line_revision) &&
          row.header_fence.length === fenceNow.length &&
          row.header_fence.every(
            (cell, k) =>
              cell.key === fenceNow[k]!.key &&
              cell.value === fenceNow[k]!.value,
          ) &&
          billedBy(row).every(
            ([entryId, billed]) =>
              current.get(entryId)?.revision === billed.revision,
          );
        const same = wanted.find((line) => line.supplyKey === row.supply_key);
        if (sound && same?.digest === row.declaration_digest)
          kept.add(row.supply_key);
        // When nothing can be drafted now, a line that is still true stays.
        else if (sound && refusals.length) continue;
        else {
          withdraw.push(row.line_id);
          // A replaced line is not said to be removed: its time stays billed.
          if (
            refusals.length ||
            !wanted.some((line) =>
              billedBy(row).some(([entryId]) => entryId in line.entries),
            )
          )
            removed += 1;
        }
      }
      if (removed)
        notes.push(
          ofTime(
            `Removed ${String(removed)} ${removed === 1 ? 'line' : 'lines'} of time from an open invoice of ${recordName}.`,
            'Removed time of this record from its open invoice.',
          ),
        );
      // Hours of a removed draft of another invoice type are free again; the
      // next press finds them the same way when this one bills nothing.
      if (strandedRows.length && !refusals.length) {
        withdraw.push(...strandedRows.map((row) => row.line_id));
        notes.push(
          ofTime(
            `${linesWords(strandedRows)} was on another draft invoice that was removed, so it is free to bill again.`,
            'Time of this record was on a draft invoice that was removed.',
          ),
        );
      }
      const lines = refusals.length
        ? []
        : wanted
            .filter((line) => !kept.has(line.supplyKey))
            .map((line) => ({ ...line, lineId: randomUUID() }));
      const workScope = { client, storage, view: r.view, company };
      const workRecord = {
        entityId: source.entityId,
        recordId: sourceId,
        revision: expectedRevision,
      };
      if (
        !lines.length &&
        !withdraw.length &&
        // TIME-PRICE-1: or a line worked out from the others is out of date.
        (refusals.length || !(await workedMoved(workScope, issue, workRecord)))
      )
        refused(
          oneSentenceEach([
            ...(refusals.length
              ? refusals.map(({ said }) => said)
              : [`No new time to bill on ${recordName}.`]),
            ...sayFor(notes, readable).map(({ text }) => text),
          ]),
          // STAGE-BILLS-1: an answer, whatever else there is to say. So is an
          // agreed total, beside a clock that still runs (CLOCKS-1).
          !refusals.length || (underTotal && refusals.length === 1)
            ? [
                refusals[0]?.said ?? `No new time to bill on ${recordName}.`,
                ...sayFor(notes, readable).map(({ text }) => text),
              ]
            : [],
        );

      // 4. Onto the record's open draft: its time's, or its lines'.
      const draft =
        [...candidates].sort()[0] ??
        (lines.length
          ? await openDraftsOf(client, {
              storage,
              issue,
              ...tenantScope,
              company,
              view: r.view,
              entityId: source.entityId,
              recordId: sourceId,
              counterpartyId: party,
              currency,
              besideCharges: inActionList(),
            })
          : undefined);
      const claims = suppliedClaims(r.view, undecided);
      // A removed draft's own line goes with it, in its own type's table.
      for (const binding of invoiceTypes.slice(1)) {
        const gone = withdraw.filter(
          (id) => elsewhere.get(id)?.binding === binding,
        );
        if (gone.length) {
          const { wordsDropped } = await writeSuppliedDraft(client, {
            storage,
            catalog: r.view.projections.operation.payload,
            issue: binding,
            ...tenantScope,
            company,
            counterpartyId: party,
            currency,
            lines: [],
            withdraw: gone,
            claims,
          });
          notes.push(
            ...droppedWordsNotes(wordsDropped, binding.item.lines!.entityId),
          );
        }
      }
      // INVOICE-WORDS-1: the withdrawn line of the same time entries, else the
      // one whose time the new line bills too (more was clocked since): that is
      // another line, drafted anew. The words of a time line state its hours,
      // rate and days, so comparing them is enough.
      const replacedBy = (
        line: (typeof lines)[number],
      ): ReplacedLine | undefined => {
        const gone = undecided.filter((x) => withdraw.includes(x.line_id));
        const same = gone.find((x) => x.supply_key === line.supplyKey);
        const row =
          same ??
          gone.find((x) => billedBy(x).some(([id]) => id in line.entries));
        return (
          row && {
            lineId: row.line_id,
            record: {
              entityId: source.entityId,
              recordId: sourceId,
              revision: expectedRevision,
            },
            bills: same ? 'same' : 'another',
            // Who worked, and when: its claim keeps no revision to compare.
            names: true,
          }
        );
      };
      const written = await writeSuppliedDraft(client, {
        storage,
        catalog: r.view.projections.operation.payload,
        issue,
        ...tenantScope,
        company,
        counterpartyId: party,
        currency,
        documentId: lines.length ? draft : undefined,
        // PICK-1: a new draft has its day, where its owner chose that.
        documentDate:
          lines.length && draft === undefined ? await clock.day() : undefined,
        lines: lines.map((line): SuppliedLine => ({
          lineId: line.lineId,
          cents: line.cents.toString(),
          ...(time.role && { roleId: time.role.roleId }),
          ...taxOfLine(taxCode),
          cells: [{ fieldId: time.describeFieldId, value: line.text }],
          replaces: replacedBy(line),
        })),
        withdraw,
        claims,
      });
      notes.push(
        ...droppedWordsNotes(written.wordsDropped, issue.item.lines!.entityId),
      );
      const still = await withModuleRuntimeRole(client, () =>
        client.query(
          `SELECT 1 FROM ${fulfillmentTable(source)}
            WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
              AND ${identifier(source.legalEntity!.column)}=$4 AND revision=$5
              AND archived_at IS NULL FOR SHARE`,
          [...scope, sourceId, company, expectedRevision],
        ),
      );
      if (still.rowCount !== 1) refused(STALE);
      const hold: SuppliedHold | undefined =
        holdStates?.length && stateFieldId
          ? {
              entityId: source.entityId,
              recordId: sourceId,
              fieldId: stateFieldId,
              states: holdStates,
            }
          : undefined;
      const claimed = lines.map(
        (line): Parameters<typeof recordSuppliedLines>[1]['rows'][number] => ({
          legalEntityId: company,
          itemId: written.documentId!,
          lineId: line.lineId,
          lineRevision: 1,
          earnedThrough: line.earned,
          counterpartyId: party,
          currency,
          supplyKey: line.supplyKey,
          // No revision: clocking or moving the record does not change the
          // hours billed. Its customer, currency and company are fenced.
          sources: [
            {
              entityId: source.entityId,
              recordId: sourceId,
              entries: line.entries,
              ...line.terms,
            },
          ],
          useFences: [],
          consumeOnce: true,
          headerFence: fenceNow,
          ...(hold && { hold }),
          declarationDigest: line.digest,
        }),
      );
      // TIME-PRICE-1: then the lines that are worked out from these.
      const worked = refusals.length
        ? NOTHING_WORKED
        : await writeWorked(workScope, issue, workRecord, {
            rows: claimed,
            withdrawn: withdraw,
            headerFence: fenceNow,
            hold,
          });
      notes.push(
        ...worked.notes.map((text) =>
          ofTime(
            text,
            'A line of this bill is worked out from its other lines.',
            draftReads(issue),
          ),
        ),
      );
      const afterReceipt = (transaction: PoolClient) =>
        recordSuppliedLines(transaction, {
          supplier: DOCGEN_CAPABILITY,
          operationId: r.definition.operationId,
          requestKey: r.idempotencyKey,
          said: new Map([...written.said, ...worked.said]),
          rows: [...claimed, ...worked.rows],
          withdrawn: [...withdraw, ...worked.withdrawn],
        });
      const outcome = {
        documentId: written.documentId,
        drafted: lines.length,
        withdrawn: withdraw.length,
        ...storedPressNotes(
          sayFor(
            [...some(notes), ...some(refusals.map((one) => one.kept))],
            readable,
          ),
        ),
      };
      const internal = (value: string) => ({
        classification: 'INTERNAL' as const,
        value,
      });
      const metadata = {
        companyId: internal(company),
        drafted: internal(String(lines.length)),
        withdrawn: internal(String(withdraw.length)),
        ...(written.documentId && {
          documentId: internal(written.documentId),
        }),
      };
      return {
        mutationResult: outcome,
        afterReceipt,
        command: {
          actionId: r.definition.operationId,
          causationId: null,
          channel: r.channel,
          correlationId: randomUUID(),
          invocationId: randomUUID(),
          metadata,
          releaseContentHash: r.view.release.contentHash,
          releaseId: r.view.release.releaseId,
          policy: {
            decision: 'ALLOW' as const,
            evaluatorVersion: r.policyEvaluatorVersion,
            policyVersion: r.policyVersion,
            relevantInputs: metadata,
            schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
          },
          change: {
            changeDocumentId: randomUUID(),
            recordId: sourceId,
            recordType: source.entityId,
            revision: expectedRevision,
            changes: [
              {
                classification: 'INTERNAL' as const,
                fieldId: auditFieldId('docgen_billed_time'),
                oldState: { state: 'ABSENT' as const },
                newState: {
                  state: 'VALUE' as const,
                  value: `${String(lines.length)} drafted, ${String(withdraw.length)} withdrawn`,
                },
              },
            ],
          },
          event: {
            eventId: randomUUID(),
            eventSchemaVersion: 'northstar.docgen-bill-event/v1',
            eventType: 'northstar.docgen:event.time_billed',
            payload: metadata,
          },
          outbox: {
            outboxId: randomUUID(),
            deduplicationKey:
              r.definition.operationId +
              ':' +
              r.context.principalId +
              ':' +
              r.idempotencyKey,
          },
        },
      };
    },
  );
  const trust = await mutation;
  let readBack = null;
  try {
    const shown = await ctx.queryGateway.invoke(r.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: r.readBackDefinition.queryId,
      arguments: r.authorization.readBackArguments,
    });
    if (shown.outcome === 'exact')
      readBack = shown.records.find((x) => x.recordId === sourceId) ?? null;
  } catch (error) {
    if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
  }
  return {
    kind: 'semanticOperationResult',
    schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
    operationId: r.definition.operationId,
    outcome: 'succeeded',
    readBack,
    capabilityResult: (await readablePressNotes(
      r.view,
      ctx.queryGateway,
      company,
      trust.mutationResult as unknown as ImmutableJsonValue,
      told,
    ))!,
    trust: {
      changeDocumentId: trust.changeDocumentId,
      domainEventId: trust.domainEventId,
      invocationId: trust.invocationId,
      outboxId: trust.outboxId,
    },
    unsupportedReason: null,
  };
}
