/**
 * BUTTON-ACTS-1: what a change says of engines' buttons is worked out here,
 * while it is DRAFTED, and stored in its bytes. Nothing here runs when a
 * recorded change is applied again.
 */
import {
  layoutDigest,
  type LayoutDefinition,
} from '../../canonical-model/src/layout.js';
import {
  allPopupOptions,
  hasRoomForButton,
  stepOptions,
  type PopupOption,
  type PopupRevision,
} from '../../canonical-model/src/popup-actions.js';
import {
  buttonOffers,
  type StepEngineKind,
} from '../../canonical-model/src/step-catalog.js';
import { costPlanMover } from './apply/declare-cost-plan.js';
import { engineButtonProblem } from './apply/popup.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';

type Json = Record<string, unknown>;
type Design = object;
interface Written {
  readonly action: StepEngineKind;
  readonly label?: string;
}

/** The buttons a change that turns an engine on brings along, by the record type
 * whose pages get them; none for every other change. */
function broughtBy(
  member: SingleCustomizationPatch,
  design: Design,
): readonly {
  readonly entityId: string;
  readonly buttons: readonly Written[];
}[] {
  switch (member.kind) {
    case 'declareNumbering':
      return [
        { entityId: member.entity, buttons: [{ action: 'giveNumbers' }] },
      ];
    case 'declareTimeCorrections':
      return [
        {
          entityId: member.entity,
          buttons: [{ action: 'correctTime' }, { action: 'removeTime' }],
        },
      ];
    case 'declareCostPlan': {
      const mover = costPlanMover(design as Json, member.entity);
      return mover
        ? [
            {
              entityId: mover.lineEntity,
              buttons: [{ action: 'moveLine', label: mover.label }],
            },
          ]
        : [];
    }
    // INTERCO-BILL-1: one on the invoice, one on whom the papers are with.
    case 'declareOwnCompanyBills':
      return member.show
        ? [
            {
              entityId: member.invoice,
              buttons: [{ action: 'makeBillThere' }],
            },
            ...[...buttonOffers(design)]
              .filter(([, offers]) =>
                offers.some(({ entry }) => entry.kind === 'nameOwnCompany'),
              )
              .map(([entityId]) => ({
                entityId,
                buttons: [{ action: 'nameOwnCompany' as const }],
              })),
          ]
        : [];
    default:
      return [];
  }
}
const bringsButtons = (member: SingleCustomizationPatch) =>
  member.kind === 'declareNumbering' ||
  member.kind === 'declareTimeCorrections' ||
  member.kind === 'declareCostPlan' ||
  member.kind === 'declareOwnCompanyBills';

const eachMember = (
  change: CustomizationPatch,
  map: (member: SingleCustomizationPatch) => SingleCustomizationPatch,
): CustomizationPatch => {
  if (change.kind !== 'changeSet') return map(change);
  const patches = change.patches.map(
    (member) => map(member as SingleCustomizationPatch) as typeof member,
  );
  return patches.every((member, at) => member === change.patches[at])
    ? change
    : { ...change, patches };
};

/** An author sends no such buttons: they are written below. */
export const withoutEngineButtons = (
  change: CustomizationPatch,
): CustomizationPatch =>
  eachMember(change, (member) => {
    if (!bringsButtons(member) || !('buttons' in member)) return member;
    const { buttons: _buttons, ...rest } = member;
    void _buttons;
    return rest as SingleCustomizationPatch;
  });

/** An ID that is the same however often the same change is drafted. */
const fixedUuid = (of: unknown): string => {
  const hex = layoutDigest({ of });
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/** A button as the platform words it: every question is asked. */
const plainButton = (
  option: PopupOption,
  label: string,
): PopupRevision & {
  target: Extract<PopupRevision['target'], { kind: 'engineAction' }>;
} => {
  if (option.target.kind !== 'engineAction')
    throw new Error('Only an engine’s action has a button written for it.');
  const { action } = option.target;
  const [namespace, local] = option.surface.split(':surface.');
  return {
    schemaVersion: 'v6',
    surface: option.surface,
    slot: option.slot,
    ...(option.place && option.place !== 'record' && { place: option.place }),
    actionId: `${namespace!}:action.custom_${action.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}_${local!}`,
    revisionId: fixedUuid([option.surface, action]),
    predecessor: null,
    status: 'active',
    label: { schemaVersion: 'v6', text: label },
    target: option.target,
    inputs: option.fields.map((field) => ({
      schemaVersion: 'v6',
      binding: field.id,
      contractVersion: field.contractVersion,
      source: { schemaVersion: 'v6', kind: 'userEntry' },
    })),
  };
};

/** The pages of a record type, with what engines offer on each. */
const pagesOf = (design: Design, entityId: string) => {
  const definition = design as LayoutDefinition;
  const offers = buttonOffers(definition);
  return definition.surfaces.flatMap((surface) => {
    const query = definition.queries.find(
      ({ queryId }) =>
        queryId ===
        (surface.dataSource as { targetId?: string } | undefined)?.targetId,
    );
    const of = (query?.sourceEntity as { targetId?: string } | undefined)
      ?.targetId;
    return of === entityId && surface.lifecycle !== 'retired'
      ? [{ surface, options: stepOptions(definition, surface, offers, false) }]
      : [];
  });
};

/**
 * The change with the buttons its engines bring written into it, worked out from
 * the design it leads to (`candidate`, with or without these buttons in it).
 * Each is written once for a page: where the live design has one already,
 * renamed or taken off, or its place is full, none is written.
 */
export function withEngineButtons(
  change: CustomizationPatch,
  live: Design,
  candidate: Design,
): CustomizationPatch {
  const written = new Set<string>();
  return eachMember(withoutEngineButtons(change), (member) => {
    const brought = bringsButtons(member) ? broughtBy(member, candidate) : [];
    if (!brought.length) return member;
    const before = new Set(
      (live as LayoutDefinition).surfaces.flatMap((surface) =>
        ((surface.popupActions ?? []) as readonly PopupRevision[]).flatMap(
          ({ target, surface: page }) =>
            target.kind === 'engineAction' ? [`${page} ${target.action}`] : [],
        ),
      ),
    );
    const buttons = brought.flatMap(({ entityId, buttons: wanted }) =>
      pagesOf(candidate, entityId).flatMap(({ surface, options }) => {
        const mine: PopupRevision[] = [];
        for (const { action, label } of wanted) {
          const option = options.find(({ engine }) => engine?.kind === action);
          if (!option || option.idle) continue;
          const button = plainButton(option, label ?? option.label);
          if (
            before.has(`${option.surface} ${action}`) ||
            written.has(button.actionId) ||
            // Another button of the same change does it already.
            option.existing.some(
              ({ revisionId }) => revisionId !== button.revisionId,
            ) ||
            !hasRoomForButton(
              [
                ...((surface.popupActions ?? []) as PopupRevision[]).filter(
                  ({ actionId }) => actionId !== button.actionId,
                ),
                ...mine,
              ],
              button,
            )
          )
            continue;
          written.add(button.actionId);
          mine.push(button);
        }
        return mine;
      }),
    );
    return buttons.length
      ? ({ ...member, buttons } as SingleCustomizationPatch)
      : member;
  });
}

/** What engines offer on a page that never had a button for it: a company that
 * turned an engine on before its buttons were there adds them in one press. */
export const actsWithoutButton = (
  options: readonly PopupOption[],
): PopupOption[] =>
  options
    .filter(
      ({ engine, idle, existing, full }) =>
        engine && !idle && !full && !existing.length,
    )
    // One reviewed change holds a hundred at most.
    .slice(0, 50);

/** One change that adds the plain buttons of these, for one press. */
export function addPlainButtons(
  options: readonly PopupOption[],
): object | null {
  const patches = options.map((option) => ({
    ...plainButton(option, option.label),
    kind: 'addPopupActionRevision' as const,
  }));
  const [only, ...more] = patches;
  if (!only) return null;
  return more.length ? { kind: 'changeSet', patches } : only;
}

/**
 * Why a change's own buttons of engines cannot be drafted as they are, asked of
 * the design they lead to. Asked while drafting only: applying a recorded change
 * never fails for what an engine or a field says by then.
 */
export function engineButtonsProblem(
  change: CustomizationPatch,
  candidate: Design,
): string | null {
  const members = change.kind === 'changeSet' ? change.patches : [change];
  const definition = candidate as LayoutDefinition;
  let options: PopupOption[] | undefined;
  for (const member of members) {
    if (
      member.kind !== 'addPopupActionRevision' ||
      member.target.kind !== 'engineAction' ||
      member.status !== 'active' ||
      // Changed again by a later member of the same change.
      members.some(
        (later) =>
          later.kind === 'addPopupActionRevision' &&
          later.predecessor === member.revisionId,
      )
    )
      continue;
    const { kind: _kind, ...revision } = member;
    void _kind;
    options ??= allPopupOptions(definition);
    const problem = engineButtonProblem(options, revision);
    if (problem) return problem;
  }
  return null;
}
