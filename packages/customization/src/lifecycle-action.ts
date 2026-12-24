import { z } from 'zod';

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
  /** The right to edit it, which an action may share. */
  readonly editRight?: string;
}
const ASKED = new Set([
  'dateFieldType',
  'textFieldType',
  'booleanFieldType',
  'enumFieldType',
]);

export function lifecycleActionTargets(
  design: unknown,
): LifecycleActionTarget[] {
  return rows(design, 'stateMachines')
    .filter(active)
    .flatMap((machine) => {
      const entity = String(idOf(machine.entity));
      const type = rows(design, 'entities').find(
        (one) => one.entityId === entity,
      );
      if (!type || !active(type) || !isTenantId(entity)) return [];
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
                !field.numbering &&
                ASKED.has(String((field.fieldType as Row | undefined)?.kind)),
            )
            .map((field) => ({
              id: String(field.fieldId),
              label: String(field.label ?? field.fieldId),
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
    target.states.find(
      (state) => state.toLowerCase() === label.toLowerCase(),
    );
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
    readonly right?: string;
  },
): string {
  const asks = (added.asks ?? []).map(
    (id) => target.fields.find((one) => one.id === id)?.label ?? id,
  );
  return `“${added.label}” moves a ${target.label} from ${added.from} to ${added.to}.${asks.length ? ` The person fills in ${asks.join(', ')} first, and it is stored with the move.` : ''} ${added.right ? `Whoever may edit a ${target.label} may do it; it makes no right of its own.` : 'It gets a right of its own, which nobody has until you give it.'}`;
}
