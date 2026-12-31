/**
 * HAND-SCREENS-3: which records of a company take goods from stock, in which
 * stages, by which of their dates, and where the units they book are kept. It
 * stood on a page of its own (PICK-LIST-1). An owner alone says it, by their own
 * hand; the database asks that again at the write (0339).
 */
import { tickedIn } from '../../canonical-model/src/ask-list.js';
import { stateLabelFromId } from '../../runtime/src/approval-card.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { dailyStockScreens } from './daily-stock-screens.js';
import { fieldLabel, optionLabel } from './page-labels.js';
import { typeLabel, UNITS_OFF } from './pick-list-read.js';
import type { PickSource, PickSourceOffer } from './pick-sheet-read.js';
import type { StepAnswers, StepEngine } from './step-engines.js';

type Stock = Pick<
  ReturnType<typeof dailyStockScreens>,
  'of' | 'parts' | 'setPart' | 'sheet' | 'shown'
>;
/** One unit of a type and one way to say where it is kept, as one tick. */
const kept = (unit: string, link: string) => `${unit}~${link}`;

const goneKind = (view: RequestRuntimeView, entityId: string) =>
  `${typeLabel(view, entityId)} (not there any more, or not shown to you)`;
/** The link that counts for a type of unit, as the list reads it: the only one
 * there is, whatever was chosen, unless these units are left off. */
const linkOf = (
  { unitPlaces }: PickSource,
  { entityId, links }: PickSourceOffer['units'][number],
): string | undefined => {
  const chosen = unitPlaces[entityId];
  return chosen !== UNITS_OFF && links.length === 1 ? links[0]!.id : chosen;
};
/** What a choice comes to, to tell two of them apart by more than their words. */
const comesTo = (source: PickSource, offer: PickSourceOffer | undefined) =>
  JSON.stringify([
    source.stages.toSorted(),
    source.dayField,
    (offer?.units ?? []).map((unit) => linkOf(source, unit) ?? null),
  ]);

/** What is chosen for one kind of record, in the words of the pages; and what of
 * it is not in the design any more. */
export function pickSourceWords(
  view: RequestRuntimeView,
  source: PickSource,
  offer: PickSourceOffer | undefined,
) {
  return {
    kind: offer?.label ?? goneKind(view, source.entityId),
    stages: source.stages
      .map(
        (id) =>
          `${optionLabel(view, id) ?? stateLabelFromId(id, source.entityId)}${
            offer && !offer.stages.some((one) => one.id === id)
              ? ' (not there any more)'
              : ''
          }`,
      )
      .join(', '),
    by:
      source.dayField === null
        ? 'No date: every open one, on any day'
        : (offer?.days.find(({ fieldId }) => fieldId === source.dayField)
            ?.label ??
          `${fieldLabel(view, source.dayField) ?? 'A date'}${offer ? ' (not there any more)' : ''}`),
    units: (offer?.units ?? [])
      .map((unit) => {
        const link = linkOf(source, unit);
        return `${unit.label}: ${
          link === UNITS_OFF
            ? 'left off'
            : (unit.links.find(({ id }) => id === link)?.label ??
              'no place known')
        }`;
      })
      .join('; '),
  };
}

export function pickSourceEngine({
  stock,
}: {
  readonly stock: Stock;
}): StepEngine {
  const owner = (view: RequestRuntimeView) =>
    stock.of(view, 'pickList').mayChange();
  return {
    kind: 'takesFromStock',
    may: owner,
    there: async (view) => ((await stock.shown(view)).pickList ? {} : null),
    read: async (view, thing, answers, { filled }) => {
      if (!(await owner(view)))
        return { kind: 'refused', reason: 'notAllowed' };
      const company = thing.recordId!;
      const [chosen, offers] = await Promise.all([
        stock.sheet.sources(view, company),
        stock.sheet.offers(view, company),
      ]);
      const kinds = [
        ...offers.map(({ entityId, label }) => ({ id: entityId, label })),
        // Chosen once, and not in the design any more, or not to be read.
        ...chosen
          .filter((one) => !offers.some((o) => o.entityId === one.entityId))
          .map(({ entityId }) => ({
            id: entityId,
            label: goneKind(view, entityId),
          })),
      ];
      const type = kinds.find(({ id }) => id === answers.type);
      const now = chosen.find(({ entityId }) => entityId === type?.id);
      const offer = offers.find(({ entityId }) => entityId === type?.id);
      const words = (source: PickSource) =>
        pickSourceWords(view, source, offer);
      const starts: StepAnswers = {
        on: now ? 'yes' : 'no',
        stages: (now?.stages ?? []).join(','),
        by: now?.dayField ?? '',
        places: (offer?.units ?? [])
          .flatMap(({ entityId, links }) => {
            const link =
              now?.unitPlaces[entityId] ??
              // Its one link to a place counts already.
              (links.length === 1 ? links[0]!.id : undefined);
            return link ? [kept(entityId, link)] : [];
          })
          .join(','),
      };
      const ask = (problem: string | null) => ({
        kind: 'ask' as const,
        parts: [],
        starts,
        choices: {
          type: kinds,
          stages: (offer?.stages ?? []).map(({ id, takes }) => ({
            id,
            label: `${optionLabel(view, id) ?? stateLabelFromId(id, offer!.entityId)}${takes ? '' : ' (Take is not offered in this stage)'}`,
          })),
          by: (offer?.days ?? []).map(({ fieldId, label }) => ({
            id: fieldId,
            label,
          })),
          places: (offer?.units ?? []).flatMap(({ entityId, label, links }) => [
            ...links.map((link) => ({
              id: kept(entityId, link.id),
              label: `${label}: ${link.label}`,
            })),
            {
              id: kept(entityId, UNITS_OFF),
              label: `${label}: leave them off`,
            },
          ]),
        },
        later: [
          ...(type ? [] : ['on']),
          ...(offer ? [] : ['stages', 'by', 'places']),
          ...(offer && !offer.stages.length ? ['stages'] : []),
          ...(offer && !offer.units.length ? ['places'] : []),
        ],
        hints: kinds.length
          ? [
              'It counts at once, for this company only. Every report on “What is still to be taken from stock” reads it.',
            ]
          : ['No record you may read takes something from stock.'],
        problem,
      });
      if (!filled || !type)
        return ask(filled ? 'Choose a kind of record.' : null);
      // On the first form it is not asked yet: no answer is not a "no".
      if (answers.on !== 'yes' && answers.on !== 'no')
        return ask('Say whether what it needs is taken from stock.');
      const on = answers.on === 'yes';
      if (on && !offer)
        return ask(`“${type.label}”: say No to take it off the list.`);
      const ticked = tickedIn(answers.places ?? '').map((one) => {
        const at = one.indexOf('~');
        return [one.slice(0, at), one.slice(at + 1)] as const;
      });
      if (new Set(ticked.map(([unit]) => unit)).size < ticked.length)
        return ask(
          'Tick one place for each kind of unit, or that they are left off.',
        );
      const next: PickSource = {
        entityId: type.id,
        stages: tickedIn(answers.stages ?? ''),
        dayField: answers.by || null,
        unitPlaces: Object.fromEntries(ticked),
      };
      if (on && offer?.stages.length && !next.stages.length)
        return ask(
          `Tick at least one stage in which “${type.label}” are picked.`,
        );
      const was = now && words(now);
      const becomes = on ? words(next) : undefined;
      if (on ? now && comesTo(now, offer) === comesTo(next, offer) : !now)
        return {
          kind: 'nothing',
          says: on
            ? `“${type.label}” take from stock in just this way already.`
            : `“${type.label}” are not on the list.`,
        };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'changes',
            rows: [
              {
                label: type.label,
                now: was ? 'on the list' : 'not on the list',
                becomes: on ? 'on the list' : 'not on the list',
              },
              ...(
                [
                  ['stages', 'Picked in these stages'],
                  ['by', 'By this date'],
                  ['units', 'Where booked units are kept'],
                ] as const
              ).flatMap(([key, label]) =>
                was?.[key] || becomes?.[key]
                  ? [
                      {
                        label,
                        now: was?.[key] || 'nothing chosen',
                        becomes: becomes?.[key] || 'nothing chosen',
                      },
                    ]
                  : [],
              ),
            ],
          },
        ],
        // Another owner's choice in between is looked at again, not replaced.
        agreed: { company, ...next, on, was: now ?? null },
        locks: null,
        run: async () => {
          // Kept for this company from the first choice on.
          const refused =
            (on && !(await stock.parts(view, company)).pickList
              ? await stock.setPart(view, {
                  company,
                  part: 'pickList',
                  itemId: null,
                  on: true,
                })
              : null) ?? (await stock.sheet.setSource(view, company, next, on));
          return refused === null
            ? {
                kind: 'done',
                says: [
                  on
                    ? `“${type.label}” take from stock as you chose.`
                    : `“${type.label}” are off the list.`,
                ],
              }
            : { kind: 'refused', reason: 'said', sentence: refused };
        },
      };
    },
  };
}
