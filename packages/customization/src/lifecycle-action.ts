import { z } from 'zod';

import { laterLinks } from '../../canonical-model/src/link-later.js';
import { givenValuesOf } from '../../canonical-model/src/record-fact.js';
import { relationLabels } from './relation-labels.js';
import { isTenantId } from './apply/shared.js';

/**
 * LOST-UNIT-1B: one more action of a record type the owner built, between two
 * of its stages or to a new one, which may ask for fields of the record and may
 * share a right the type has already. The Customize form and the change it
 * drafts (`extendLifecycle`) share this list.
 */
type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const active = (row: Row) => row.lifecycle !== 'retired';
const idOf = (value: unknown) => (value as Row | undefined)?.targetId;

export interface LifecycleActionTarget {
  readonly entity: string;
  readonly label: string;
  readonly states: readonly string[];
  /** What it may ask: fields a person fills in. */
  readonly fields: readonly { readonly id: string; readonly label: string }[];
  /** CHANGE-ACT: the actions there are, and what each asks for today. */
  readonly actions?: readonly {
    readonly label: string;
    readonly asks: readonly string[];
    readonly mustFill: readonly string[];
    /** It needs a yes first, so it cannot ask for a link. */
    readonly yes?: true;
  }[];
  /** The right to edit it, which an action may share. */
  readonly editRight?: string;
}
const ASKED = new Set([
  'dateFieldType',
  'textFieldType',
  'booleanFieldType',
  'enumFieldType',
  'integerFieldType',
  'exactDecimalFieldType',
]);

/** CHANGE-ACT: what one action of a design asks for, and what of it has to be
 * filled in whatever the record: fields, and links that may change later. */
export function askingOf(transition: unknown): {
  readonly asks: readonly string[];
  readonly mustFill: readonly string[];
} {
  const move = transition as Row;
  const given = rows(move, 'conditions').filter((c) => c.kind === 'textGiven');
  const asks = [
    ...rows(move, 'argumentFields'),
    ...rows(move.approval, 'argumentFields'),
  ]
    .map((one) => String(idOf(one)))
    .concat(given.flatMap((c) => (c.asks ? [String(c.fieldId)] : [])));
  return {
    asks,
    mustFill: asks.filter((id) =>
      given.some(
        (c) => c.fieldId === id && c.otherwise === 'refuse' && !c.askedWhen,
      ),
    ),
  };
}

export function lifecycleActionTargets(
  design: unknown,
): LifecycleActionTarget[] {
  const words = relationLabels(design);
  const later = laterLinks(design);
  return rows(design, 'stateMachines')
    .filter(active)
    .flatMap((machine) => {
      const entity = String(idOf(machine.entity));
      const type = rows(design, 'entities').find(
        (one) => one.entityId === entity,
      );
      if (!type || !active(type) || !isTenantId(entity)) return [];
      const typedIn = new Set(
        givenValuesOf(design, entity).map(({ fieldId }) => fieldId),
      );
      const edit = rows(design, 'operations').find(
        (op) =>
          active(op) &&
          (op.effect as Row | undefined)?.kind === 'updateRecordEffect' &&
          idOf((op.effect as Row).entity) === entity,
      );
      return [
        {
          entity,
          label: String(type.label ?? entity),
          states: rows(machine, 'states').map((state) => String(state.label)),
          fields: rows(design, 'fields')
            .filter(
              (field) =>
                active(field) &&
                idOf(field.entity) === entity &&
                typedIn.has(String(field.fieldId)) &&
                ASKED.has(String((field.fieldType as Row | undefined)?.kind)),
            )
            .map((field) => ({
              id: String(field.fieldId),
              label: String(field.label ?? field.fieldId),
            }))
            .concat(
              later
                .filter((one) => one.entityId === entity)
                .map(({ relationId: id }) => ({ id, label: words(id) })),
            ),
          actions: rows(machine, 'transitions').map((move) => ({
            label: String(move.label),
            ...askingOf(move),
            ...(move.approval ? { yes: true as const } : {}),
          })),
          ...(edit ? { editRight: String(idOf(edit.permission)) } : {}),
        },
      ];
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

export const LifecycleActionDraft = z.strictObject({
  entity: z.string().min(1).max(180),
  action: z.string().trim().min(1).max(80),
  from: z.string().trim().min(1).max(80),
  to: z.string().trim().min(1).max(80),
  asks: z.array(z.string().min(1).max(180)).max(8).optional(),
  /** CHANGE-ACT: of these, what has to be filled in. */
  mustFill: z.array(z.string().min(1).max(180)).max(8).optional(),
  /** Whoever may edit the record may do it; else it gets a right of its own. */
  sharesEditRight: z.boolean().optional(),
});

export function draftLifecycleAction(
  targets: readonly LifecycleActionTarget[],
  input: unknown,
) {
  const choice = LifecycleActionDraft.parse(input);
  const target = targets.find(({ entity }) => entity === choice.entity);
  if (!target) throw new Error('Choose a listed record type with stages.');
  const known = (label: string) =>
    target.states.find((state) => state.toLowerCase() === label.toLowerCase());
  const from = known(choice.from);
  if (!from)
    throw new Error(
      `Choose the stage it starts in: ${target.states.join(', ')}.`,
    );
  if (choice.asks?.some((id) => !target.fields.some((one) => one.id === id)))
    throw new Error(`Choose listed fields of ${target.label}.`);
  const to = known(choice.to) ?? choice.to;
  return {
    kind: 'extendLifecycle' as const,
    entity: target.entity,
    states: known(choice.to) ? [] : [{ label: choice.to }],
    transitions: [
      {
        label: choice.action,
        from,
        to,
        ...(choice.asks?.length ? { asks: choice.asks } : {}),
        ...(choice.mustFill?.length ? { mustFill: choice.mustFill } : {}),
        ...(choice.sharesEditRight && target.editRight
          ? { right: target.editRight }
          : {}),
      },
    ],
  };
}

/** What the owner and the approver read of an added action. */
export function lifecycleActionSentence(
  target: Pick<LifecycleActionTarget, 'label' | 'fields'>,
  added: {
    readonly label: string;
    readonly from: string;
    readonly to: string;
    readonly asks?: readonly string[];
    readonly mustFill?: readonly string[];
    readonly right?: string;
  },
): string {
  const named = (ids: readonly string[] = []) =>
    ids
      .map((id) => target.fields.find((one) => one.id === id)?.label ?? id)
      .join(', ');
  return `“${added.label}” moves a ${target.label} from ${added.from} to ${added.to}.${added.asks?.length ? ` The person fills in ${named(added.asks)} first, and it is stored with the move.${added.mustFill?.length ? ` Without ${named(added.mustFill)} it is refused.` : ''}` : ''} ${added.right ? `Whoever may edit a ${target.label} may do it; it makes no right of its own.` : 'It gets a right of its own, which nobody has until you give it.'}`;
}

export const ActionAskingDraft = z.strictObject({
  entity: z.string().min(1).max(180),
  action: z.string().trim().min(1).max(80),
  asks: z.array(z.string().min(1).max(180)).max(8),
  mustFill: z.array(z.string().min(1).max(180)).max(8),
});

/** CHANGE-ACT: the form "What an action asks for", as the change it drafts. */
export function draftActionAsking(
  targets: readonly LifecycleActionTarget[],
  input: unknown,
) {
  const choice = ActionAskingDraft.parse(input);
  const target = targets.find(({ entity }) => entity === choice.entity);
  const action = target?.actions?.find(({ label }) => label === choice.action);
  if (!target || !action) throw new Error('Choose a listed action.');
  // What has to be filled in is asked for, whichever box was ticked.
  const asks = [...new Set([...choice.asks, ...choice.mustFill])];
  if (asks.length > 8)
    throw new Error('An action asks for at most eight things.');
  const known = [...target.fields.map(({ id }) => id), ...action.asks];
  if (asks.some((id) => !known.includes(id)))
    throw new Error(`Choose listed fields of ${target.label}.`);
  return {
    kind: 'extendLifecycle' as const,
    entity: target.entity,
    states: [],
    transitions: [],
    asking: [
      {
        action: action.label,
        asks,
        ...(choice.mustFill.length ? { mustFill: choice.mustFill } : {}),
      },
    ],
  };
}

/** What the owner and the approver read where an action that is there asks for
 * something else than before; empty: it asks for the same. */
export function actionAskingSentence(
  type: string,
  action: string,
  nameOf: (id: string) => string,
  before: ReturnType<typeof askingOf>,
  now: ReturnType<typeof askingOf>,
  /** It needs a yes first. */
  yes: boolean,
  /** It has the right to edit the record: whoever does it may edit it too. */
  edits = false,
): string {
  const key = (one: ReturnType<typeof askingOf>) =>
    JSON.stringify([[...one.asks].sort(), [...one.mustFill].sort()]);
  if (key(before) === key(now)) return '';
  const said = (ids: readonly string[], word = 'and') => {
    const names = ids.map((id) => `“${nameOf(id)}”`);
    return names.length < 2
      ? names.join('')
      : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)!}`;
  };
  const gone = before.asks.filter((id) => !now.asks.includes(id));
  const free = now.asks.filter((id) => !now.mustFill.includes(id));
  // A link asks for the right to change it, and is never written over.
  const written = now.asks.filter(
    (id) => !before.asks.includes(id) && !id.includes(':relation.'),
  );
  return [
    now.asks.length
      ? `From today “${action}” on ${type} asks for ${said(now.asks)}.`
      : `From today “${action}” on ${type} asks for nothing.`,
    ...(now.mustFill.length
      ? [
          `${said(now.mustFill)} ${now.mustFill.length > 1 ? 'have' : 'has'} to be filled in: without it “${action}” is refused, wherever it is made. What the record has already counts.`,
        ]
      : []),
    ...(free.length && now.mustFill.length
      ? [`${said(free)} may stay empty.`]
      : []),
    ...(written.length && !edits
      ? [
          `Access change: whoever may do “${action}” writes ${said(written)} with it, also over what is there already, without the right to edit ${type}.`,
        ]
      : []),
    ...(gone.length
      ? [
          `It asks for ${said(gone, 'or')} no more; what was filled in stays on the records.`,
        ]
      : []),
    ...(yes
      ? [
          `Requests for a yes to “${action}” that wait, and a yes that nobody used yet, are taken back when this goes live. Whoever asked reads it on the record and asks again.`,
        ]
      : []),
  ].join(' ');
}
