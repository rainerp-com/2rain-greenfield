/**
 * NEW-BESIDE-1: a pottery, of record types that no line of the program names.
 * Glazes are linked from a plain form, from the lines of a slip and by the
 * button that changes a link of a saved record.
 */
import { linkLaterOffers } from '../../packages/customization/src/change-kinds/declare-link-later.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { composeSteps, type Step } from './three-in-one-setup.js';

export const N = 'northstar.app:';
export const GLAZES = 'custom_glazes';
export const BATCHES = 'custom_batches';
export const SLIPS = 'custom_slips';
export const DRYINGS = 'custom_dryings';
export const AT_DRYING = 'Another glaze';
export const entity = (local: string) => `${N}entity.${local}`;

const type = (label: string, more: readonly object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const linkTo = (from: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(from),
  target: entity(target),
  label,
});
/** Glazes can be added from every form that links to them. */
export const beside = (more: object = {}) => ({
  kind: 'declareNewBeside',
  entity: entity(GLAZES),
  where: 'everywhere',
  asks: [`${N}field.${GLAZES}_colour`],
  ...more,
});

/** A change, or what drafts one from the design before it. */
type Last = object | Step['draft'];
export const newBesideSteps = (last: readonly Last[]): readonly Step[] => [
  ...[
    type('Glazes', [
      { label: 'Colour', type: 'text' },
      { label: 'Kept where', type: 'text' },
    ]),
    type('Batches', [{ label: 'Remark', type: 'text' }]),
    linkTo(BATCHES, GLAZES, 'Glaze'),
    type('Slips'),
    {
      kind: 'addLineTable',
      entity: entity(SLIPS),
      label: 'What goes in',
      fields: [
        { label: 'Note', type: 'text' },
        { label: 'How many', type: 'decimal', scale: 0 },
      ],
    },
    linkTo(`${SLIPS}_lines`, GLAZES, 'Glaze'),
    type('Dryings'),
    linkTo(DRYINGS, GLAZES, 'Glaze'),
  ].map((change, at): Step => ({ name: String(at), draft: () => change })),
  {
    name: 'its glaze may change',
    draft: (authored) => ({
      kind: 'declareLinkLater',
      entity: linkLaterOffers(authored as never).find(
        ({ entityId }) => entityId === entity(DRYINGS),
      )!.entityId,
      links: [`${N}relation.${DRYINGS}_glaze`],
      change: 'yes',
    }),
  },
  {
    name: 'its button',
    draft: (authored) => {
      const option = allPopupOptions(
        authored as unknown as LayoutDefinition,
      ).find(
        ({ engine, surface }) =>
          engine?.kind === 'changeLink' &&
          surface === `${N}surface.${DRYINGS}_detail`,
      )!;
      return popupCommand([option], {
        option: popupOptionId(option),
        label: AT_DRYING,
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry',
        })),
      });
    },
  },
  ...last.map((change, at): Step => ({
    name: `last ${String(at)}`,
    draft:
      typeof change === 'function' ? (change as Step['draft']) : () => change,
  })),
];
export const newBesideDesign = (
  last: readonly Last[] = [beside()],
): readonly CustomizationPatch[] =>
  composeSteps(newBesideSteps(last)).changes.map(({ patch }) => patch);
