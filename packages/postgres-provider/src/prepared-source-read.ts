/**
 * The reading half of `prepared-source.ts`: what REPEAT-BILL-1 stored about the
 * drafts it prepared, under the person's own rights to the prices and the
 * invoices. What costs a read for each draft (its customer, whether its record
 * changed since) is worked out for the rows of one page.
 */
import { preparedGenerates } from '../../canonical-model/src/billing.js';
import { centsAmount } from '../../canonical-model/src/billing-running-charge.js';
import {
  PREPARED,
  PREPARED_DRAFTS_SOURCE,
  PREPARED_LEFT,
  PREPARED_LEFT_SOURCE,
  PREPARED_LIMIT,
  PREPARED_PROVIDER,
  PREPARED_RUN,
  preparedPartId,
} from '../../canonical-model/src/prepared-source.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../runtime/src/semantic-query-gateway.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
  type EngineRow,
  type EngineShownAt,
} from './engine-source-reads.js';
import {
  preparedBills,
  preparedRules,
  type PreparedBillsPage,
  type PreparedDraft,
} from './prepared-bills.js';
import {
  changedWords,
  madeByWords,
  notYet,
  periodWords,
  whyNow,
} from './prepared-bills-words.js';
import { readRecordLabels, UNTITLED_RECORD } from './record-labels.js';
import { storageOf } from './charge-so-far.js';

/** What one call of the database gives of the drafts (0291). */
const AT_ONCE = 100;
type Rows = Extract<EngineRelation, { readonly kind: 'rows' }>['rows'];
const PAGE_AT_ONCE = 8;

/** The drafts a page was cut from, for as long as its view lives: what is worked
 * out for the shown rows starts from the very rows that are shown. */
interface Kept {
  readonly generate: string;
  readonly draft: PreparedDraft;
  readonly today: string;
}
const kept = new WeakMap<RequestRuntimeView, Map<string, Kept>>();

const TOO_MANY = { kind: 'tooMany' } as const;

/** What of these presses the person may read, one after the other. */
const pressesOf = (view: RequestRuntimeView, partIds: readonly string[]) =>
  preparedGenerates(view.projections.surface.payload).filter((generate) =>
    partIds.includes(preparedPartId(generate)),
  );

registerEngineSourceReader({
  provider: PREPARED_PROVIDER,
  prepare: async ({
    view,
    company,
    pool,
    queryGateway,
    sourceId,
    partIds,
    remaining,
  }) => {
    const bills = preparedBills(pool, queryGateway);
    const rows: Rows[number][] = [];
    const drafts = new Map<string, Kept>();
    for (const generate of pressesOf(view, partIds)) {
      const { entityId, invoice } = preparedRules(view, generate);
      if (sourceId === PREPARED_DRAFTS_SOURCE) {
        for (let skip = 0; ; skip += AT_ONCE) {
          if (skip >= PREPARED_LIMIT || remaining() <= 1) return TOO_MANY;
          const read = await bills.read(view, generate, company, {
            size: AT_ONCE,
            skip,
            compare: false,
          });
          // Its right ended since it was asked: the part is left out.
          if (!read) break;
          if (read.total > PREPARED_LIMIT) return TOO_MANY;
          for (const draft of read.drafts) {
            drafts.set(draft.documentId, {
              generate,
              draft,
              today: read.today,
            });
            rows.push({
              rowId: draft.documentId,
              values: draftValues(draft, entityId, invoice.item.entityId),
            });
          }
          if (skip + AT_ONCE >= read.total) break;
        }
        continue;
      }
      const left = sourceId === PREPARED_LEFT_SOURCE;
      const read = await bills.read(view, generate, company, {
        size: 1,
        compare: left,
      });
      if (!read) continue;
      rows.push(
        ...(left
          ? await leftRows(
              { view, company, pool, queryGateway },
              read,
              entityId,
            )
          : runRows(read, entityId)),
      );
    }
    kept.set(view, new Map([...(kept.get(view) ?? []), ...drafts]));
    return { kind: 'rows', rows };
  },
  shown: async (at, sourceId, rows) => {
    if (sourceId === PREPARED_DRAFTS_SOURCE) return shownDrafts(at, rows);
    if (sourceId !== PREPARED_LEFT_SOURCE) return new Map();
    const names = await namesOf(
      at,
      rows.map(({ values }) => values[PREPARED_LEFT.record]),
    );
    return new Map(
      rows.map(({ rowId, values }) => [
        rowId,
        { [PREPARED_LEFT.name]: names(values[PREPARED_LEFT.record]) },
      ]),
    );
  },
});

function draftValues(
  draft: PreparedDraft,
  entityId: string,
  documentEntityId: string,
): EngineRow {
  const [first] = draft.charges;
  return {
    [PREPARED.document]: `${documentEntityId} ${draft.documentId}`,
    [PREPARED.record]: `${entityId} ${first!.recordId}`,
    [PREPARED.period]: [
      ...new Set(draft.charges.map((one) => periodWords(one, draft.zone))),
    ].join('; '),
    [PREPARED.from]: draft.charges.map(({ from }) => from).sort()[0]!,
    // An invoice has one currency, and so have all its charges.
    [PREPARED.amount]: centsAmount(
      draft.charges.reduce((sum, { cents }) => sum + BigInt(cents), 0n),
    ),
    [PREPARED.currency]: first!.currency,
    [PREPARED.why]: whyNow(draft),
    [PREPARED.made]: madeByWords(draft),
  };
}

/** One row for each record, or for each credit drafted for it that this person
 * may open; nobody else learns that there is one. */
async function leftRows(
  at: EngineShownAt,
  read: PreparedBillsPage,
  entityId: string,
): Promise<Rows> {
  const rows: Rows[number][] = [];
  for (const { recordId, reason, day, byHand, creditDrafts } of read.left) {
    const row = (more = '', values: EngineRow = {}): Rows[number] => ({
      rowId: `${entityId} ${recordId}${more}`,
      values: {
        [PREPARED_LEFT.record]: `${entityId} ${recordId}`,
        [PREPARED_LEFT.what]: reason,
        [PREPARED_LEFT.byHand]: String(byHand === true),
        [PREPARED_LEFT.day]: day,
        ...values,
      },
    });
    const credits = [];
    for (const credit of creditDrafts ?? [])
      if (await readable(at, credit)) credits.push(credit);
    rows.push(
      ...(credits.length
        ? credits.map((credit) =>
            row(` ${credit.recordId}`, {
              [PREPARED_LEFT.credit]: `${credit.entityId} ${credit.recordId}`,
              [PREPARED_LEFT.creditName]: 'Open the drafted credit',
            }),
          )
        : [row()]),
    );
  }
  return rows;
}
const readOf = async (
  { view, company, queryGateway }: EngineShownAt,
  {
    entityId,
    recordId,
  }: { readonly entityId: string; readonly recordId: string },
  more: Readonly<Record<string, readonly string[]>> = {},
) => {
  const read = pinnedRecordReadQuery(view, entityId);
  if (!read?.legalEntityScope) return undefined;
  const found = await queryGateway
    .invoke(view as never, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: read.queryId,
      arguments: {
        recordId,
        [read.legalEntityScope.operand.parameterId]: company,
        ...more,
      },
    })
    // Not this person's to read.
    .catch(() => null);
  return found?.records[0];
};
const readable = async (
  at: EngineShownAt,
  record: { readonly entityId: string; readonly recordId: string },
) => (await readOf(at, record)) !== undefined;

const NOT_ON =
  'No owner has switched it on yet, so nothing is prepared by itself. Press “Prepare what is due”.';
/** Of a run that still goes, or else of the last one there was. */
function runRows(read: PreparedBillsPage, entityId: string): Rows {
  const going = read.runs.filter((run) => run.stopped === null);
  const runs = going.length ? going : read.runs.slice(0, 1);
  const row = (
    id: string,
    day: string,
    said: string,
    run?: PreparedBillsPage['runs'][number],
  ): Rows[number] => ({
    rowId: `${entityId} ${id}`,
    values: {
      [PREPARED_RUN.day]: day,
      [PREPARED_RUN.type]: entityId,
      [PREPARED_RUN.said]: said,
      [PREPARED_RUN.holder]: run
        ? (run.holder ?? 'a person without a staff name')
        : null,
      [PREPARED_RUN.stopped]: run?.stopped ?? null,
    },
  });
  if (!runs.length) return [row('none', read.today, NOT_ON)];
  return runs.flatMap((run, at) =>
    run.days.length
      ? run.days.map(({ day, words }) =>
          row(`${String(at)} ${day}`, day, words, run),
        )
      : [row(String(at), read.today, 'It has not run yet.', run)],
  );
}

/** Names by `type record`, each asked once; one that may not be read is no name. */
async function namesOf(
  { view, company, queryGateway }: EngineShownAt,
  named: readonly (string | null | undefined)[],
): Promise<(of: string | null | undefined) => string | null> {
  const byType = Map.groupBy(
    [...new Set(named.flatMap((one) => one ?? []))],
    (one) => one.split(' ')[0]!,
  );
  const found = new Map<string, string>();
  for (const [entityId, all] of byType) {
    const ids = all.map((one) => one.split(' ')[1]!);
    await Promise.all(
      Array.from({ length: PAGE_AT_ONCE }, async (_, part) => {
        for (const [id, name] of await readRecordLabels(
          queryGateway,
          view as never,
          entityId,
          ids.filter((__, at) => at % PAGE_AT_ONCE === part),
          company,
        ))
          if (name !== UNTITLED_RECORD) found.set(`${entityId} ${id}`, name);
      }),
    );
  }
  return (of) => (of ? (found.get(of) ?? null) : null);
}

async function shownDrafts(
  at: EngineShownAt,
  rows: readonly { readonly rowId: string; readonly values: EngineRow }[],
): Promise<ReadonlyMap<string, EngineRow>> {
  const { view, company, pool, queryGateway } = at;
  const own = kept.get(view);
  const known = rows.flatMap(({ rowId }) => own?.get(rowId) ?? []);
  const bills = preparedBills(pool, queryGateway);
  const compared = new Map<string, PreparedDraft>();
  for (const [generate, some] of Map.groupBy(known, (one) => one.generate))
    for (const draft of await bills.compared(
      view,
      generate,
      company,
      some.map((one) => one.draft),
    ))
      compared.set(draft.documentId, draft);
  // The invoice as this person may read it: whom it is for, and its date.
  const invoices = new Map(
    await Promise.all(
      known.map(async ({ generate, draft: { documentId } }) => {
        const { invoice } = preparedRules(view, generate);
        const { counterpartyRelationId, posting, entityId } = invoice.item;
        const record = await readOf(
          at,
          { entityId, recordId: documentId },
          { relationTargets: [counterpartyRelationId] },
        );
        const day = posting && record?.values[posting.documentDateFieldId];
        return [
          documentId,
          {
            party:
              record?.relationLabels?.[counterpartyRelationId]?.recordId ??
              null,
            relationId: counterpartyRelationId,
            day: typeof day === 'string' ? day.slice(0, 10) : null,
          },
        ] as const;
      }),
    ),
  );
  const storage = await storageOf(pool, view);
  const partyOf = (documentId: string) => {
    const { party, relationId } = invoices.get(documentId) ?? {};
    const type = storage.relations.find(
      (one) => one.relationId === relationId,
    )?.targetEntityId;
    return party && type ? `${type} ${party}` : null;
  };
  const names = await namesOf(at, [
    ...rows.map(({ rowId }) => partyOf(rowId)),
    ...rows.map(({ values }) => values[PREPARED.record]),
  ]);
  return new Map(
    known.map(({ draft: { documentId }, today }) => {
      const draft = compared.get(documentId)!;
      const later = notYet(draft, today);
      return [
        documentId,
        {
          [PREPARED.customer]: names(partyOf(documentId)),
          [PREPARED.recordName]: names(
            rows.find(({ rowId }) => rowId === documentId)?.values[
              PREPARED.record
            ],
          ),
          [PREPARED.dated]: invoices.get(documentId)?.day ?? null,
          [PREPARED.note]:
            [...changedWords(draft), ...(later ? [later] : [])].join(' ') ||
            null,
          [PREPARED.can]: String(!draft.stale && !later),
        },
      ];
    }),
  );
}
