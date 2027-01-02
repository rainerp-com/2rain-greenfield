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
import { active, rows, target } from '../../canonical-model/src/record-fact.js';
import { hasSource } from '../../canonical-model/src/source-list.js';
import {
  boxId,
  partAwayOf,
  partsAwayOf,
  usedOf,
  type PartAway,
} from '../../canonical-model/src/parts-away.js';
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
  /** PARTS-1: its boxes and answers, as they are put away; or they are back. */
  readonly away?: PartAway | undefined;
  readonly back?: true | undefined;
}
export interface EnginePartPlan extends EnginePartWrites {
  readonly part: EnginePart;
  /** Acts of another part it needs that come along. */
  readonly along: readonly string[];
  /** Sources whose ready list the company does not have yet. */
  readonly make: readonly string[];
}
export interface CompanyPart {
  readonly company: string;
  readonly state: 'chosen' | 'begun';
}
export interface EnginePartAsked {
  readonly companies?: readonly CompanyPart[] | undefined;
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

/** PARTS-1: what of a part is not away yet, with what is: null where nothing of
 * it is there. A box that the design itself retired is read by nobody. */
export function partGoesAway(
  design: Design,
  part: EnginePart,
  /** What was counted for it already (`part-away-count.ts`): it stays so. */
  counted?: PartAway,
): PartAway | null {
  if ((part.width ?? 'design') !== 'design') return null;
  if (!part.boxes && !part.choices) return null;
  const now = partsAwayOf(design).find(({ partId }) => partId === part.partId);
  const retired = new Set(
    [...rows(design, 'fields'), ...rows(design, 'relations')].flatMap((one) =>
      one.lifecycle === 'retired'
        ? [String(one.fieldId ?? one.relationId)]
        : [],
    ),
  );
  const found = partAwayOf(design, part);
  const boxes = found.boxes.filter(
    (box) =>
      !retired.has(boxId(box)) &&
      !now?.boxes.some((one) => boxId(one) === boxId(box)),
  );
  const choices = found.choices.filter(
    ({ optionId, fieldId }) =>
      !retired.has(fieldId) &&
      !now?.choices.some((one) => one.optionId === optionId),
  );
  if (!boxes.length && !choices.length) return null;
  return {
    ...found,
    boxes: [
      ...(now?.boxes ?? []),
      ...boxes.map(
        (box) => counted?.boxes.find((one) => boxId(one) === boxId(box)) ?? box,
      ),
    ],
    choices: [...(now?.choices ?? []), ...choices],
  };
}
export const withPartAway = (
  design: Design,
  { away, partId }: { readonly away?: PartAway; readonly partId: string },
): Design => {
  const { partsAway: _was, ...rest } = design;
  void _was;
  const all = [
    ...partsAwayOf(design).filter((one) => one.partId !== partId),
    ...(away ? [away] : []),
  ];
  return all.length ? { ...rest, partsAway: all } : rest;
};
/** Why boxes cannot go yet: each place that still needs one, as its owner calls
 * it. Nothing goes then. */
function stillNeeded(design: Design, away: PartAway): string | null {
  const names = new Map([
    ...rows(design, 'fields').flatMap((field) => [
      [String(field.fieldId), `“${String(field.label)}”`] as const,
      ...rows(field.fieldType, 'options').map(
        (one) => [String(one.optionId), `“${String(one.label)}”`] as const,
      ),
    ]),
    // A saved list that goes by one goes too, and something may rest on it.
    ...rows(design, 'surfaces').flatMap(({ list }) =>
      rows(list, 'views').map(
        (one) =>
          [
            String(one.viewId),
            `the saved list “${String(one.label)}”`,
          ] as const,
      ),
    ),
  ]);
  const said = new Set(
    usedOf(withPartAway(design, { away, partId: away.partId })).still.map(
      ({ id, where }) => `“${where}” needs ${names.get(id) ?? 'a link of it'}`,
    ),
  );
  const first = [...said].slice(0, 12);
  return first.length
    ? `“${away.label}” cannot be put away yet, and nothing of it goes. ${first.join('. ')}.${said.size > first.length ? ` So do ${String(said.size - first.length)} more places.` : ''} Take it off there first, or keep “${away.label}”.`
    : null;
}
/**
 * PARTS-1: boxes that the design has now and belong to a part that is away, as
 * when a company adds such a box to a type of its own. Whoever saved it is asked
 * what they meant. What stood in the live design before says nothing.
 */
export function newBoxOfAwayPart(live: Design, next: Design): string | null {
  const open = (design: Design) =>
    partsAwayOf(design).flatMap(({ partId, label, ...had }) => {
      const part = enginePart(partId);
      const away = part && partGoesAway(design, part);
      return away
        ? [
            {
              label,
              ids: [
                ...away.boxes
                  .map(boxId)
                  .filter((id) => !had.boxes.some((one) => boxId(one) === id)),
                ...away.choices
                  .map(({ optionId }) => optionId)
                  .filter(
                    (id) => !had.choices.some((one) => one.optionId === id),
                  ),
              ],
            },
          ]
        : [];
    });
  const before = new Set(open(live).flatMap(({ ids }) => ids));
  for (const { label, ids } of open(next)) {
    const id = ids.find((one) => !before.has(one));
    if (id === undefined) continue;
    const field = rows(next, 'fields').find((one) => one.fieldId === id);
    const name = field ? `“${String(field.label)}”` : 'What you add';
    return `${name} belongs to “${label}”, which you put away. Bring “${label}” back in the same change, or put it away again in the same change: then this is left away too.`;
  }
  return null;
}

/**
 * PARTS-1: a check that reads boxes of two parts went when both were away. One of
 * them cannot come back alone: the check would read a box that nobody can fill in.
 * Asked of the whole change, which may bring both.
 */
export function comesBackAlone(before: Design, after: Design): string | null {
  const away = partsAwayOf(after);
  const back = partsAwayOf(before).filter(
    ({ partId }) => !away.some((one) => one.partId === partId),
  );
  const [first] = back.length ? usedOf(after).still : [];
  if (!first) return null;
  const other = away.find(
    ({ boxes, choices }) =>
      boxes.some((box) => boxId(box) === first.id) ||
      choices.some(({ optionId }) => optionId === first.id),
  );
  const label = (other ?? away[0]!).label;
  return `“${back[0]!.label}” cannot come back alone: “${first.where}” also needs something of “${label}”, which is still away. Add “${label}” again in the same change. Nothing was changed.`;
}

/** What it would do, or in words why it cannot be done. */
export function enginePartPlan(
  design: Design,
  { part: partId, page, show, companies }: EnginePartAsked,
  reads = new PartReads(design),
  counted?: PartAway,
): EnginePartPlan | string {
  const part = enginePart(partId);
  if (!part) return `There is no part “${partId}”. Choose one of the list.`;
  const { acts = [], lists = [], needs = [], label } = part;
  const byCompany = (part.width ?? 'design') !== 'design';
  if (companies !== undefined) {
    if (!byCompany)
      return `“${label}” belongs to the whole design. Leave the companies out.`;
    if (page !== undefined)
      return 'Choose companies and a page in separate changes.';
    if (show !== companies.length > 0)
      return 'Name every company that will have this part, or take it off in all of them.';
    if (
      new Set(companies.map(({ company }) => company.toLowerCase())).size !==
      companies.length
    )
      return 'Choose each company once.';
    // The lists and buttons remain in the release. An omitted company may
    // still have to finish work that was started while it had the part.
    return {
      part,
      buttons: [],
      lists: [],
      things: [],
      along: [],
      make: [],
      away: partAwayOf(design, part),
    };
  }
  if (byCompany && !show)
    return `Say which companies will keep “${label}”, even if none will.`;
  if (byCompany && partsAwayOf(design).some((one) => one.partId === partId)) {
    if (page !== undefined)
      return 'Put this part back for every company before changing where its buttons stand.';
    return {
      part,
      buttons: [],
      lists: [],
      things: [],
      along: [],
      make: [],
      back: true,
    };
  }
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
  if (!show) return takenOff(reads, part, surface, things, made, counted);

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
  const away = partsAwayOf(design).some((one) => one.partId === partId);
  const back = made.flatMap(({ list }) =>
    list?.lifecycle === 'retired' ? [String(list.surfaceId)] : [],
  );
  const make = made.flatMap(({ sourceId, list }) => (list ? [] : [sourceId]));
  if (
    !buttons.length &&
    !back.length &&
    !make.length &&
    !(placed && things.length) &&
    !away
  )
    return `“${label}” is there already.`;
  return {
    part,
    buttons,
    lists: back,
    things,
    along,
    make,
    ...(away && { back: true }),
  };
}

/** It goes from one page; what is of no page goes with the last of them. */
function takenOff(
  { design, standing }: PartReads,
  part: EnginePart,
  surface: Row | undefined,
  things: readonly string[],
  made: readonly { readonly list: Row | undefined }[],
  counted: PartAway | undefined,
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
  // PARTS-1: its boxes go with the last of its buttons.
  const away =
    elsewhere.size || gone.length > buttons.length
      ? null
      : partGoesAway(design, part, counted);
  if (!buttons.length && !lists.length && !left.length && !away)
    return `“${label}” does not stand there, so there is nothing to take off.`;
  const needed = away && stillNeeded(design, away);
  if (needed) return needed;
  return {
    part,
    buttons,
    lists,
    things: left,
    along: [],
    make: [],
    ...(away && { away }),
  };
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
