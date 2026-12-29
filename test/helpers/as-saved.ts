/** BUTTON-ACTS-2: a design with one more change, as Save writes that change:
 * with the buttons of the acts it turns on. */
import assert from 'node:assert/strict';

import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  allPopupOptions,
  type PopupRevision,
} from '../../packages/canonical-model/src/popup-actions.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import {
  addPlainButtons,
  applyCustomizationPatches,
  CustomizationPatchSchema,
  withEngineButtons,
} from '../../packages/customization/src/index.js';

type Design = Record<string, unknown>;

export function asSaved(authored: Design, change: unknown): Design {
  const applied = (member: unknown): Design => {
    const done = applyCustomizationPatches(authored, [
      CustomizationPatchSchema.parse(member),
    ]);
    assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
    return done.authored as Design;
  };
  return applied(
    withEngineButtons(
      CustomizationPatchSchema.parse(change),
      authored,
      applied(change),
    ),
  );
}

/** The plain button of an act on the page of a record type, as “Add these
 * buttons” of Customize writes it. */
const plainButton = (
  authored: Design,
  type: string,
  action: StepEngineKind,
): object => {
  const option = allPopupOptions(authored as unknown as LayoutDefinition).find(
    ({ surface, engine }) =>
      engine?.kind === action &&
      [`${type}_detail`, `${type}_list`].includes(
        surface.split(':surface.')[1]!,
      ),
  );
  assert.ok(option, `${type} has no ${action}`);
  return addPlainButtons([option])!;
};
/** That press as one step of a company's set-up. */
export const buttonStep = (type: string, action: StepEngineKind) => ({
  name: `${action} on ${type}`,
  draft: (authored: unknown) => plainButton(authored as Design, type, action),
});
/** The same written into a design: a company that has an engine already gets no
 * button by itself. */
export const placeButtons =
  (...acts: readonly (readonly [type: string, action: StepEngineKind])[]) =>
  (authored: Design): void => {
    for (const [type, action] of acts) {
      const { kind: _kind, ...button } = plainButton(
        authored,
        type,
        action,
      ) as PopupRevision & { readonly kind: string };
      void _kind;
      const page = (authored.surfaces as Design[]).find(
        ({ surfaceId }) => surfaceId === button.surface,
      )!;
      page.popupActions = [
        ...((page.popupActions ?? []) as PopupRevision[]),
        button,
      ];
    }
  };

/** That act on every record page that offers it. */
export const placeEvery =
  (action: StepEngineKind) =>
  (authored: Design): void =>
    placeButtons(
      ...allPopupOptions(authored as unknown as LayoutDefinition).flatMap(
        ({ surface, engine }): (readonly [string, StepEngineKind])[] =>
          engine?.kind === action && surface.endsWith('_detail')
            ? [[surface.split(':surface.')[1]!.slice(0, -7), action]]
            : [],
      ),
    )(authored);

/** What a company makes of buttons it has: words of its own, and moved to the
 * front of the page they stand on. */
export const inOwnWords =
  (
    ...own: readonly (readonly [
      type: string,
      action: StepEngineKind,
      label: string,
      yes: string,
    ])[]
  ) =>
  (authored: Design): void => {
    for (const [type, action, label, yes] of [...own].reverse()) {
      const page = (authored.surfaces as Design[]).find(({ surfaceId }) =>
        String(surfaceId).endsWith(`:surface.${type}_detail`),
      )!;
      const buttons = page.popupActions as PopupRevision[];
      const at = buttons.findIndex(
        ({ target }) =>
          target.kind === 'engineAction' && target.action === action,
      );
      const [button] = buttons.splice(at, 1);
      const text = (words: string) =>
        ({ schemaVersion: 'v6', text: words }) as const;
      buttons.unshift({
        ...button!,
        label: text(label),
        words: { yes: text(yes) },
      });
    }
  };
