import { z } from 'zod';
import {
  engineCatalogue,
  type EngineCatalogue,
  type ProvidedSource,
} from '../../../canonical-model/src/engine-sources.js';
import {
  dayArgumentOf,
  undoesAPress,
  pressedTypeOf,
  readyBeforeOf,
  readyCheckProblem,
  readyKey,
  readyLinksOf,
  readyListOffers,
  readyPressRefusal,
  type ReadyCheck,
  type ReadyListOffer,
} from '../../../canonical-model/src/ready-before.js';
import {
  unplacedThings,
  withoutUnplacedPages,
} from '../../../canonical-model/src/placed-things.js';
import { guardableMachineIds } from '../../../compiler/src/workflows.js';
import { applyReadyBefore } from '../apply/declare-ready-before.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

type Row = Record<string, unknown>;
interface Choice {
  readonly value: string;
  readonly label: string;
}
/** A saved list by one tab, and what a check on it can say. */
export interface ReadyBeforeOffer {
  readonly list: string;
  readonly view?: string;
  readonly label: string;
  /** Why no press can wait for it; then nothing else is offered. */
  readonly why?: string;
  readonly days: readonly Choice[];
  readonly links: readonly Choice[];
  readonly people: readonly Choice[];
  /** The presses that wait for it now. */
  readonly before: readonly string[];
}

/** The persisted member (and the drafter input: the model emits it as is). One
 * check of one press: said again it is changed, with `remove` it is taken off. */
export const ReadyBeforePatch = z.strictObject({
  kind: z.literal('declareReadyBefore'),
  /** The press that waits: an action or an act, by its operation. */
  step: draftId,
  list: draftId,
  view: draftId.optional(),
  /** A day of the list: only rows up to the day of the press. */
  until: draftId.optional(),
  /** A link of the list: only rows that name the record of the press. */
  link: draftId.optional(),
  who: draftId.optional(),
  due: draftId.optional(),
  past: z.literal('yes').optional(),
  remove: z.literal('yes').optional(),
});

const entityLabel = (def: Readonly<Row>, id: string | undefined) =>
  String(
    ((def.entities ?? []) as readonly Row[]).find((one) => one.entityId === id)
      ?.label ?? id,
  );
export const pressLabel = (def: Readonly<Row>, operationId: string): string => {
  const operation = ((def.operations ?? []) as readonly Row[]).find(
    (one) => one.operationId === operationId,
  );
  return operation
    ? `${String(operation.label ?? operationId)} (${entityLabel(def, pressedTypeOf(def, operation as never))})`
    : operationId;
};

/** The presses of a design that can wait, worked out once for all its lists. */
function pressesOf(
  def: Readonly<Row>,
  /** BOOKS-PARTS-1: an act of a part that is not placed is no press here. */
  unplaced: ReadonlySet<string>,
): readonly Choice[] {
  const guardable = guardableMachineIds(def as never);
  return ((def.operations ?? []) as readonly Row[])
    .filter(
      ({ operationId }) =>
        !unplaced.has(String(operationId)) &&
        readyPressRefusal(def, String(operationId), guardable) === null,
    )
    .map(({ operationId }) => ({
      value: String(operationId),
      label: pressLabel(def, String(operationId)),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
/** They are the same for every list, so an offer hands them to the form and does
 * not repeat them where it is written out. */
const presses = new WeakMap<object, readonly Choice[]>();

const choices = (
  columns: readonly { readonly columnId: string; readonly label: string }[],
): readonly Choice[] =>
  columns.map(({ columnId, label }) => ({ value: columnId, label }));

export function readyBeforeOffers(
  whole: Readonly<Row>,
  _past: unknown,
  { sources }: Pick<EngineCatalogue, 'sources'>,
): ReadyBeforeOffer[] {
  const unplaced = unplacedThings(whole, { sources });
  const definition = withoutUnplacedPages(whole, unplaced);
  const can = pressesOf(definition, unplaced);
  if (!can.length) return [];
  const waits = readyBeforeOf(definition);
  const offers = [
    ...readyListOffers(definition, sources).flatMap((list) =>
      offersOf(definition, list, waits),
    ),
    ...refusedLists(definition, sources),
  ].sort((a, b) => a.label.localeCompare(b.label));
  for (const offer of offers) presses.set(offer, can);
  return offers;
}
function offersOf(
  definition: Readonly<Row>,
  { surfaceId, label, views, days, links, columns }: ReadyListOffer,
  waits: ReturnType<typeof readyBeforeOf>,
): ReadyBeforeOffer[] {
  const same = {
    list: surfaceId,
    days: choices(days),
    links: links.map(({ linkId, label: named }) => ({
      value: linkId,
      label: named,
    })),
    people: choices(columns),
  };
  const before = (key: string) =>
    waits
      .filter(({ checks }) => checks.some((one) => readyKey(one) === key))
      .map(({ operationId }) => pressLabel(definition, operationId));
  return views.length
    ? views.map((view) => ({
        ...same,
        view: view.viewId,
        label: `${label}: ${view.label}`,
        before: before(view.viewId),
      }))
    : [{ ...same, label, before: before(surfaceId) }];
}
/** The company's lists over an engine that no press can wait for, each with why:
 * whoever looks for one reads the reason in its place. */
const refusedLists = (
  definition: Readonly<Row>,
  sources: ReadonlyMap<string, ProvidedSource>,
): ReadyBeforeOffer[] =>
  ((definition.surfaces ?? []) as readonly Row[]).flatMap((surface) => {
    const list = surface.list as { readonly source?: unknown } | undefined;
    if (!list?.source || surface.lifecycle === 'retired') return [];
    const why = readyCheckProblem(
      definition,
      { surfaceId: String(surface.surfaceId) },
      sources,
    );
    return why
      ? [
          {
            list: String(surface.surfaceId),
            label: `${String(surface.label)} (not possible)`,
            why,
            days: [],
            links: [],
            people: [],
            before: [],
          },
        ]
      : [];
  });

/** One check, as the approver reads it. */
export function readyCheckWords(
  def: Readonly<Row>,
  operationId: string,
  check: ReadyCheck,
): string {
  const surface = ((def.surfaces ?? []) as readonly Row[]).find(
    (one) => one.surfaceId === check.surfaceId,
  );
  const list = surface?.list as
    | {
        readonly columns: readonly {
          readonly columnId: string;
          readonly label: string;
        }[];
        readonly views: readonly {
          readonly viewId: string;
          readonly label: string;
        }[];
        readonly source?: { readonly sourceId: string };
      }
    | undefined;
  const column = (id: string | undefined) =>
    list?.columns.find(({ columnId }) => columnId === id)?.label;
  const view = list?.views.find(({ viewId }) => viewId === check.viewId);
  const source =
    list?.source && engineCatalogue(def).sources.get(list.source.sourceId);
  const link =
    check.linkId !== undefined && surface
      ? readyLinksOf(def, surface, source).find(
          ({ linkId }) => linkId === check.linkId,
        )?.label
      : undefined;
  const operation = ((def.operations ?? []) as readonly Row[]).find(
    (one) => one.operationId === operationId,
  );
  const day = dayArgumentOf(operation) ? 'the day it is about' : 'today';
  return [
    `“${pressLabel(def, operationId)}” waits until “${String(surface?.label ?? check.surfaceId)}”${view ? `, tab “${view.label}”,` : ''} is empty${link ? `, for the rows that name its record as ${link}` : ', for all rows of the company'}${check.untilColumnId ? `, up to ${day} by “${column(check.untilColumnId) ?? check.untilColumnId}”; a row without that day counts too` : ''}.`,
    'What is open is told to whoever may see that list; who may not see all of it is told so, and cannot do it.',
    check.mayPass
      ? 'Whoever may do it may go past open rows with a reason, which is kept for good.'
      : 'Nobody can go past open rows.',
    ...(undoesAPress(operation)
      ? [
          `“${pressLabel(def, operationId)}” is the way back from another step. A list before it can leave no way back but Customize; better leave it off.`,
        ]
      : []),
  ].join(' ');
}
/** What the approver reads for each check that comes, changes or goes. */
export function readyBeforeSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const all = (def: Readonly<Row>) =>
    new Map(
      readyBeforeOf(def).flatMap(({ operationId, checks }) =>
        checks.map(
          (check) =>
            [
              `${operationId} ${readyKey(check)}`,
              readyCheckWords(def, operationId, check),
            ] as const,
        ),
      ),
    );
  const [before, after] = [all(from), all(to)];
  const tabs = (def: Readonly<Row>) =>
    new Map(
      ((def.surfaces ?? []) as readonly Row[]).flatMap((surface) =>
        (
          (surface.list as { views?: readonly Row[] } | undefined)?.views ?? []
        ).map(
          (view) =>
            [
              String(view.viewId),
              JSON.stringify([view.filters, view.linked, view.conditions]),
            ] as const,
        ),
      ),
    );
  const [had, has] = after.size
    ? [tabs(from), tabs(to)]
    : [new Map(), new Map()];
  return [
    ...[...after]
      .filter(([key, words]) => before.get(key) !== words)
      .map(([, words]) => words),
    // The tab decides what counts, so a change of the tab is a change of the wait.
    ...readyBeforeOf(to).flatMap(({ operationId, checks }) =>
      checks.flatMap((check) =>
        check.viewId !== undefined &&
        before.has(`${operationId} ${readyKey(check)}`) &&
        had.get(check.viewId) !== has.get(check.viewId)
          ? [
              `What “${pressLabel(to, operationId)}” waits for changes with this tab.`,
            ]
          : [],
      ),
    ),
    ...[...before]
      .filter(([key]) => !after.has(key))
      .map(
        ([key]) =>
          `“${pressLabel(from, key.split(' ')[0]!)}” no longer waits for one of its lists. The reasons people gave stay.`,
      ),
  ];
}

const offered = (offer: unknown) => offer as ReadyBeforeOffer;
const possible = (offer: unknown) => offered(offer).why === undefined;
const yes: readonly Choice[] = [{ value: 'yes', label: 'Yes' }];

export const readyBeforeKind = defineChangeKind({
  kind: 'declareReadyBefore',
  upgrade: true,
  takenOff: { holds: ['check'] },
  refusal: {
    code: 'CUSTOMIZE_READY_BEFORE_INVALID',
    repairable: true,
    rules: [
      'declareReadyBefore names a step (the ID of an action a person confirms on a record of one company, of what an engine does on one (taking stock, booking, starting a clock), or of closing or reopening the books), a listed list and its view. until, link, who and due are listed for that list; link only where it leads to the type of the record the press is on. Lists listed with why cannot be used. The same press and list again changes the check; remove "yes" takes it off. It is refused when it changes nothing, for a move the system or a customer makes, for stopping a clock, with past where nobody confirms the step, and for more than 12 lists before one press.',
    ],
  },
  // The step that waits: it goes with the type of its record.
  replayEntity: (patch) => patch.step,
  targets: { key: 'readyBeforeOffers', offers: readyBeforeOffers },
  apply: (authored, patch) => applyReadyBefore(authored, patch),
  drafter: {
    input: ReadyBeforePatch,
    guidance:
      'Hold a step back until a list is empty. "Do not close the month while a bill is not posted", "a job cannot be finished while it has open tasks": step is what waits, list and view the saved list that must be empty. Draft the list first when there is none; what a person has to do is a record type of the company with a list "Not done yet". until, a day of the list, counts only rows up to the day of the press (for closing the books: the month\'s last day). link counts only rows that name the record of the press; without it all rows of the company count, so for a step of one record give it. who and due are told beside each open row. past "yes", only when asked for, lets the person go past open rows with a reason that is kept. It makes no list, sends nothing and gives nobody a right.',
    examples: [
      {
        kind: 'declareReadyBefore',
        step: 'northstar.app:operation.custom_example_finish',
        list: 'northstar.app:surface.custom_example_tasks_list',
        view: 'northstar.app:list_view.custom_example_tasks_open',
        link: 'northstar.app:relation.custom_example_tasks_example',
      },
    ],
  },
  builder: {
    reviewLabel: () => 'Ready before: a step waits until a list is empty',
    fields: [
      {
        name: 'step',
        label: 'What waits',
        control: 'select',
        required: true,
        options: (offer) => presses.get(offer as object) ?? [],
        shown: possible,
      },
      {
        name: 'link',
        label:
          'Which rows (nothing chosen: all rows of the company; else those that name the record of the step)',
        control: 'select',
        options: (offer) => offered(offer).links,
      },
      {
        name: 'until',
        label: 'Only rows up to the day of the step, by this day of the list',
        control: 'select',
        options: (offer) => offered(offer).days,
      },
      {
        name: 'who',
        label: 'Tell who has it, from',
        control: 'select',
        options: (offer) => offered(offer).people,
      },
      {
        name: 'due',
        label: 'Tell until when, from',
        control: 'select',
        options: (offer) => offered(offer).days,
      },
      {
        name: 'past',
        label:
          'May somebody who may do the step go past open rows with a reason that is kept?',
        control: 'select',
        options: () => yes,
        shown: possible,
      },
      {
        name: 'remove',
        label: 'Take this list off the step',
        control: 'select',
        options: (offer) => (offered(offer).before.length ? yes : []),
      },
    ],
    offerInput: (offer) => ({
      list: offered(offer).list,
      ...(offered(offer).view && { view: offered(offer).view }),
    }),
    offerLabel: (offer) =>
      offered(offer).why ??
      `${offered(offer).label}${offered(offer).before.length ? `, waited for by ${offered(offer).before.join(', ')}` : ''}`,
    listed: true,
  },
});
