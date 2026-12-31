/**
 * BOOKS-PARTS-1: what adding a part of an engine to a page, or taking it off,
 * does to ONE design. It is worked out while the change is drafted, stored in
 * it, and only copied ever after. It knows no part by name.
 *
 * A button that was taken off comes back as its own next revision: with the
 * words, the order and the place the company gave it. What stands already is
 * left alone, so nothing is ever there twice.
 */
import type { LayoutDefinition } from '../../canonical-model/src/layout.js';
import {
  enginePart,
  engineParts,
  type EnginePart,
} from '../../canonical-model/src/engine-parts.js';
import {
  engineCatalogue,
  type EngineCatalogue,
} from '../../canonical-model/src/engine-sources.js';
import {
  hasRoomForButton,
  stepOptions,
  type PopupOption,
  type PopupRevision,
} from '../../canonical-model/src/popup-actions.js';
import {
  partPages,
  placedActs,
  placedThingsOf,
} from '../../canonical-model/src/placed-things.js';
import {
  partsAwayOf,
  type PartAway,
} from '../../canonical-model/src/parts-away.js';
import { active, rows, target } from '../../canonical-model/src/record-fact.js';
import { hasSource } from '../../canonical-model/src/source-list.js';
import { buttonOffers } from '../../canonical-model/src/step-catalog.js';
import { sourceListSurfaceId } from './apply/source-list-id.js';
import { fixedUuid, plainButton } from './plain-button.js';

type Row = Record<string, unknown>;
type Design = Readonly<Row>;

export interface EnginePartWrites {
  /** Each as it stands from now on: new, back again, or taken off. */
  readonly buttons: readonly PopupRevision[];
  /** The company's lists over the part's sources that come back, or go. */
  readonly lists: readonly string[];
  /** The pages and statements that are placed, or taken off. */
  readonly things: readonly string[];
  /** PARTS-1, TRIAL: its boxes and choices, as this design has them now. */
  readonly away?: PartAway;
}
export interface EnginePartPlan extends EnginePartWrites {
  readonly part: EnginePart;
  /** Acts of another part it needs that come along. */
  readonly along: readonly string[];
  /** Sources whose ready list the company does not have yet. */
  readonly make: readonly string[];
}
export interface EnginePartAsked {
  readonly part: string;
  readonly page?: string | undefined;
  readonly show: boolean;
}

/** What one design is asked, read once however many parts and pages ask it. It
 * is never kept beyond that: a change goes on changing the design. */
export class PartReads {
  readonly design: Design;
  #offers: ReturnType<typeof buttonOffers> | undefined;
  #sources: EngineCatalogue['sources'] | undefined;
  #standing: ReadonlySet<string> | undefined;
  constructor(design: Design, catalogue?: EngineCatalogue) {
    this.design = design;
    this.#sources = catalogue?.sources;
  }
  get offers() {
    return (this.#offers ??= buttonOffers(this.design));
  }
  get sources() {
    return (this.#sources ??= engineCatalogue(this.design).sources);
  }
  get standing() {
    return (this.#standing ??= placedActs(this.design));
  }
}

const buttonsOf = (surface: Row) =>
  (surface.popupActions ?? []) as readonly PopupRevision[];
const actOf = ({ target: of }: PopupRevision) =>
  of.kind === 'engineAction' ? of.action : null;
const pagesNow = (design: Design) => rows(design, 'surfaces').filter(active);

/** The company's own list that the ready one of a source became, if it did. */
const madeList = (
  { design, sources }: PartReads,
  sourceId: string,
): Row | undefined => {
  const label = sources.get(sourceId)?.ready?.[0]?.label;
  const { namespace } = design.package as { readonly namespace: string };
  return label === undefined
    ? undefined
    : (rows(design, 'surfaces') as Row[]).find(
        ({ surfaceId }) => surfaceId === sourceListSurfaceId(namespace, label),
      );
};
/** Lists of the company's own over what the part gives, beside the ready ones. */
export const ownListsOver = (reads: PartReads, part: EnginePart): string[] =>
  pagesNow(reads.design).flatMap((surface) => {
    const list = surface.list as Parameters<typeof hasSource>[0];
    return hasSource(list) &&
      part.lists?.includes(list.source.sourceId) &&
      madeList(reads, list.source.sourceId)?.surfaceId !== surface.surfaceId
      ? [String(surface.label)]
      : [];
  });
const thingsOf = (design: Design, part: EnginePart) => [
  ...partPages(design, part),
  ...(part.statements?.(design) ?? []),
];

/** What it would do, or in words why it cannot be done. */
export function enginePartPlan(
  design: Design,
  { part: partId, page, show }: EnginePartAsked,
  reads = new PartReads(design),
): EnginePartPlan | string {
  const part = enginePart(partId);
  if (!part) return `There is no part “${partId}”. Choose one of the list.`;
  const { acts = [], lists = [], needs = [], label } = part;
  const boxes = part.boxes?.(design) ?? [];
  const choices = part.choices?.(design) ?? [];
  const isAway = partsAwayOf(design).some((one) => one.partId === partId);
  // PARTS-1, TRIAL: a part of boxes and choices alone. One with buttons too is
  // put away with the last of them (design, section 3).
  if (!acts.length && !lists.length && boxes.length + choices.length > 0)
    return isAway !== show
      ? `“${label}” is ${show ? 'there already' : 'not there, so there is nothing to take off'}.`
      : {
          part,
          buttons: [],
          lists: [],
          things: [],
          along: [],
          make: [],
          away: {
            partId,
            label,
            boxes: boxes.map(({ fieldId, fill }) => ({
              fieldId,
              entityId: String(
                target(
                  rows(design, 'fields').find((one) => one.fieldId === fieldId)
                    ?.entity,
                ),
              ),
              ...(fill && { fill }),
            })),
            choices: [...choices],
          },
        };
  const surface = pagesNow(design).find(({ surfaceId }) => surfaceId === page);
  if (acts.length && surface?.surfaceRole !== 'record')
    return `Say on which page of a record “${label}” stands.`;
  if (!acts.length && page !== undefined)
    return `“${label}” has no buttons, so it stands on no page. Leave the page out.`;
  const placed = placedThingsOf(design);
  // A design of before the parts has them all: it says which are to stay, for
  // the version that asks (`acts-that-go.ts`).
  const things = placed
    ? thingsOf(design, part).filter((one) => placed.includes(one) !== show)
    : show
      ? thingsOf(design, part)
      : [];
  const made = lists.map((sourceId) => ({
    sourceId,
    list: madeList(reads, sourceId),
  }));
  if (!show) return takenOff(reads, part, surface, things, made);

  const offered: readonly PopupOption[] = surface
    ? stepOptions(
        design as unknown as LayoutDefinition,
        surface,
        reads.offers,
        false,
      )
    : [];
  const along = needs.filter((act) => !reads.standing.has(act));
  const here: PopupRevision[] = surface ? [...buttonsOf(surface)] : [];
  const buttons: PopupRevision[] = [];
  const noRoom: string[] = [];
  for (const act of [...along, ...acts]) {
    const option = offered.find(({ engine }) => engine?.kind === act);
    // An act this design does not have, or not for these records.
    if (!option || option.idle) continue;
    const mine = here.filter((one) => actOf(one) === act);
    if (mine.some(({ status }) => status === 'active')) continue;
    const before = mine.at(-1);
    const button: PopupRevision = before
      ? {
          ...before,
          // What it was agreed to is what it does today.
          target: option.target as PopupRevision['target'],
          revisionId: fixedUuid([before.revisionId, 'back']),
          predecessor: before.revisionId,
          status: 'active',
        }
      : plainButton(option, option.label);
    if (!hasRoomForButton(here, button)) {
      noRoom.push(option.label);
      continue;
    }
    if (before) here[here.indexOf(before)] = button;
    else here.push(button);
    buttons.push(button);
  }
  if (noRoom.length)
    return `There is no room on this page for ${noRoom.map((one) => `“${one}”`).join(', ')}. Take buttons off it, or choose another page. Nothing was added.`;
  if (
    acts.length &&
    !acts.some((act) => offered.some(({ engine }) => engine?.kind === act))
  )
    return `“${label}” cannot stand on this page. Choose another one.`;
  const back = made.flatMap(({ list }) =>
    list?.lifecycle === 'retired' ? [String(list.surfaceId)] : [],
  );
  const make = made.flatMap(({ sourceId, list }) => (list ? [] : [sourceId]));
  if (
    !buttons.length &&
    !back.length &&
    !make.length &&
    !(placed && things.length)
  )
    return `“${label}” is there already.`;
  return { part, buttons, lists: back, things, along, make };
}

/** It goes from one page; what is of no page goes with the last of them. */
function takenOff(
  { design, standing }: PartReads,
  part: EnginePart,
  surface: Row | undefined,
  things: readonly string[],
  made: readonly { readonly list: Row | undefined }[],
): EnginePartPlan | string {
  const { acts = [], label } = part;
  const isOf = (one: PopupRevision) =>
    one.status === 'active' && acts.includes(actOf(one) ?? '');
  const gone = surface ? buttonsOf(surface).filter(isOf) : [];
  /** Its acts that another page has a button of. */
  const elsewhere = new Set(
    pagesNow(design).flatMap((one) =>
      one === surface
        ? []
        : buttonsOf(one)
            .filter(isOf)
            .map((button) => actOf(button)!),
    ),
  );
  // What another part cannot do without stays, where it stands only here.
  const kept = new Set(
    engineParts().flatMap((other) =>
      other.partId !== part.partId &&
      other.needs?.length &&
      other.acts?.some((act) => standing.has(act))
        ? other.needs
        : [],
    ),
  );
  const buttons = gone
    .filter((one) => !kept.has(actOf(one)!) || elsewhere.has(actOf(one)!))
    .map((one): PopupRevision => ({
      ...one,
      revisionId: fixedUuid([one.revisionId, 'off']),
      predecessor: one.revisionId,
      status: 'retired',
    }));
  const lists = elsewhere.size
    ? []
    : made.flatMap(({ list }) =>
        list && active(list) ? [String(list.surfaceId)] : [],
      );
  const left = elsewhere.size ? [] : things;
  if (!buttons.length && !lists.length && !left.length)
    return `“${label}” does not stand there, so there is nothing to take off.`;
  return { part, buttons, lists, things: left, along: [], make: [] };
}

/** The pages a part can stand on, by type: a design is walked once for all. */
export function enginePartPages({ design, offers }: PartReads): readonly {
  readonly part: EnginePart;
  readonly page?: { readonly surfaceId: string; readonly label: string };
}[] {
  const typeOf = new Map(
    rows(design, 'queries').map((one) => [
      String(one.queryId),
      String(target(one.sourceEntity)),
    ]),
  );
  return engineParts().flatMap((part) => {
    if (!part.acts?.length) return [{ part }];
    return pagesNow(design).flatMap((surface) =>
      surface.surfaceRole === 'record' &&
      offers
        .get(typeOf.get(String(target(surface.dataSource))) ?? '')
        ?.some(({ entry }) => part.acts!.includes(entry.kind))
        ? [
            {
              part,
              page: {
                surfaceId: String(surface.surfaceId),
                label: String(surface.label),
              },
            },
          ]
        : [],
    );
  });
}
