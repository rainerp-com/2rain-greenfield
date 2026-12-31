/**
 * SCAN-1: a design with buttons a company put on its pages, each written through
 * the same command as the form of Customize. The page is found by its record
 * type and the act by its name in the catalogue.
 */
import {
  allPopupOptions,
  type PopupOption,
} from '../../packages/canonical-model/src/popup-actions.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { base } from './combined-business.js';

export interface OwnButton {
  /** The page it stands on, by its ID. */
  readonly page: string;
  readonly act: string;
  readonly label: string;
  /** The question a scan on this page answers. */
  readonly scanned?: string;
  /** A scan of its record starts it on any page. */
  readonly scannedAnywhere?: true;
  readonly everyPage?: true;
}

/** The change that puts one button on a page of this design. */
export function buttonOn(
  authored: unknown,
  { page, act, label, scanned, scannedAnywhere, everyPage }: OwnButton,
): CustomizationPatch {
  const options = allPopupOptions(
    normalizeApplicationPackage(
      authored as never,
    ) as unknown as LayoutDefinition,
  );
  const option = options.find(
    (one: PopupOption) => one.surface === page && one.engine?.kind === act,
  );
  if (!option) throw new Error(`${page} has no act ${act}`);
  return popupCommand(options, {
    option: popupOptionId(option),
    label,
    ...(everyPage && { everyPage }),
    inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
    ...(scannedAnywhere && { scan: { on: 'record', at: ['anyPage', 'link'] } }),
    ...(scanned && {
      scan: {
        on: 'page',
        fills: option.fields.find(({ id }) => id.endsWith(scanned))!.id,
      },
    }),
  }) as unknown as CustomizationPatch;
}

export function withButtons(
  design: readonly CustomizationPatch[],
  buttons: readonly OwnButton[],
): CustomizationPatch[] {
  const chain = [...design];
  for (const button of buttons) {
    const applied = applyCustomizationPatches(base, chain);
    if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
    chain.push(buttonOn(applied.authored, button));
  }
  return chain;
}
