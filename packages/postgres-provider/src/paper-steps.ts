/**
 * CARD-1: the engine half of what proves a line of a statement: puts a record on the
 * line it belongs to, and takes it off. It reads
 * the record as the person who asks may read it, whatever filled it in: typed, a file, a
 * photo or a mail. Which lines they may see, and whether they may change the record, is
 * the ledger's to say again (`bank_paper_lookup`, `bank_paper_apply`). It knows no card,
 * no receipt and no type by name, and it books and matches nothing.
 */
import type { Pool } from 'pg';

import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { linkLabel } from './page-labels.js';
import { recordLabel, recordLabelFields } from './record-labels.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepAsking,
  StepChoice,
  StepEngine,
  StepRefused,
  StepThing,
} from './step-engines.js';

type Gateway = Pick<SemanticOperationGateway, 'previewTaskEligibility'>;
type Held = Parameters<Gateway['previewTaskEligibility']>[0];

interface Line {
  readonly lineId: string;
  readonly day: string;
  readonly words: string;
  /** Whole minor units, with the sign of the line. */
  readonly amount: string;
  readonly currency: string;
  readonly minorUnit: number;
  readonly account: string;
  readonly papers: number;
  /** This record was asked for from this very line: the undo of that takes it off. */
  readonly asked: boolean;
  readonly alike: boolean;
  readonly apart: number;
  /** The entry this line is booked by, beside what the record brings itself; `no`
   * for who holds the account: they are told that much of the books, and no number. */
  readonly twice: string | null;
}
interface Seen {
  /** What the books have of the record: its entry, `will`, or nothing. Never
   * told to who holds the account. */
  readonly booked: string | null;
  readonly on: readonly Line[];
  readonly lines: readonly Line[];
  readonly open: number;
}
/** Days between a paper and its line that are still taken for one. */
const DAYS = 10;

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const REFUSALS: Readonly<Record<string, string>> = {
  'bank.lineNotThere': 'notThere',
  'bank.paperThere': 'there',
  'bank.paperNotThere': 'notOn',
  'ledger.unavailable': 'notAllowed',
};
const ASKED =
  'This record was asked for from its line. Undo that on the list of what was made from rows, and the line is free again. Nothing was changed.';
const NOT_NOW =
  'This line cannot take this paper now. Ask who matches the bank. Nothing was tied.';
/** One purchase is a cost once: `212 214`, or `212 will`. */
const twiceOf = (detail: string): StepRefused => {
  if (detail === 'no') return refused('twice', NOT_NOW);
  const [line = '', paper = ''] = detail.split(' ');
  return refused(
    'twice',
    paper === 'will'
      ? `This line is booked already as entry ${line}. Records of this type go into the books too, and then it would count twice. Take entry ${line} back first, or match the line with the entry of this record once it is booked. Nothing was tied.`
      : `This line is booked already as entry ${line}. This record is in the books too, as entry ${paper}. Take one of them back first. If the record is a bill that was paid here, match the line with its payment. Nothing was tied.`,
  );
};
const refusalOf = (error: unknown): StepRefused | null => {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 5;
    at = at.cause, depth += 1
  ) {
    const [code = '', detail] = at.message.trim().split(': ');
    if (code === 'bank.countsTwice' && detail) return twiceOf(detail);
    if (code === 'bank.paperNotNow') return twiceOf('no');
    if (code === 'bank.paperAsked') return refused('refused', ASKED);
    const reason = REFUSALS[code];
    if (reason) return refused(reason);
  }
  return null;
};
/** Whole words, so that a name is found whole and in order, or not at all. */
const wordsOf = (text: string) =>
  ` ${text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(' ')} `;
/** Whole minor units as people read them, without a sign. */
const size = (minor: string, places: number): string => {
  const digits = minor.replace('-', '').padStart(places + 1, '0');
  return places
    ? `${digits.slice(0, -places)}.${digits.slice(-places)}`
    : digits;
};
const shown = ({ amount, currency, minorUnit }: Line) =>
  `${size(amount, minorUnit).replaceAll(/\B(?=(?:\d{3})+(?:\.|$))/gu, ',')} ${currency} ${amount.startsWith('-') ? 'out' : 'in'}`;

type Contract = Pick<
  NonNullable<
    Extract<RegisteredOperationDefinition, { tier: 'o0' }>['inputContract']
  >,
  'fields' | 'relationInputs' | 'writableFieldIds'
>;
interface TypeActs {
  readonly entityId: string;
  readonly operationId: string;
  readonly contract: Contract;
}
/** The operation that makes or changes records of each type, and what it takes. */
function actsOf(
  view: RequestRuntimeView,
  kind: 'createRecordEffect' | 'updateRecordEffect',
): readonly TypeActs[] {
  const found = new Map<string, TypeActs>();
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    if (operation.lifecycle !== 'active' || operation.effect.kind !== kind)
      continue;
    const { effect, operationId, inputContract } =
      operation as unknown as TypeActs & {
        readonly effect: { readonly entity: { readonly targetId: string } };
        readonly inputContract?: Contract;
      };
    const entityId = effect.entity.targetId;
    const other = found.get(entityId);
    if (inputContract && (!other || operationId < other.operationId))
      found.set(entityId, { entityId, operationId, contract: inputContract });
  }
  return [...found.values()];
}
/** The links of a type that name somebody who can sign in, and their type. */
export async function personLinksOf(
  pool: Pool,
  view: RequestRuntimeView,
  entityId: string,
): Promise<{
  readonly people: string | null;
  readonly links: readonly StepChoice[];
}> {
  const storage = await storageOf(pool, view);
  const people = storage.accountLinkTarget?.entityId ?? null;
  return {
    people,
    links: storage.relations.flatMap(
      ({ relationId, sourceEntityId, targetEntityId }) =>
        sourceEntityId === entityId && targetEntityId === people
          ? [
              {
                id: relationId,
                label: linkLabel(view, entityId, relationId),
              },
            ]
          : [],
    ),
  };
}

export function paperEngines(options: {
  readonly pool: Pool;
  readonly operationGateway: Gateway;
  readonly queryGateway: SemanticQueryGateway;
}): readonly StepEngine[] {
  const { pool, operationGateway, queryGateway } = options;

  /** What the ledger tells this person; null for who is told nothing. */
  const told = async <T>(
    view: RequestRuntimeView,
    company: string,
    args: Readonly<Record<string, unknown>>,
  ): Promise<T | null> =>
    (
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ told: T | null }>(
            'SELECT platform.bank_paper_lookup($1,$2,$3,$4) AS told',
            [
              company,
              view.release.releaseId,
              view.pointer.fence,
              JSON.stringify(args),
            ],
          ),
        'read committed',
      )
    ).rows[0]!.told;
  const put = async (
    view: RequestRuntimeView,
    company: string,
    operationId: string,
    recordId: string,
    act: 'tied' | 'off',
    lineId: string,
    form: string,
  ) => {
    await withRecordWrite(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query('SELECT platform.bank_paper_apply($1,$2,$3,$4,$5,$6,$7)', [
          company,
          view.release.releaseId,
          view.pointer.fence,
          operationId,
          recordId,
          JSON.stringify({ act, lineId }),
          form,
        ]),
      'read committed',
    );
  };
  /** The record as this person may read it now; null where they may not. */
  const recordOf = async (
    view: RequestRuntimeView,
    { entityId, recordId, company }: StepThing,
  ): Promise<SemanticRecordDto | null> => {
    const query = entityId && pinnedRecordReadQuery(view, entityId);
    if (!query || !recordId) return null;
    try {
      const { records } = await queryGateway.invoke(view as never, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId,
          includeArchived: false,
          ...(query.legalEntityScope && company
            ? { [query.legalEntityScope.operand.parameterId]: company }
            : {}),
        },
      });
      return records[0]?.recordId === recordId ? records[0] : null;
    } catch {
      return null;
    }
  };
  const mayPress = async (
    view: RequestRuntimeView,
    operationId: string | undefined,
    company: string | null,
  ) =>
    Boolean(operationId && company) &&
    (await operationGateway.previewTaskEligibility(
      view as Held,
      [operationId!],
      company,
    )) === 'eligible';
  const editOf = (view: RequestRuntimeView, entityId: string | null) =>
    actsOf(view, 'updateRecordEffect').find((one) => one.entityId === entityId);

  /** What a record says that a line could say too. */
  const saysOf = (record: SemanticRecordDto, contract: Contract) => {
    const kinds = new Map(
      contract.fields.map(({ fieldId, fieldKind }) => [fieldId, fieldKind]),
    );
    const of = (...wanted: readonly string[]) =>
      Object.entries(record.values).flatMap(([fieldId, value]) =>
        wanted.includes(kinds.get(fieldId) ?? '') &&
        typeof value === 'string' &&
        value.trim()
          ? [value.trim()]
          : [],
      );
    const texts = of('textFieldType');
    const currencies = texts.filter((one) => /^[A-Z]{3}$/u.test(one));
    return {
      amounts: of('exactDecimalFieldType', 'moneyFieldType').filter(
        (one) => Number(one) !== 0,
      ),
      days: of('dateFieldType'),
      // A short word is found in every line.
      texts: texts.filter((one) => wordsOf(one).length >= 6),
      ...(currencies.length === 1 && { currency: currencies[0]! }),
    };
  };
  /** Which line is chosen beforehand: the only free one with this amount and
   * near this day, or the only one of them that says what the record says. */
  const best = (
    lines: readonly Line[],
    { texts }: ReturnType<typeof saysOf>,
  ): { readonly line: Line; readonly named: boolean } | null => {
    const fits = lines.filter(
      ({ alike, papers, apart }) => alike && papers === 0 && apart <= DAYS,
    );
    const named = fits.filter(({ words }) =>
      texts.some((one) => wordsOf(words).includes(wordsOf(one))),
    );
    if (named.length === 1) return { line: named[0]!, named: true };
    return fits.length === 1 ? { line: fits[0]!, named: false } : null;
  };

  const did =
    (part: string): NonNullable<StepEngine['did']> =>
    async (view, { company }, requestKey) => {
      const done =
        company &&
        (await told<{ way: string; entityId: string; recordId: string }>(
          view,
          company,
          { did: openedRecordKey(requestKey, part) },
        ));
      return done
        ? {
            kind: 'done',
            says: [SAID[done.way]!],
          }
        : null;
    };

  const onRecord =
    (act: 'tied' | 'off'): StepEngine['read'] =>
    async (view, thing, answers, { filled }) => {
      const { company, entityId, recordId } = thing;
      const edit = editOf(view, entityId);
      if (!company || !entityId || !recordId || !edit)
        return refused('unavailable');
      const record = await recordOf(view, thing);
      if (!record) return refused('notFound');
      const says = saysOf(record, edit.contract);
      const seen = await told<Seen>(view, company, {
        paper: { entityId, recordId },
        amounts: says.amounts,
        days: says.days,
        ...(says.currency && { currency: says.currency }),
      });
      if (!seen) return refused('notAllowed');
      const own = {
        entityId,
        recordId,
        label: recordLabel(record, recordLabelFields(view, entityId)),
      };
      const offered =
        act === 'tied' ? seen.lines : seen.on.filter(({ asked }) => !asked);
      if (!offered.length)
        return {
          kind: 'nothing',
          says:
            act === 'off'
              ? seen.on.length
                ? ASKED
                : 'This record is on no line that you can see.'
              : seen.on.length
                ? 'This record is on its line already, and there is no other line that you can see.'
                : 'There is no line of a statement that you can see here.',
        };
      const first = act === 'tied' ? best(seen.lines, says) : null;
      const alike = offered.filter((one) => one.alike).length;
      const ask: StepAsking = {
        kind: 'ask',
        parts: [
          { kind: 'facts', rows: [{ label: 'Record', value: own }] },
          ...(act === 'tied' && seen.on.length
            ? [
                {
                  kind: 'follows' as const,
                  title: 'It is on already',
                  sentences: seen.on.map(
                    (one) => `${one.day} ${one.words}, ${shown(one)}`,
                  ),
                },
              ]
            : []),
        ],
        starts: {
          ...(first && !seen.on.length && { line: first.line.lineId }),
          ...(act === 'off' &&
            offered.length === 1 && { line: offered[0]!.lineId }),
        },
        choices: {
          line: offered.map((one) => ({
            id: one.lineId,
            label: `${one.day} ${one.words}`,
            detail: [
              shown(one),
              ...(act === 'tied' && one.alike ? ['same amount'] : []),
              ...(act === 'tied' && one.papers ? ['has a paper'] : []),
            ].join(', '),
          })),
        },
        hints:
          act === 'off'
            ? []
            : [
                first
                  ? first.named
                    ? 'One line has this amount, a day near it and its name.'
                    : 'One line has this amount and a day near it. Look at its words.'
                  : alike
                    ? `${String(alike)} lines have this amount. Choose which one it is.`
                    : 'No line has this amount. The nearest days are shown.',
                ...(seen.open > offered.length
                  ? [
                      `The nearest ${String(offered.length)} of ${String(seen.open)} lines are shown.`,
                    ]
                  : []),
              ],
        problem: null,
      };
      if (!filled) return ask;
      const line = offered.find(({ lineId }) => lineId === answers.line);
      if (!line) return refused('notThere');
      if (act === 'tied' && line.twice) return twiceOf(line.twice);
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              { label: 'Record', value: own },
              { label: 'Account', value: line.account },
              { label: 'Day', value: line.day },
              { label: 'Words', value: line.words },
              { label: 'Amount', value: shown(line) },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              ...(act === 'tied' && !line.alike
                ? [
                    'Its amount is not one of this record. Say yes only if you know why, as with a tip or another currency.',
                  ]
                : []),
              ...(act === 'tied' && line.papers
                ? [
                    `${String(line.papers)} more ${line.papers === 1 ? 'record is' : 'records are'} on this line already.`,
                  ]
                : []),
              ...(act === 'tied' && seen.booked
                ? [
                    seen.booked === 'will'
                      ? 'Records of this type go into the books by themselves. Match the line with the entry of this record, and book the line in no other way.'
                      : `This record is in the books as entry ${seen.booked}. Match the line with that entry, or with what paid it, and book the line in no other way.`,
                  ]
                : []),
              'Nothing is booked, and nothing is matched.',
            ],
          },
        ],
        agreed: { recordId, revision: record.revision, line },
        locks: null,
        run: async ({ requestKey }) => {
          try {
            await put(
              view,
              company,
              edit.operationId,
              recordId,
              act,
              line.lineId,
              openedRecordKey(requestKey, 'paper'),
            );
          } catch (error) {
            const why = refusalOf(error);
            if (why) return why;
            throw error;
          }
          return { kind: 'done', says: [SAID[act]!] };
        },
      };
    };

  const ofRecord = (kind: string, act: 'tied' | 'off'): StepEngine =>
    Object.freeze({
      kind,
      may: async (view, thing) =>
        (await mayPress(
          view,
          editOf(view, thing.entityId)?.operationId,
          thing.company,
        )) && (await told(view, thing.company!, { may: true })) !== null,
      did: did('paper'),
      read: onRecord(act),
    } satisfies StepEngine);
  return [ofRecord('tieToLine', 'tied'), ofRecord('takeOffLine', 'off')];
}
const SAID: Readonly<Record<string, string>> = {
  tied: 'The record is on its line.',
  off: 'The record is off its line.',
};
