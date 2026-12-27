import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import {
  PopupRevisionSchema,
  type PopupRevision,
} from '../../canonical-model/src/popup-actions.js';
import { rows } from '../../canonical-model/src/record-fact.js';
import {
  STEP_CATALOG,
  stepEffects,
} from '../../canonical-model/src/step-catalog.js';
import {
  MOST_TICKED,
  tickActionProblem,
  tickActionsOf,
  TICK_ACTIONS_LIMIT,
  TICK_ASKS_LIMIT,
  tickButtonKey,
  tickedTypeOf,
  tickedTypes,
  tickLists,
  type TickAction,
  type TickedType,
} from '../../canonical-model/src/tick-actions.js';

/**
 * TICK-ACT-1: the place "ticked rows" of the one button member, as Customize,
 * the assistant and the approver see it. One command for the form and the
 * assistant; the persisted member is `addPopupActionRevision`, as for a button
 * on a record page.
 */
export interface TickedButtonOffer {
  readonly surface: string;
  readonly page: string;
  readonly slot: string;
  readonly type: TickedType;
  /** Every button that is there, also one that is idle now, with why. */
  readonly existing: readonly {
    readonly revision: PopupRevision;
    readonly idle: string | null;
  }[];
}

export const tickedOptionId = (o: Pick<TickedButtonOffer, 'surface'>) =>
  `${o.surface}/tickedRows`;

/** One walk of the design for all lists. */
export function tickedButtonOffers(def: unknown): TickedButtonOffer[] {
  const types = tickedTypes(def);
  return [...tickLists(def)].flatMap(([surface, list]) => {
    const type = tickedTypeOf(types, list);
    const own = (
      rows(list.surface, 'popupActions') as unknown as PopupRevision[]
    ).flatMap((revision) => {
      const { target } = revision;
      return target.kind === 'tickedRows' && revision.status === 'active'
        ? [
            {
              revision,
              idle: tickActionProblem(
                { button: revision.label.text, target },
                type,
              ),
            },
          ]
        : [];
    });
    return type?.entries.length || own.length
      ? [
          {
            surface,
            page: list.label,
            slot: list.slotId,
            type: type ?? { entries: [], fields: [], figures: [] },
            existing: own,
          },
        ]
      : [];
  });
}

const fieldId = z.string().min(5).max(180);
/** What the person or the assistant chooses beside the words of the button. */
export const TickedRowsCommand = z.strictObject({
  action: fieldId,
  together: z.enum(['all', 'each']),
  askOnce: z.array(fieldId).max(TICK_ASKS_LIMIT).optional(),
  askInRow: z.array(fieldId).max(TICK_ASKS_LIMIT).optional(),
  addUp: fieldId.optional(),
});
export interface TickedButtonCommand {
  readonly label: string;
  readonly actionId?: string | undefined;
  readonly predecessor?: string | undefined;
  readonly retire?: boolean | undefined;
  readonly ticked?: z.infer<typeof TickedRowsCommand> | undefined;
}

export function tickedButtonMember(
  offer: TickedButtonOffer,
  command: TickedButtonCommand,
) {
  const schemaVersion = 'v6' as const;
  const kind = 'addPopupActionRevision' as const;
  const prior = offer.existing.find(
    ({ revision }) => revision.actionId === command.actionId,
  )?.revision;
  if (
    (command.actionId && !prior) ||
    (prior?.revisionId ?? '') !== (command.predecessor ?? '')
  )
    throw new Error('The button has changed. Reopen the button editor.');
  const revisionId = randomUUID();
  if (command.retire && prior)
    return {
      ...prior,
      kind,
      revisionId,
      predecessor: prior.revisionId,
      status: 'retired' as const,
    };
  const { ticked } = command;
  const entry = offer.type.entries.find(
    (one) => one.operationId === ticked?.action,
  );
  if (!ticked || !entry)
    throw new Error(
      'Choose what the button does on each ticked row, and whether all rows are done or none, or each by itself.',
    );
  const once = [
    // What the action always needs is asked once, unless it is asked in the row.
    ...entry.mustAsk.filter(
      (id) => !ticked.askOnce?.includes(id) && !ticked.askInRow?.includes(id),
    ),
    ...(ticked.askOnce ?? []),
  ];
  const revision = PopupRevisionSchema.parse({
    schemaVersion,
    actionId:
      prior?.actionId ??
      `${offer.surface.split(':')[0]!}:action.custom_${randomUUID()}`,
    revisionId,
    predecessor: prior?.revisionId ?? null,
    status: 'active',
    surface: offer.surface,
    slot: offer.slot,
    label: { schemaVersion, text: command.label },
    place: 'tickedRows',
    target: {
      schemaVersion,
      kind: 'tickedRows',
      operationId: entry.operationId,
      contractVersion: entry.contractVersion,
      together: ticked.together,
      asks: [
        ...once.map((id) => ({ fieldId: id, per: 'press' })),
        ...(ticked.askInRow ?? []).map((id) => ({ fieldId: id, per: 'row' })),
      ],
      ...(ticked.addUp ? { figureFieldId: ticked.addUp } : {}),
    },
    inputs: [],
  });
  const problem = tickedButtonProblem(offer, revision);
  if (problem) throw new Error(problem);
  return { ...revision, kind };
}

/** Why this very button cannot stand under this list, in words, or null. Asked
 * of the change being saved only: an older button that no longer holds is idle. */
export function tickedButtonProblem(
  offer: TickedButtonOffer | undefined,
  revision: PopupRevision,
): string | null {
  if (revision.target.kind !== 'tickedRows') return null;
  if (!offer || offer.slot !== revision.slot)
    return 'A button for ticked rows stands under a list of records.';
  const others = offer.existing.filter(
    (one) => one.revision.actionId !== revision.actionId,
  );
  const button = revision.label.text;
  if (
    others.some(
      (one) => tickButtonKey(one.revision.label.text) === tickButtonKey(button),
    )
  )
    return `This list has a button “${button}” already. Give this one other words.`;
  if (others.length >= TICK_ACTIONS_LIMIT)
    return `A list has at most ${String(TICK_ACTIONS_LIMIT)} buttons for ticked rows. Take one off first.`;
  return tickActionProblem({ button, target: revision.target }, offer.type);
}

/** The same, asked of a change as it is drafted, whoever wrote it. */
export function newTickedButtonProblem(
  after: unknown,
  revisions: readonly PopupRevision[],
): string | null {
  const own = revisions.filter(
    (one) => one.target.kind === 'tickedRows' && one.status === 'active',
  );
  if (!own.length) return null;
  const offers = tickedButtonOffers(after);
  for (const revision of own) {
    const problem = tickedButtonProblem(
      offers.find((offer) => offer.surface === revision.surface),
      revision,
    );
    if (problem) return problem;
  }
  return null;
}

type Row = Record<string, unknown>;
/** What the approver reads for each button that comes, changes, goes, or can no
 * longer do anything. */
export function tickedButtonSentences(
  from: Readonly<Row>,
  to: Readonly<Row>,
): string[] {
  const [was, is] = [tickActionsOf(from), tickActionsOf(to)];
  if (!was.length && !is.length) return [];
  const offers = new Map(
    tickedButtonOffers(to).map((offer) => [offer.surface, offer]),
  );
  const pages = new Map(
    [...rows(from, 'surfaces'), ...rows(to, 'surfaces')].map((surface) => [
      String(surface.surfaceId),
      String(surface.label),
    ]),
  );
  const labels = new Map(
    rows(to, 'fields').map((field) => [
      String(field.fieldId),
      `“${String(field.label ?? field.fieldId)}”`,
    ]),
  );
  const list = (one: TickAction) =>
    `The list “${pages.get(one.surfaceId) ?? one.surfaceId}”`;
  const said = (one: TickAction, old: TickAction | undefined): string => {
    const { target } = one;
    const entry = offers
      .get(one.surfaceId)
      ?.type.entries.find((e) => e.operationId === target.operationId);
    const nameOf = (id: string) => {
      const own = entry?.ownAsks?.find(({ fieldId }) => fieldId === id);
      return own ? `“${own.label}”` : (labels.get(id) ?? id);
    };
    const asks = (per: 'press' | 'row') =>
      target.asks
        .filter((ask) => ask.per === per)
        .map((ask) => nameOf(ask.fieldId))
        .join(', ');
    const [once, inRow] = [asks('press'), asks('row')];
    return [
      `${list(one)} ${old ? 'changes' : 'gets'} the button “${one.button}” over the ticked rows${old && old.button !== one.button ? `, which was “${old.button}”` : ''}. It does “${entry?.name ?? target.operationId}” on each ticked row, at most ${String(entry?.ticked.most ?? MOST_TICKED)} at a time.${entry ? ` ${[...stepEffects(STEP_CATALOG[entry.kind]), entry.ticked.says].join(' ')}` : ''}`,
      ...(once ? [`The person types ${once} once for all of them.`] : []),
      ...(inRow ? [`The person types ${inRow} in each row.`] : []),
      ...(target.figureFieldId
        ? [
            `The page adds up ${labels.get(target.figureFieldId) ?? target.figureFieldId}.`,
          ]
        : []),
      'They read what will happen to every row, with the totals, and confirm once.',
      target.together === 'all'
        ? 'All of it is done, or none: one refused row stops all of them.'
        : 'Each row is done by itself: a refused one is named, and the others are done.',
      'Each row needs the same right as the action itself. No permission is added.',
    ].join(' ');
  };
  const before = new Map(was.map((one) => [one.actionId, one]));
  const after = new Set(is.map((one) => one.actionId));
  return [
    ...is.flatMap((one) => {
      const old = before.get(one.actionId);
      return old?.revisionId === one.revisionId ? [] : [said(one, old)];
    }),
    ...was
      .filter((one) => !after.has(one.actionId))
      .map(
        (one) =>
          `${list(one)} no longer has the button “${one.button}” over the ticked rows. The action itself stays on the page of each record.`,
      ),
    // It was agreed to as it stood, and this change takes that away from it.
    ...is.flatMap((one) => {
      const idle = offers
        .get(one.surfaceId)
        ?.existing.find((e) => e.revision.actionId === one.actionId)?.idle;
      return idle && before.has(one.actionId)
        ? [`${list(one)}: the button “${one.button}” stops working. ${idle}`]
        : [];
    }),
  ];
}
