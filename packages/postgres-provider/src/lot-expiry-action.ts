/**
 * SHOP-STOCK-1 and LOT-EXPIRY-1 behind the catalogue since BUTTON-ACTS-2: the day
 * a lot is good to, and the one yes that lets an expired lot go out. Both stand
 * on the record of the item. Which items have such days in which company, who may
 * enter one and whether a company lets an expired lot go at all is decided by the
 * database (0306, 0339, 0400), again at the write.
 */
import { readLotDays } from '../../canonical-model/src/lot-days-list.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { ONLY_BY_LOT, type lotExpiryScreens } from './lot-expiry-screens.js';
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
            'It is for one paper that you confirm yourself within a day, and stays on the page of the item with your name and the reason.',
            'Nothing is taken from stock now.',
          ],
        },
      ],
      agreed,
      locks: [],
      run: ({ requestKey }) =>
        done(
          `You may take ${answers.quantity!} of lot ${lot!.lot} within a day, on one paper.`,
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

type Setup = Pick<
  ReturnType<typeof lotExpiryScreens>,
  | 'companies'
  | 'mayDate'
  | 'followedIn'
  | 'of'
  | 'page'
  | 'parts'
  | 'readList'
  | 'setDates'
  | 'setPart'
  | 'setRule'
  | 'shown'
>;
const RULES = {
  ask: 'goes out only after a yes with a reason',
  refuse: 'does not go out at all',
} as const;
const saidOr = async (
  says: string,
  write: Promise<string | null>,
): Promise<StepDone | StepRefused> => {
  const sentence = await write;
  return sentence === null
    ? { kind: 'done', says: [says] }
    : { kind: 'refused', reason: 'said', sentence };
};

/**
 * HAND-SCREENS-1: which items have such days in a company, what happens there
 * with an expired lot, and the days of many lots from a list. They stood on a
 * page of their own. An owner alone does the first two, by their own hand;
 * whoever may bring stock in does the third. The database asks it again at the
 * write (0306, 0339).
 */
export function lotSetupEngines(options: {
  readonly lots: Setup;
  readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
}): readonly StepEngine[] {
  const { lots, queryGateway } = options;
  const owner = (view: RequestRuntimeView) => lots.of(view).mayChange();
  const open = async (view: RequestRuntimeView) =>
    (await lots.shown(view)).lotExpiry ? {} : null;
  const notTheirs: StepRefused = { kind: 'refused', reason: 'notAllowed' };
  return [
    {
      kind: 'datesForLots',
      may: owner,
      there: open,
      companies: async (view: RequestRuntimeView) =>
        (await lots.companies(view)).map(({ id }) => id),
      read: async (view, thing, answers, { filled }) => {
        if (!(await owner(view))) return notTheirs;
        const itemId = thing.recordId!;
        const companies = await lots.companies(view);
        const company = companies.find(({ id }) =>
          answers.company
            ? id === answers.company
            : companies.length === 1 || id === thing.company,
        );
        if (answers.company && !company) return notTheirs;
        const now = company
          ? (await lots.parts(view, company.id)).items.has(itemId)
          : false;
        // Said before anything is asked: with days on it already it may go off.
        if (
          company &&
          !now &&
          (await lots.followedIn(view, company.id, itemId)) !== 'batch'
        )
          return { kind: 'refused', reason: 'said', sentence: ONLY_BY_LOT };
        const unsaid = answers.on !== 'yes' && answers.on !== 'no';
        if (!filled || !company || unsaid)
          return {
            kind: 'ask',
            parts: [],
            starts: {
              ...(company && { company: company.id, on: now ? 'yes' : 'no' }),
            },
            choices: { company: companies },
            hints: [
              'Only an item followed by lot can have expiry dates. A lot is good to the end of its day.',
            ],
            // What it is now is known when the company is.
            later: company ? [] : ['on'],
            problem: !filled
              ? null
              : company
                ? 'Say whether its lots have an expiry date.'
                : 'Say in which company.',
          };
        const on = answers.on === 'yes';
        if (on === now)
          return {
            kind: 'nothing',
            says: `Its lots ${now ? 'have' : 'have no'} expiry date in ${company.label} already.`,
          };
        const item = (
          await readRecordLabels(
            queryGateway,
            view,
            thing.entityId!,
            [itemId],
            '',
            true,
          )
        ).get(itemId)!;
        const words = (is: boolean) =>
          is ? 'have an expiry date' : 'have no expiry date';
        return {
          kind: 'review',
          parts: [
            {
              kind: 'facts',
              rows: [
                {
                  label: 'Item',
                  value: {
                    entityId: thing.entityId!,
                    recordId: itemId,
                    label: item,
                  },
                },
                { label: 'Company', value: company.label },
              ],
            },
            {
              kind: 'changes',
              rows: [
                { label: 'Its lots', now: words(now), becomes: words(on) },
              ],
            },
            {
              kind: 'follows',
              sentences: on
                ? [
                    'The day is asked when a lot comes in, and the lot that ends first is offered first.',
                    'An expired lot does not leave without a yes.',
                  ]
                : [
                    'The days that were entered stay in the history of each lot, and count again when this is turned on again.',
                    'Until then nothing stops an old lot from leaving.',
                  ],
            },
          ],
          agreed: { company: company.id, itemId, on },
          locks: null,
          run: () =>
            saidOr(
              `The lots of ${item} ${words(on)} in ${company.label} now.`,
              lots.setPart(view, {
                company: company.id,
                part: 'lotExpiry',
                itemId,
                on,
              }),
            ),
        };
      },
    },
    {
      kind: 'expiredLotRule',
      may: owner,
      there: open,
      read: async (view, thing, answers, { filled }) => {
        if (!(await owner(view))) return notTheirs;
        const company = thing.recordId!;
        const page = await lots.page(view, company, { itemId: null });
        if (page === 'withheld') return { kind: 'refused', reason: 'withheld' };
        const now = page.rule.refuse ? 'refuse' : 'ask';
        const chosen = (['ask', 'refuse'] as const).find(
          (one) => one === answers.expired,
        );
        if (!filled || !chosen)
          return {
            kind: 'ask',
            parts: [],
            starts: { expired: now },
            choices: {
              expired: Object.entries(RULES).map(([id, label]) => ({
                id,
                label,
              })),
            },
            hints: [],
            problem: filled
              ? 'Choose what happens with an expired lot. Nothing was changed.'
              : null,
          };
        if (chosen === now)
          return {
            kind: 'nothing',
            says: `An expired lot ${RULES[now]} here already.`,
          };
        return {
          kind: 'review',
          parts: [
            {
              kind: 'changes',
              rows: [
                {
                  label: 'An expired lot',
                  now: RULES[now],
                  becomes: RULES[chosen],
                },
              ],
            },
          ],
          agreed: { company, expired: chosen },
          locks: null,
          run: () =>
            saidOr(
              `An expired lot ${RULES[chosen]} here now.`,
              lots.setRule(view, company, { refuse: chosen === 'refuse' }),
            ),
        };
      },
    },
    {
      kind: 'dateLotsFromList',
      may: (view, thing) => lots.mayDate(view, thing.recordId!),
      there: open,
      read: async (view, thing, answers, { filled }) => {
        const company = thing.recordId!;
        if (!(await lots.mayDate(view, company)))
          return { kind: 'refused', reason: 'denied' };
        const ask = (problem: string | null) => ({
          kind: 'ask' as const,
          parts: [],
          starts: {},
          choices: {},
          hints: [
            'The item by its name or code, the day as 2027-01-31, with tabs, semicolons or commas between: Sealant; L-17; 2027-01-31.',
            'A lot that has another day is not changed here. All rows are kept, or none.',
          ],
          problem,
        });
        if (!filled) return ask(null);
        const read = readLotDays(answers.rows ?? '');
        if ('problem' in read) return ask(read.problem);
        const found = await lots.readList(view, company, read.rows);
        if ('problem' in found) return ask(found.problem);
        const fresh = found.lots.filter(({ now }) => now === null);
        if (!fresh.length)
          return {
            kind: 'nothing',
            says: 'Every lot of this list has that day already.',
          };
        return {
          kind: 'review',
          parts: [
            {
              kind: 'table',
              title: 'The last day each lot is good',
              columns: [
                { label: 'Item' },
                { label: 'Lot' },
                { label: 'Now' },
                { label: 'After' },
              ],
              rows: found.lots.map((one) => [
                one.item,
                one.lot,
                one.now ?? 'no day',
                one.expires,
              ]),
            },
          ],
          agreed: { company, lots: found.lots },
          locks: null,
          run: () =>
            saidOr(
              `${fresh.length === 1 ? '1 lot got its day' : `${String(fresh.length)} lots got their day`}.`,
              lots.setDates(view, company, fresh),
            ),
        };
      },
    },
  ];
}
