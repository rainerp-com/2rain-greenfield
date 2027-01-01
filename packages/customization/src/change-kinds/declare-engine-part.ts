import { z } from 'zod';
import { engineParts } from '../../../canonical-model/src/engine-parts.js';
import {
  EngineButtonSchema,
  type PopupRevision,
} from '../../../canonical-model/src/popup-actions.js';
import {
  partPages,
  placedActs,
  placedThingsOf,
  restsOnPage,
  unplacedThings,
} from '../../../canonical-model/src/placed-things.js';
import { firstPagesOf } from '../../../canonical-model/src/first-page.js';
import { ownPagesOf } from '../../../canonical-model/src/own-page.js';
import { active, rows } from '../../../canonical-model/src/record-fact.js';
import { partAwaySchema } from '../../../canonical-model/src/parts-away-schema.js';
import { buttonEntry } from '../../../canonical-model/src/step-catalog.js';
import { partsInTasks } from '../acts-that-go.js';
import { applyEnginePart } from '../apply/declare-engine-part.js';
import {
  enginePartPages,
  enginePartPlan,
  ownListsOver,
  partGoesAway,
  PartReads,
} from '../engine-part-plan.js';
import { partAwaySentences } from '../part-away-words.js';
import type { EngineCatalogue } from '../../../canonical-model/src/engine-sources.js';
import type { CustomizationTargets } from '../targets.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

/** A part, a page it can stand on, and whether it would come or go. */
export interface EnginePartOffer {
  readonly part: string;
  readonly page?: string;
  readonly show: boolean;
  /** Offered by the owner service only. Absence means the earlier question
   * of a page, never an implicit choice of every company. */
  readonly byCompany?: true;
  readonly companies?: readonly {
    readonly company: string;
    readonly label: string;
    readonly state: 'begun' | 'chosen' | 'ending' | null;
  }[];
  readonly label: string;
  readonly about: string;
  /** Sources whose ready list is made with it. */
  readonly make: readonly string[];
  /** The page has its acts as Tasks, which the next version does not bring. */
  readonly keeps?: true;
}

/** What a person or the assistant says of it. */
export const EnginePartInput = z.strictObject({
  kind: z.literal('declareEnginePart'),
  part: draftId,
  page: draftId.optional(),
  show: z.boolean(),
  /** Complete selection. Omitted companies which had it may finish. No
   * selection key at all is the earlier, whole-design question. */
  companies: z
    .array(
      z.strictObject({
        company: z.string().uuid(),
        state: z.enum(['chosen', 'begun']),
      }),
    )
    .max(512)
    .optional(),
});
/** What the assistant says beside it: what the person named that no part does
 * yet, in their words. It is told to them and is no part of the change. */
const EnginePartDraft = EnginePartInput.extend({
  later: z.array(z.string().trim().min(1).max(80)).min(1).max(5).optional(),
});
export const laterWords = (input: unknown): readonly string[] => {
  const { data } = EnginePartDraft.safeParse(input);
  return data?.later
    ? [
        `There is no ready part for ${quoted(data.later)} yet. It comes later, and this change does not have it.`,
      ]
    : [];
};
/** The persisted member: `writes` is ours, written when it is drafted. */
export const EnginePartPatch = EnginePartInput.extend({
  writes: z
    .strictObject({
      buttons: z.array(EngineButtonSchema).max(64),
      lists: z.array(draftId).max(32),
      things: z.array(draftId).max(64),
      away: partAwaySchema(draftId).optional(),
      back: z.literal(true).optional(),
      /** Compared with a fresh count under the switch lock. */
      companyReview: z
        .string()
        .regex(/^[a-f0-9]{64}$/u)
        .optional(),
    })
    .optional(),
});

type Row = Readonly<Record<string, unknown>>;

export function enginePartOffers(
  definition: Row,
  catalogue?: EngineCatalogue,
): EnginePartOffer[] {
  const reads = new PartReads(definition, catalogue);
  const inTasks = partsInTasks(definition);
  return enginePartPages(reads)
    .filter(({ part }) => (part.width ?? 'design') === 'design')
    .flatMap(({ part, page }) =>
      [true, false].flatMap((show) => {
        const asked = {
          part: part.partId,
          ...(page && { page: page.surfaceId }),
          show,
        };
        const plan = enginePartPlan(definition, asked, reads);
        // PARTS-1: boxes that something still needs are offered all the same: who
        // presses it reads what needs them.
        const asks =
          typeof plan !== 'string' ||
          (!show && !part.acts?.length && partGoesAway(definition, part));
        return !asks
          ? []
          : [
              {
                ...asked,
                label: `${part.label}${page ? `: ${page.label}` : ''} (${show ? 'add it' : 'take it off'})`,
                about: part.about,
                make: typeof plan === 'string' ? [] : plan.make,
                ...(show &&
                  inTasks.some(
                    (one) => one.part === part && one.page === page?.surfaceId,
                  ) && { keeps: true as const }),
              },
            ];
      }),
    );
}

/** What the assistant is told of them: each part once, with the pages it can
 * be added to and those it can be taken off. */
export function enginePartLines(offers: readonly EnginePartOffer[]): string[] {
  const parts = [...new Set(offers.map(({ part }) => part))];
  return parts.map((part) => {
    const mine = offers.filter((one) => one.part === part);
    const pages = (show: boolean) =>
      mine.flatMap((one) =>
        one.show === show ? [one.page ?? 'without a page'] : [],
      );
    return JSON.stringify({
      part,
      about: mine[0]!.about,
      add: pages(true),
      takeOff: pages(false),
    });
  });
}

const quoted = (all: readonly string[]) =>
  all.map((one) => `“${one}”`).join(', ');
const nameOf = (act: string) => buttonEntry(act)?.button.label ?? act;

/** The pages a company put together itself that show something which goes. */
function pagesThatLose(from: Row, to: Row): string[] {
  const before = unplacedThings(from);
  const lost = new Set(
    [...unplacedThings(to)].filter((one) => !before.has(one)),
  );
  if (!lost.size) return [];
  const loses = ({ parts }: { readonly parts: readonly object[] }) =>
    parts.some((one) => 'surface' in one && lost.has(String(one.surface)));
  const roles = new Map(
    rows(to, 'staffRoles').map((one) => [String(one.roleKey), one.label]),
  );
  const names = [
    ...ownPagesOf(to)
      .filter(loses)
      .map(({ title }) => title),
    ...firstPagesOf(to)
      .filter(loses)
      .map(({ roleKey }) => `First page of ${String(roles.get(roleKey))}`),
  ];
  return names.length
    ? [
        `What ${quoted(names)} ${names.length === 1 ? 'shows' : 'show'} of it is not there meanwhile, and comes back with the part.`,
      ]
    : [];
}

/** What whoever approves it reads, told from the two designs. */
export function enginePartSentences(from: Row, to: Row): string[] {
  const pages = (design: Row, acts: readonly string[]) =>
    new Map(
      rows(design, 'surfaces').flatMap((surface) => {
        const all = ((surface.popupActions ?? []) as PopupRevision[]).flatMap(
          ({ status, target }) =>
            status === 'active' &&
            target.kind === 'engineAction' &&
            acts.includes(target.action)
              ? [target.action]
              : [],
        );
        return active(surface) && all.length
          ? [[String(surface.surfaceId), String(surface.label)] as const]
          : [];
      }),
    );
  const before = placedActs(from);
  const after = placedActs(to);
  const told = engineParts().flatMap((part) => {
    const { acts = [], needs = [], label } = part;
    // One button alone is told by the button itself.
    const whole = (design: ReadonlySet<string>) =>
      acts.filter((act) => design.has(act)).length >=
      Math.min(2, Math.max(1, acts.length));
    const [was, is] = [pages(from, acts), pages(to, acts)];
    const come = [...is].filter(([id]) => !was.has(id));
    const gone = [...was].filter(([id]) => !is.has(id));
    const shows = (design: Row) => {
      const placed = placedThingsOf(design) ?? [];
      return [
        ...partPages(design, part),
        ...(part.statements?.(design) ?? []),
      ].filter((one) => placed.includes(one)).length;
    };
    const along = needs.filter((act) => after.has(act) && !before.has(act));
    const lines: string[] = [];
    if (come.length && whole(after))
      lines.push(
        `“${label}” is added to ${quoted(come.map(([, page]) => page))}. ${part.about} It gives nobody a right.`,
      );
    if (shows(to) > shows(from))
      lines.push(
        `“${label}”: its pages and statements are there again, for whoever may read them.`,
      );
    if (come.length && along.length)
      lines.push(
        `“${label}” cannot begin without ${quoted(along.map(nameOf))}, so ${along.length === 1 ? 'that button comes' : 'those buttons come'} with it.`,
      );
    if (gone.length && whole(before))
      lines.push(
        `“${label}” is taken off ${quoted(gone.map(([, page]) => page))}.`,
      );
    const all = is.size === 0 && was.size > 0 && whole(before);
    if (all || shows(to) < shows(from)) {
      lines.push(...part.takenOff.map((one) => `“${label}”: ${one}`));
      if (part.clock !== 'none')
        lines.push(`“${label}”: ${part.clock.takenOff}`);
      if (placedThingsOf(to)) lines.push(...(part.restsOnIt?.(to) ?? []));
      for (const id of partPages(to, part)) {
        if (!placedThingsOf(from)?.includes(id)) continue;
        const page = rows(to, 'surfaces').find((one) => one.surfaceId === id);
        const rests = restsOnPage(to, id);
        if (rests.monthly)
          lines.push(
            `“${String(page?.label)}” stays, because a part of the monthly books stands beside it. Take that off, and it goes too.`,
          );
        else if (rests.ownPages.length)
          lines.push(
            `Pages you made yourself of the same records go with “${String(page?.label)}”, and come back with it: ${quoted(rests.ownPages)}.`,
          );
        if (rests.works.length)
          lines.push(
            `These go on with the records of “${String(page?.label)}”: ${quoted(rests.works)}.`,
          );
      }
      const left = needs.filter((act) => after.has(act));
      if (all && left.length)
        lines.push(
          `${quoted(left.map(nameOf))} ${left.length === 1 ? 'stays' : 'stay'}. Take ${left.length === 1 ? 'it' : 'them'} off with the part ${left.length === 1 ? 'it is' : 'they are'} of, or by ${left.length === 1 ? 'itself' : 'themselves'}.`,
        );
      const own = ownListsOver(new PartReads(to), part);
      if (own.length)
        lines.push(
          `Lists you made yourself over “${label}” stay: ${quoted(own)}. Take them off by themselves.`,
        );
    }
    return lines;
  });
  return [...told, ...partAwaySentences(from, to), ...pagesThatLose(from, to)];
}

/** BOOKS-PARTS-1 descriptor: one schema for the form and the drafter. */
export const enginePartKind = defineChangeKind({
  kind: 'declareEnginePart',
  upgrade: true,
  takenOff: { holds: ['money'] },
  refusal: {
    code: 'CUSTOMIZE_ENGINE_PART_INVALID',
    repairable: true,
    rules: [
      'declareEnginePart names one listed part and one listed page it can stand on (no page for a part without buttons). show true adds it there, show false takes it off. It is refused when nothing would change, when the page has no room, and when something else still needs a box of it.',
    ],
  },
  writes: (patch, before) => {
    const { writes: prior, ...asked } = patch;
    // What was counted in the records stays as it was counted.
    const plan = enginePartPlan(before, asked, undefined, prior?.away);
    return typeof plan === 'string'
      ? asked
      : {
          ...asked,
          writes: {
            buttons: plan.buttons.map((one) => EngineButtonSchema.parse(one)),
            lists: [...plan.lists],
            things: [...plan.things],
            ...(plan.away && { away: plan.away as never }),
            ...(plan.back && { back: true }),
            ...(asked.companies &&
              prior?.companyReview && { companyReview: prior.companyReview }),
          },
        };
  },
  targets: {
    key: 'enginePartOffers',
    offers: (definition, _past, catalogue) =>
      enginePartOffers(definition, catalogue),
  },
  apply: applyEnginePart,
  drafter: {
    input: EnginePartDraft,
    // Its ready lists are ordinary lists of the company, made beside it.
    toMembers: ({ input, local }) => {
      const { later: _later, ...asked } = EnginePartDraft.parse(input);
      void _later;
      if (asked.companies) return [asked];
      const targets: CustomizationTargets = local();
      const offer = targets.enginePartOffers?.find(
        ({ part, page, show }) =>
          part === asked.part && page === asked.page && show === asked.show,
      );
      return [
        asked,
        ...(offer?.make ?? []).flatMap(
          (sourceId) =>
            targets.lists.find(({ surfaceId }) => surfaceId === sourceId)
              ?.ofSource?.ready?.[0]?.patches ?? [],
        ),
      ];
    },
    guidance:
      'Use declareEnginePart to put a ready part (books, bank, assets) on a page. Propose the listed parts the request needs, each on one listed page (that of the company, unless they name another), and nothing else. What they named that no listed part does yet goes in later, in their words, and is told to them: it makes the request neither unsupported nor bigger. show false takes a part off a page. For one single button use addPopupActionRevision, for one list saveListView. A part gives nobody a right and posts nothing.',
    examples: [
      {
        kind: 'declareEnginePart',
        part: 'northstar.ledger:part.bank',
        page: 'northstar.app:surface.legal_entity_detail',
        show: true,
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label ? `Part ${label}` : 'Add a part, or take one off',
    fields: [],
    listed: true,
    offerInput: (offer) => {
      const { part, page, show } = offer as EnginePartOffer;
      return { part, ...(page && { page }), show };
    },
    offerLabel: (offer) => (offer as EnginePartOffer).label,
  },
});
