/**
 * BUTTON-ACTS-1: the buttons an engine's own change writes into the design.
 * Apart from the patch language, so that the kinds it is made of can use it.
 */
import {
  layoutDigest,
  type LayoutDefinition,
} from '../../../canonical-model/src/layout.js';
import {
  stepOptions,
  type PopupRevision,
} from '../../../canonical-model/src/popup-actions.js';
import {
  buttonOffers,
  type StepEngineKind,
} from '../../../canonical-model/src/step-catalog.js';
import { type Json, list } from './shared.js';

/** An ID that is the same whenever the same change is applied again. */
const fixedUuid = (of: unknown): string => {
  const hex = layoutDigest({ of });
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/** Every page in use that shows records of the type. */
const listsAndPagesOf = (authored: Json, entityId: string) => {
  const queries = new Set(
    list(authored, 'queries').flatMap((query) =>
      (query.sourceEntity as Json | undefined)?.targetId === entityId
        ? [query.queryId]
        : [],
    ),
  );
  return list(authored, 'surfaces').filter(
    (surface) =>
      surface.lifecycle !== 'retired' &&
      queries.has((surface.dataSource as Json | undefined)?.targetId),
  );
};

/**
 * BUTTON-ACTS-1: the change that turns an engine on puts the buttons of its
 * actions into the design, as the member Customize writes for a company's own
 * button. Each is written once for a page: a company that changed it or took it
 * off keeps what it chose.
 */
export function placeEngineButtons(
  authored: Json,
  entityId: string,
  buttons: readonly {
    readonly action: StepEngineKind;
    readonly label?: string;
  }[],
): void {
  const definition = authored as unknown as LayoutDefinition;
  const offers = buttonOffers(definition);
  for (const surface of listsAndPagesOf(authored, entityId)) {
    for (const { action, label } of buttons) {
      const option = stepOptions(definition, surface, offers, false).find(
        ({ engine }) => engine?.kind === action,
      );
      if (!option || option.idle || option.existing.length) continue;
      const surfaceId = String(surface.surfaceId);
      const [namespace, local] = surfaceId.split(':surface.');
      surface.popupActions = [
        ...((surface.popupActions ?? []) as PopupRevision[]),
        {
          schemaVersion: 'v6',
          surface: surfaceId,
          slot: option.slot,
          ...(option.place &&
            option.place !== 'record' && { place: option.place }),
          actionId: `${namespace!}:action.custom_${action.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}_${local!}`,
          revisionId: fixedUuid([surfaceId, action]),
          predecessor: null,
          status: 'active',
          label: { schemaVersion: 'v6', text: label ?? option.label },
          target: option.target,
          inputs: option.fields.map((field) => ({
            schemaVersion: 'v6',
            binding: field.id,
            contractVersion: field.contractVersion,
            source: { schemaVersion: 'v6', kind: 'userEntry' },
          })),
        } satisfies PopupRevision,
      ];
    }
  }
}

/**
 * TICK-ACT-1: the change that turns the engine off again takes off the buttons
 * it wrote, where nobody changed them. One a company made its own stays, idle.
 */
export function removeEngineButtons(
  authored: Json,
  entityId: string,
  actions: readonly StepEngineKind[],
): void {
  for (const surface of listsAndPagesOf(authored, entityId)) {
    const own = surface.popupActions as readonly PopupRevision[] | undefined;
    if (!own) continue;
    const kept = own.filter(
      ({ target, revisionId }) =>
        target.kind !== 'engineAction' ||
        !actions.some(
          (action) =>
            action === target.action &&
            revisionId === fixedUuid([String(surface.surfaceId), action]),
        ),
    );
    if (kept.length) surface.popupActions = kept;
    else delete surface.popupActions;
  }
}
