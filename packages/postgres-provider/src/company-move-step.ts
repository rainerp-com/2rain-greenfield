import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  COMPANY_MOVE_LINES,
  type CompanyMoveAnswer,
  type CompanyMoveEntryLine,
  type CompanyMoveGateway,
  type CompanyMoveSubject,
} from './company-moves.js';
import type { StepAskLines } from '../../canonical-model/src/asked-shape.js';
import { recordChoices } from './record-choices.js';
import type {
  StepAnswers,
  StepAsking,
  StepDone,
  StepEngine,
  StepPart,
  StepReading,
  StepRefused,
  StepThing,
} from './step-engines.js';

/** The asks of `moveToCompany` in the catalogue. */
const GOODS = 'goods';
/** The lines of the form that say anything, by their number. */
const goodsIn = (answers: StepAnswers) => {
  const lines = new Map<number, Record<string, string>>();
  for (const [key, value] of Object.entries(answers)) {
    const [group, at, ask] = key.split('.');
    if (group !== GOODS || !ask || !value) continue;
    lines.set(Number(at), { ...lines.get(Number(at)), [ask]: value });
  }
  return [...lines].sort(([a], [b]) => a - b);
};

/** The box more that a line has where the two companies follow an item in two
 * ways. It is no ask of the catalogue: a button that stands stays what it is. */
const ARRIVES: StepAskLines = {
  id: GOODS,
  label: 'Goods',
  type: 'lines',
  most: COMPANY_MOVE_LINES,
  asks: [
    {
      id: 'arrives',
      label: 'Number it arrives under',
      type: 'text',
      required: false,
      starts: 'empty',
      maximumLength: 80,
    },
  ],
};

type Preview = Extract<CompanyMoveAnswer, { kind: 'preview' }>;
type Moved = Extract<CompanyMoveAnswer, { kind: 'moved' }>;

/** What is read before the yes, in the general parts of any act. */
function partsOf(shown: Preview, itemType: string): readonly StepPart[] {
  const numbered = shown.lines.some(({ number }) => number !== null);
  const two = shown.lines.some(({ number, arrives }) => number !== arrives);
  const costs = shown.lines.some(({ cost }) => cost !== null);
  const entry = (
    company: string,
    lines: readonly CompanyMoveEntryLine[],
  ): StepPart => ({
    kind: 'table',
    title: `What is booked in ${company}`,
    columns: [
      { label: 'Account' },
      { label: 'Debit', figures: true },
      { label: 'Credit', figures: true },
    ],
    rows: lines.map(({ account, side, amount }) => {
      const said = amount ?? 'not shown to you';
      return [
        account,
        side === 'debit' ? said : '',
        side === 'credit' ? said : '',
      ];
    }),
  });
  const [currency, amount] = shown.total?.split(' ') ?? [];
  return [
    {
      kind: 'table',
      title: `From ${shown.from.name} to ${shown.to.name}`,
      columns: [
        { label: 'Product' },
        ...(two
          ? [
              { label: `Number in ${shown.from.name}` },
              { label: `Number in ${shown.to.name}` },
            ]
          : numbered
            ? [{ label: 'Lot or serial number' }]
            : []),
        { label: 'Quantity', figures: true as const },
        { label: 'From place' },
        { label: 'To place' },
        ...(costs ? [{ label: 'Cost', figures: true as const }] : []),
      ],
      rows: shown.lines.map((line) => [
        { entityId: itemType, recordId: line.item.id, label: line.item.name },
        ...(two
          ? [line.number ?? '', line.arrives ?? '']
          : numbered
            ? [line.number ?? '']
            : []),
        `${line.quantity} ${line.unit}`,
        line.fromPlace.name,
        line.toPlace.name,
        ...(costs ? [line.cost ?? ''] : []),
      ]),
    },
    ...(shown.entries
      ? [
          entry(shown.from.name, shown.entries.from),
          entry(shown.to.name, shown.entries.to),
        ]
      : []),
    ...(currency && amount
      ? [
          {
            kind: 'totals' as const,
            rows: [{ label: 'Cost, the same in both', amount, currency }],
          },
        ]
      : []),
    ...(shown.withheld
      ? [
          {
            kind: 'withheld' as const,
            says: 'What these goods cost is not shown to you.',
          },
        ]
      : []),
    { kind: 'follows', sentences: shown.told },
  ];
}

type Refusal = Extract<CompanyMoveAnswer, { kind: 'refused' }>;
const refusedAs = ({ reason, sentence }: Refusal): StepRefused => ({
  kind: 'refused',
  reason,
  sentence,
});

const doneAs = (moved: Moved): StepDone => {
  const half = (side: 'from' | 'to') => {
    const entry = moved.entryNumbers[side];
    return {
      entityId: moved.documentEntity,
      recordId: side === 'from' ? moved.fromDocument : moved.toDocument,
      company: moved[side].id,
      label: `${side === 'from' ? 'Goods out' : 'Goods in'}: ${moved[side].name}${entry === null ? '' : `, journal entry ${String(entry)}`}`,
    };
  };
  return {
    kind: 'done',
    says: [
      moved.undo
        ? `The move was taken back: the goods left ${moved.from.name} and are in ${moved.to.name} again.`
        : `The goods left ${moved.from.name} and came to ${moved.to.name}.`,
      ...(moved.total === null
        ? []
        : [`Cost: ${moved.total}, the same in both companies.`]),
      ...(moved.undoneBy === null ? [] : ['It was taken back since.']),
    ],
    made: [half('from'), half('to')],
  };
};

/**
 * INTERCO-STOCK-1: the engine half of `moveToCompany` and `takeMoveBack`
 * (`step-catalog.ts`). It turns the answers of the general form into what the
 * engine moves, and what the engine says into the general parts; it decides
 * nothing. `locks` is null, so a move never shares a transaction: it takes the
 * stock keys, records, periods and books of two companies in one order
 * (migration 0384) and writes two journal entries, which the ledger lets one
 * move do.
 */
export function companyMoveEngines({
  moves,
  queryGateway,
}: {
  readonly moves: CompanyMoveGateway;
  readonly queryGateway: SemanticQueryGateway;
}): readonly StepEngine[] {
  const typeOf = (view: RequestRuntimeView, kind: 'item' | 'location') =>
    `${moves.documentType(view)!.split(':')[0]!}:entity.${kind}`;
  const reading = async (
    view: RequestRuntimeView,
    subject: CompanyMoveSubject,
    asked?: (
      wrong: Refusal & { readonly at: NonNullable<Refusal['at']> },
    ) => Promise<StepAsking | StepRefused>,
  ): Promise<StepRefused | StepReading | StepAsking> => {
    const shown = await moves.preview(view, subject);
    if (shown.kind === 'refused')
      return asked && shown.at
        ? asked({ ...shown, at: shown.at })
        : refusedAs(shown);
    if (shown.kind !== 'preview') return { kind: 'refused', reason: 'changed' };
    const { digest, grant } = shown;
    return {
      kind: 'review',
      affectedCompanies: [shown.from.id, shown.to.id],
      parts: partsOf(shown, typeOf(view, 'item')),
      agreed: { digest },
      locks: null,
      proof: grant,
      run: async ({ requestKey, proof }) => {
        if (proof === null) return { kind: 'refused', reason: 'changed' };
        // The engine works all of it out again under its own locks and compares.
        const answer = await moves.confirm(view, subject, {
          requestKey,
          digest,
          token: proof,
        });
        if (answer.kind === 'went')
          return { kind: 'done', says: [answer.sentence] };
        return answer.kind === 'moved'
          ? doneAs(answer)
          : answer.kind === 'refused'
            ? refusedAs(answer)
            : { kind: 'refused', reason: 'changed' };
      },
    };
  };
  /** This person's very press did it already: said before anything else. */
  const did = async (
    view: RequestRuntimeView,
    _thing: StepThing,
    requestKey: string,
  ): Promise<StepDone | null> => {
    const before = await moves.pressed(view, requestKey);
    return before?.kind === 'moved'
      ? doneAs(before)
      : before?.kind === 'went'
        ? { kind: 'done', says: [before.sentence] }
        : null;
  };
  const companies = async (view: RequestRuntimeView) =>
    (await moves.companies(view)).map(({ id }) => id);

  const asking = async (
    view: RequestRuntimeView,
    thing: StepThing,
    answers: StepAnswers,
    search: StepAnswers,
  ): Promise<StepAsking | StepRefused> => {
    const sentence = await moves.lacks(view);
    if (sentence !== null)
      return { kind: 'refused', reason: 'refused', sentence };
    const [item, place] = [typeOf(view, 'item'), typeOf(view, 'location')];
    // Two numbers only where the two companies follow one of the goods apart.
    const {
      companies: own,
      byCompany,
      apart: two,
    } = await moves.form(
      view,
      { from: answers.from || thing.company || '', to: answers.to || '' },
      [
        ...goodsIn(answers).flatMap(([, line]) => line.item ?? []),
        ...(thing.entityId === item && thing.recordId ? [thing.recordId] : []),
      ],
    );
    const starts = {
      ...(own.some(({ id }) => id === thing.company) && {
        from: thing.company!,
      }),
      ...(thing.entityId === place && { fromPlace: thing.recordId! }),
      ...(thing.entityId === item && { [`${GOODS}.0.item`]: thing.recordId! }),
    };
    const choices = (type: string, keys: readonly string[]) =>
      recordChoices(
        queryGateway,
        view,
        type,
        keys.flatMap((key) => search[key]?.trim() || []),
        keys.flatMap(
          (key) => answers[key] || (starts as StepAnswers)[key] || [],
        ),
      );
    const lines = [
      ...new Set([
        ...Object.keys(answers),
        ...Object.keys(search),
        ...Object.keys(starts),
      ]),
    ].filter((key) => key.startsWith(`${GOODS}.`) && key.endsWith('.item'));
    const named = own.map(({ id, name }) => ({ id, label: name }));
    return {
      kind: 'ask',
      parts: [],
      starts,
      choices: {
        from: named,
        to: named,
        fromPlace: await choices(place, ['fromPlace']),
        toPlace: await choices(place, ['toPlace']),
        [`${GOODS}.item`]: await choices(item, lines),
      },
      hints: [
        'The goods go at what they cost. There is no price and no sale: for that, make an invoice.',
        'One line for each lot or serial number.',
        ...(two
          ? [
              'One of the two companies follows some of these goods by number and the other does not, or not in the same way. “Number it arrives under” is their number in the company they come to.',
            ]
          : []),
      ],
      ...(byCompany && !two && { closed: { [`${GOODS}.arrives`]: '' } }),
      problem: null,
    };
  };

  return [
    Object.freeze({
      kind: 'moveToCompany',
      may: async (
        view: RequestRuntimeView,
        _thing: StepThing,
        { from, to }: StepAnswers,
      ) => {
        const own = await companies(view);
        return (
          own.length > 1 && [from, to].every((one) => !one || own.includes(one))
        );
      },
      companies,
      // Asked only where somebody follows an item apart: else nothing is read.
      asks: async (view: RequestRuntimeView) =>
        (await moves.followsApart(view)) ? [ARRIVES] : [],
      read: async (
        view: RequestRuntimeView,
        thing: StepThing,
        answers: StepAnswers,
        { filled, search }: Parameters<StepEngine['read']>[3],
      ) => {
        if (!filled) return asking(view, thing, answers, search);
        const goods = goodsIn(answers);
        if (goods.length > COMPANY_MOVE_LINES)
          return { kind: 'refused', reason: 'refused' } satisfies StepRefused;
        return reading(
          view,
          {
            ask: {
              from: answers.from ?? '',
              to: answers.to ?? '',
              fromPlace: answers.fromPlace ?? '',
              toPlace: answers.toPlace ?? '',
              lines: goods.map(([, { item, quantity, number, arrives }]) => ({
                item: item ?? '',
                quantity: quantity ?? '',
                ...(number && { number }),
                ...(arrives && { arrives }),
              })),
            },
          },
          // A number that is missing or too much is asked at its own box.
          async ({ sentence, at }) => {
            const form = await asking(view, thing, answers, search);
            return form.kind === 'ask'
              ? {
                  ...form,
                  problem: sentence,
                  problemAt: `${GOODS}.${String(goods[at.line]![0])}.${at.side === 'to' ? 'arrives' : 'number'}`,
                }
              : form;
          },
        );
      },
      did,
    } satisfies StepEngine),
    Object.freeze({
      kind: 'takeMoveBack',
      may: async (view: RequestRuntimeView, thing: StepThing) =>
        (await companies(view)).length > 1 &&
        (await moveOf(view, thing)) !== null,
      // Only on a document that is half of a move that still stands.
      there: async (view: RequestRuntimeView, thing: StepThing) => {
        const move = await standing(view, thing);
        return move ? {} : null;
      },
      read: async (view: RequestRuntimeView, thing: StepThing) => {
        const move = await moveOf(view, thing);
        return move === null
          ? { kind: 'refused' as const, reason: 'notFound' }
          : reading(view, { undoes: move });
      },
      did,
    } satisfies StepEngine),
  ];

  async function moveOf(
    view: RequestRuntimeView,
    { entityId, recordId }: StepThing,
  ): Promise<string | null> {
    if (!entityId || !recordId) return null;
    const half = await moves.ofDocument(view, entityId, recordId);
    // Who holds one of the two companies is not told which move it is.
    return half && 'moveId' in half ? half.moveId : null;
  }
  async function standing(view: RequestRuntimeView, thing: StepThing) {
    const id = await moveOf(view, thing);
    const move = id === null ? null : await moves.read(view, id);
    return move?.kind === 'moved' && !move.undo && move.undoneBy === null
      ? move
      : null;
  }
}
