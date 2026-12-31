import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import type { DocumentGenerationBillableSource } from '../../canonical-model/src/document-generation.js';
import {
  approvalFieldWords,
  stateLabelFromId,
} from '../../runtime/src/approval-card.js';
import type { PressSentence } from '../../runtime/src/press-notes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { briefName } from './docgen-bill.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { recordTable } from './record-table.js';
import { fieldLabel } from './supplied-line-words.js';

/**
 * COLLECT-SAYS-1: Collect finds a record by its customer, its currency and the
 * day it was earned. One where any of them is empty can be billed, is on no
 * bill, and no press would ever find it. The press bills none of these; it
 * says which they are.
 *
 * - An empty day or currency is told for a record of this customer alone.
 * - A record without a customer may be anybody's: one sentence for all.
 * - Whoever may not read the type is told neither a name nor a number. Who may
 *   read it may open each of its records: no role is kept to its own records
 *   of a type that a button bills (`role-reads.ts`).
 * - Looked up are at most `LOOKED_UP` of each of the two in a record type;
 *   what is beyond them is said to be there, never counted.
 */
const LOOKED_UP = 50;
/** Records told in a sentence of their own, over the whole press. A refusal has
 * less room than a note: there it is as many as leave the others counted. */
export const IN_FULL = 5;
/** Names in the one sentence about records without a customer. */
const NAMED = 3;

/** A billable record type, with its columns as a press quotes them. */
export interface BlankSource {
  readonly src: DocumentGenerationBillableSource;
  readonly entity: StorageTargetPayloadV1['entities'][number];
  readonly company: string;
  readonly state: string;
  readonly party: string;
  readonly currency: string | undefined;
  readonly earned: string;
  readonly name: string | undefined;
  /** The records of this type that stand on a bill, or on a draft of one. */
  readonly billed: readonly string[];
}

interface BlankRow {
  readonly name: string | null;
  readonly state: string;
  readonly currency: string | null;
  readonly nobody: boolean;
  readonly no_day: boolean;
  readonly no_currency: boolean;
}
type Blank = BlankRow & { readonly source: BlankSource };

const PLAIN =
  'Something that can be billed is on no bill, because a value it is found by is empty. Ask someone who may read the records billed here.';

const quoted = (text: string) => `“${text}”`;
const anyOf = (labels: Iterable<string>) =>
  [...new Set(labels)].map(quoted).join(' or ');

/** What was found, said with so many records in full and the rest by number. */
export interface BlankSaid {
  readonly sentences: (inFull: number) => readonly PressSentence[];
  /** The names in them, as they stand there. */
  readonly names: readonly string[];
}
export const NOTHING_BLANK: BlankSaid = { sentences: () => [], names: [] };

export async function blankBillables(
  client: PoolClient,
  asked: {
    readonly view: RequestRuntimeView;
    readonly tenantId: string;
    readonly environmentId: string;
    readonly company: string;
    readonly party: string;
    readonly currency: string;
    readonly sources: readonly BlankSource[];
    /** The record types the person may read. */
    readonly readable: ReadonlySet<string>;
  },
): Promise<BlankSaid> {
  const { view, currency } = asked;
  const found: Blank[] = [];
  /** Where more were there than were looked up. */
  const more = { nobody: false, mine: false };
  await withModuleRuntimeRole(client, async () => {
    for (const source of asked.sources) {
      const { src, entity } = source;
      const noDay = `s.${source.earned} IS NULL`;
      const noCurrency = source.currency
        ? `coalesce(btrim(s.${source.currency}::text), '') = ''`
        : 'false';
      const some = (nobody: boolean, which: string) =>
        `(SELECT ${source.name ? `s.${source.name}::text` : 'NULL::text'} AS name,
                 s.${source.state}::text AS state,
                 ${source.currency ? `s.${source.currency}::text` : 'NULL::text'} AS currency,
                 ${String(nobody)} AS nobody, ${noDay} AS no_day, ${noCurrency} AS no_currency
            FROM ${recordTable(entity)} s
           WHERE s.tenant_id=$1 AND s.environment_id=$2 AND s.archived_at IS NULL
             AND s.${source.company} = $3
             AND ${which}
             AND s.${source.state} = ANY($5::text[])
             AND s.record_id <> ALL($6::uuid[])
           ORDER BY s.record_id LIMIT ${String(LOOKED_UP + 1)})`;
      const { rows } = await client.query<BlankRow>(
        `${some(false, `s.${source.party} = $4::uuid AND (${noDay} OR ${noCurrency})`)}
         UNION ALL
         ${some(true, `s.${source.party} IS NULL`)}`,
        [
          asked.tenantId,
          asked.environmentId,
          asked.company,
          asked.party,
          [...src.billableStateIds],
          source.billed,
        ],
      );
      for (const nobody of [false, true]) {
        const its = rows.filter((row) => row.nobody === nobody);
        // Of a type this person may not read, not even that there are more.
        if (its.length > LOOKED_UP && asked.readable.has(entity.entityId))
          more[nobody ? 'nobody' : 'mine'] = true;
        for (const row of its.slice(0, LOOKED_UP))
          found.push({ ...row, source });
      }
    }
  });
  if (!found.length) return NOTHING_BLANK;

  const words = approvalFieldWords(view);
  // Asked once for each field: it is looked for on every page.
  const labels = new Map<string, string>();
  const labelOf = ({ entity }: BlankSource, id: string) => {
    const known = labels.get(id);
    if (known !== undefined) return known;
    const shown = fieldLabel(view.projections.surface.payload, id);
    // On no page: the words the company first gave it.
    const label =
      shown === 'another value'
        ? stateLabelFromId(
            id.replace(/:(?:field|relation)\./u, ':state.'),
            entity.entityId,
          )
        : shown;
    labels.set(id, label);
    return label;
  };
  const nameOf = (row: Blank) =>
    briefName(row.name?.trim() ? row.name : 'A record without a name');
  const missing = ({ source, no_day, no_currency }: Blank) => [
    ...(no_day ? [labelOf(source, source.src.earnedFieldId)] : []),
    ...(no_currency && 'fieldId' in source.src.currency
      ? [labelOf(source, source.src.currency.fieldId)]
      : []),
  ];
  const about = (rows: readonly Blank[]) => [
    ...new Set(rows.map(({ source }) => source.entity.entityId)),
  ];

  const told = found.filter(({ source }) =>
    asked.readable.has(source.entity.entityId),
  );
  const mine = told.filter((row) => !row.nobody);
  const inFull = (row: Blank): PressSentence => {
    const its = missing(row).map(quoted);
    const { src } = row.source;
    const kept =
      'code' in src.currency ? src.currency.code : row.currency?.trim();
    const again =
      kept && kept !== currency
        ? `collect it on a bill in ${kept}`
        : 'collect again';
    return {
      text: `${quoted(nameOf(row))} is ${quoted(words(row.state))} and has no ${its.join(' and no ')}, so it is on no bill. Fill in ${its.join(' and ')} and ${again}.`,
      plain: PLAIN,
      about: about([row]),
    };
  };
  const sentences = (full: number): readonly PressSentence[] => {
    const rest = mine.slice(full);
    const one = rest.length === 1 && !more.mine;
    return [
      ...mine.slice(0, full).map(inFull),
      ...(rest.length
        ? [
            {
              text: `${String(rest.length)}${full ? ' more' : ''} ${one ? 'record' : 'records'} of this customer${more.mine ? ', and more beyond them,' : ''} ${one ? 'has' : 'have'} no ${anyOf(rest.flatMap(missing))}, so ${one ? 'it is' : 'they are'} on no bill.`,
              plain: PLAIN,
              about: about(rest),
            },
          ]
        : []),
      ...others,
    ];
  };
  const others: PressSentence[] = [];
  const nobody = told.filter((row) => row.nobody);
  if (nobody.length) {
    const one = nobody.length === 1;
    const left = nobody.length - NAMED;
    const label = anyOf(
      nobody.map(({ source }) =>
        labelOf(source, source.src.counterpartyRelationId),
      ),
    );
    const names = nobody.slice(0, NAMED).map((row) => quoted(nameOf(row)));
    const further = left > 0 ? ` and ${String(left)} more` : '';
    others.push({
      text: `${more.nobody ? 'More than ' : ''}${String(nobody.length)} ${one ? 'record that can be billed has' : 'records that can be billed have'} no ${label}, so ${one ? 'it is' : 'they are'} on no bill: ${names.join(', ')}${more.nobody ? ' and more' : further}. Fill in ${label} and collect again.`,
      plain: PLAIN,
      about: about(nobody),
    });
  }
  // Of a type this person may not read: without a name or a number.
  if (told.length < found.length)
    others.push({ text: PLAIN, plain: PLAIN, about: [] });
  return { sentences, names: told.map(nameOf) };
}
