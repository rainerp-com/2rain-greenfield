/**
 * SHOP-STOCK-1 and LOT-EXPIRY-1 behind the catalogue since BUTTON-ACTS-2: the day
 * a lot is good to, and the one yes that lets an expired lot go out. Both stand
 * on the record of the item. Which items have such days in which company, who may
 * enter one and whether a company lets an expired lot go at all is decided by the
 * database (0306, 0339, 0399), again at the write.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type { lotExpiryScreens } from './lot-expiry-screens.js';
import { readRecordLabels } from './record-labels.js';
import type {
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepRecord,
  StepRefused,
  StepThing,
} from './step-engines.js';

type Lots = Pick<
  ReturnType<typeof lotExpiryScreens>,
  'allow' | 'formDid' | 'mayDate' | 'page' | 'setDate' | 'shown'
>;
type Page = Exclude<Awaited<ReturnType<Lots['page']>>, 'withheld'>;

export function lotEngine(
  act: 'dateLot' | 'allowExpiredLot',
  options: {
    readonly lots: Lots;
    readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  },
): StepEngine {
  const { lots, queryGateway } = options;

  /** The companies of this person in which the lots of this item have a day. */
  const companiesOf = async (
    view: RequestRuntimeView,
    itemId: string | null,
  ) => {
    const { added } = await lots.shown(view);
    return [
      ...new Set(
        added.flatMap(({ company, item, part }) =>
          part === 'lotExpiry' && item && (!itemId || item === itemId)
            ? [company]
            : [],
        ),
      ),
    ];
  };
  const named = async (
    view: RequestRuntimeView,
    entityId: string,
    ids: readonly string[],
  ) => readRecordLabels(queryGateway, view, entityId, ids, '', true);

  const rowsOf = (page: Page) => [
    ...new Map(page.lots.map((lot) => [lot.lot, lot])).values(),
  ];
  const standsAt = (page: Page, lot: string) =>
    page.lots
      .filter((one) => one.lot === lot)
      .map((one) => `${one.quantity} at ${one.place}`)
      .join(', ');

  const read = async (
    view: RequestRuntimeView,
    thing: StepThing,
    answers: StepAnswers,
    { filled }: { readonly filled: boolean },
  ): ReturnType<StepEngine['read']> => {
    const entityId = thing.entityId!;
    const itemId = thing.recordId!;
    const companies = await companiesOf(view, itemId);
    if (!companies.length) return { kind: 'refused', reason: 'itemOff' };
    const company =
      answers.company || (companies.length === 1 ? companies[0]! : '');
    if (company && !companies.includes(company))
      return { kind: 'refused', reason: 'notAllowed' };
    const item: StepRecord = {
      entityId,
      recordId: itemId,
      label: (await named(view, entityId, [itemId])).get(itemId)!,
    };
    const page = company ? await lots.page(view, company, { itemId }) : null;
    if (page === 'withheld') return { kind: 'refused', reason: 'withheld' };
    if (act === 'dateLot' && page && !page.mayDate)
      return { kind: 'refused', reason: 'denied' };
    if (act === 'allowExpiredLot' && page?.rule.refuse)
      return { kind: 'refused', reason: 'refusedHere' };
    const offered = page
      ? rowsOf(page).filter(({ expired }) => act === 'dateLot' || expired)
      : [];
    const lot = offered.find((one) => one.lot === answers.lot);
    const facts: StepPart = {
      kind: 'facts',
      rows: [
        { label: 'Item', value: item },
        ...(page && lot
          ? [
              { label: 'Lot', value: lot.lot },
              { label: 'On hand', value: standsAt(page, lot.lot) },
              { label: 'Good to', value: lot.expires ?? 'no day' },
            ]
          : []),
      ],
    };
    const reason = (answers.reason ?? '').trim();
    const problem = !filled
      ? null
      : !company
        ? 'Say in which company.'
        : !lot
          ? 'Choose the lot.'
          : (act === 'allowExpiredLot' || lot.expires) && reason.length < 3
            ? 'Say why, in 3 to 300 characters.'
            : null;
    if (!filled || problem) {
      const companyNames = await named(
        view,
        entityId.replace(/:entity\..*$/u, ':entity.legal_entity'),
        companies,
      );
      return {
        kind: 'ask',
        parts: [facts],
        starts: {
          ...(companies.length === 1 && { company: companies[0]! }),
          ...(lot?.expires && { expires: lot.expires }),
        },
        choices: {
          company: companies.map((id) => ({
            id,
            label: companyNames.get(id)!,
          })),
          lot: offered.map((one) => ({
            id: one.lot,
            label: one.lot,
            detail: `${one.expires ? `good to ${one.expires}` : 'no day'}, ${standsAt(page!, one.lot)}`,
          })),
        },
        hints: [
          ...(page && !offered.length
            ? [
                act === 'dateLot'
                  ? 'No lot of this item is on hand.'
                  : 'No expired lot of this item is on hand.',
              ]
            : []),
          ...(act === 'dateLot'
            ? [
                'A lot is good to the end of its day. Leave the day empty to take it off. A day that is there changes only with a reason.',
              ]
            : page?.item?.unit
              ? [`It is counted in ${page.item.unit}.`]
              : []),
        ],
        problem,
      };
    }
    const at = { company, itemId, lot: lot!.lot };
    const agreed = {
      ...at,
      shown: lot!.expires,
      expires: answers.expires || null,
      quantity: answers.quantity || null,
      reason,
    };
    const done = async (
      says: string,
      problemOf: Promise<string | null>,
    ): Promise<StepDone | StepRefused> => {
      const sentence = await problemOf;
      return sentence === null
        ? { kind: 'done', says: [says] }
        : { kind: 'refused', reason: 'said', sentence };
    };
    if (act === 'dateLot') {
      const expires = answers.expires || null;
      if (expires === lot!.expires)
        return { kind: 'refused', reason: 'already' };
      return {
        kind: 'review',
        parts: [
          facts,
          {
            kind: 'changes',
            rows: [
              {
                label: `Lot ${lot!.lot} is good to`,
                now: lot!.expires ?? 'no day',
                becomes: expires ?? 'no day',
              },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              ...(expires
                ? [
                    `It is good to the end of that day, and the day is printed beside the lot.${page!.today && expires < page!.today ? ' That day is over, so it does not go out without a yes of its own.' : ''}`,
                  ]
                : ['It has no day any more and is not listed as expiring.']),
              ...(lot!.expires
                ? [
                    'The old day stays in the history of the lot, with your name and the reason.',
                  ]
                : []),
            ],
          },
        ],
        agreed,
        locks: [
          { kind: 'key', key: `northstar.lot-date:${itemId}:${lot!.lot}` },
        ],
        run: ({ requestKey }) =>
          done(
            `Lot ${lot!.lot} is good to ${expires ?? 'no day'} now.`,
            lots.setDate(view, {
              ...at,
              expires,
              reason,
              form: requestKey,
              shown: lot!.expires,
            }),
          ),
      };
    }
    return {
      kind: 'review',
      parts: [
        facts,
        {
          kind: 'follows',
          sentences: [
            `Lot ${lot!.lot} expired on ${lot!.expires!}. Your yes lets ${answers.quantity!}${page!.item?.unit ? ` ${page!.item.unit}` : ''} of it go out all the same.`,
            'It is for one shipment or slip that you confirm yourself within a day, and stays on the page of the lots with your name and the reason.',
            'Nothing is taken from stock now.',
          ],
        },
      ],
      agreed,
      locks: [],
      run: ({ requestKey }) =>
        done(
          `You may take ${answers.quantity!} of lot ${lot!.lot} within a day, on one shipment or slip.`,
          lots.allow(view, {
            ...at,
            expires: lot!.expires!,
            quantity: answers.quantity!,
            reason,
            form: requestKey,
          }),
        ),
    };
  };

  return Object.freeze({
    kind: act,
    companies: (view: RequestRuntimeView) => companiesOf(view, null),
    // It rests on no operation of the release, so this is the whole right: a
    // company of theirs whose lots have days, and for a day the right to bring
    // stock in there. The database asks both again at the write.
    may: async (
      view: RequestRuntimeView,
      thing: StepThing,
      answers: StepAnswers,
    ) => {
      const companies = await companiesOf(view, thing.recordId);
      // No right is missing where the item is off: `read` says that.
      if (!companies.length) return true;
      for (const company of answers.company
        ? companies.filter((one) => one === answers.company)
        : companies)
        if (act === 'allowExpiredLot' || (await lots.mayDate(view, company)))
          return true;
      return false;
    },
    there: async (view: RequestRuntimeView, thing: StepThing) =>
      (await companiesOf(view, thing.recordId)).length ? {} : null,
    read,
    did: async (
      view: RequestRuntimeView,
      _thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      const did = await lots.formDid(view, requestKey);
      if (!did || (did.act === 'allow') !== (act === 'allowExpiredLot'))
        return null;
      return {
        kind: 'done',
        says: [
          did.act === 'allow'
            ? `Your yes for ${did.quantity!} of lot ${did.lot} was given.`
            : `Lot ${did.lot} got the day ${did.expires ?? 'taken off'}.`,
        ],
      };
    },
  });
}
