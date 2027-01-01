/**
 * LINK-SET-LATER slice 3: a link the owner says may be changed on a saved
 * record. `link-set-dependents.ts` says whether a use of a link lets it change
 * at all; here stands which KINDS of thing rest on it by that use. Whether one
 * really stands is asked of the record, under its lock, when a person changes
 * the link (`link-rests.ts` of the provider).
 *
 * The kinds come only from what a design says plainly: whom a button bills, a
 * rate plan charges, a price is asked for, a paper is signed by or sent to. A
 * link that is only shown asks nothing. A use nobody has ruled on closes it.
 */
import {
  classifyLinkDependents,
  LINK_DEPENDENT_REGISTRY,
  type LinkDependentRule,
  type LinkReferencePaths,
  linkReferencePaths,
  type LinkSetClassification,
  linkSetMayBeEmitted,
} from './link-set-dependents.js';
import { stockPlaceRelations } from './link-set.js';
import { linkUses } from './link-start.js';

/** What may stand on a record, in the order a person is told. */
export const LINK_RESTS = [
  'from',
  'made',
  'billed',
  'paid',
  'posted',
  'sent',
  'signed',
  'booked',
  'stock',
] as const;
export type LinkRest = (typeof LINK_RESTS)[number];

/** Whoever a record is for: everything done for him rests on the link. */
const ALL: readonly LinkRest[] = LINK_RESTS;

interface LaterRule extends LinkDependentRule {
  readonly rests?: readonly LinkRest[];
}
const emit = (reason: string, rests?: readonly LinkRest[]): LaterRule => ({
  class: 'emit',
  reason,
  ...(rests && { rests }),
});

/** PAPER-NAMES-1: a paper prints what the linked record says. */
const PRINTED: LaterRule = {
  class: 'confirm',
  reason:
    'its name or address stands on a paper; one from before is not shown again (contact_paper_ended)',
  rests: ['sent', 'signed'],
};
const NEVER_OF_EXCHANGE: LaterRule = {
  class: 'never',
  reason: 'written by the system: it says which exchange the record is of',
};

const TRIED_ONLY: LaterRule = {
  class: 'never',
  reason: 'it says in which plan a number is only tried, from when it is made',
};

/**
 * The uses ruled on for this slice. The older list stays as it is: "Lines take
 * stock" and "Change place" ask it when an old change is applied again, and a
 * design of before must keep its bytes.
 */
const LATER_RULES: Readonly<Record<string, LaterRule>> = Object.freeze({
  'documentGenerations[].target.counterpartyRelationId': emit(
    'whom the button bills, read at each press',
    ALL,
  ),
  'documentGenerations[].target.sources[].counterpartyRelationId': emit(
    'whose record is collected, read at each press',
    ALL,
  ),
  // STAGE-BILLS-1: a line that waits for a linked record waits for the one the
  // link names when the button is pressed; what is billed by then stays billed.
  'documentGenerations[].rules.marks.waits[].until.relationId': emit(
    'what a line waits for, read at each press',
  ),
  // LAST-RULES-1: what suppliers billed is read by the link as it stands when
  // the button is pressed and once more when the bill is issued.
  'documentGenerations[].rules.difference.bought.relationId': emit(
    'whose supplier’s bill counts as its cost, read at each press',
  ),
  'billingPlans[].bindings.agreedInterval.customerFieldId': emit(
    'whom the rate plan charges, read at each billing',
    ALL,
  ),
  'surfaces[].list.ordersInto.supplier': emit(
    'who is ordered from; the buying list reads it live',
    ALL,
  ),
  'surfaces[].list.ordersInto.place': emit(
    'where the goods come in; the buying list reads it live',
    ['stock'],
  ),
  'surfaces[].list.ordersInto.enough.sizes[].item': emit(
    'whose pack size it is; the buying list reads it live',
  ),
  'surfaces[].list.ordersInto.enough.sizes[].supplier': emit(
    'whose pack size it is; the buying list reads it live',
  ),
  'surfaces[].list.ordersInto.enough.spare.item': emit(
    'whose spare amount it is; the buying list reads it live',
  ),
  'documentFields[].signers[].party.relationId': {
    class: 'confirm',
    reason: 'who signs; a request that is open stops (signature_recipient)',
    rests: ['sent', 'signed'],
  },
  'documentTemplateRevisions[].layout[].via[].relationId': PRINTED,
  'documentTemplateRevisions[].layout[].columns[].via[].relationId': PRINTED,
  'documentTemplateRevisions[].layout[].order.via[].relationId': PRINTED,
  'documentTemplateRevisions[].layout[].lines.columns[].via[].relationId':
    PRINTED,
  // LINK-START-1: what starts from a link follows it in the same write; a link
  // that starts itself is then one a person chose, and stays.
  'resolvedValues[].fieldId': emit(
    'filled in where nobody chose; what a person sets stays (startFromPlaces)',
  ),
  'resolvedValues[].through': emit(
    'read when a value starts; the lines of the record follow with it',
  ),
  'resolvedValues[].next[].relationId': emit(
    'a value that came from it follows the new link when it is set',
  ),
  'resolvedValues[].next[].through': emit(
    'read when a value starts; the lines of the record follow with it',
  ),
  'resolvedValues[].otherwise.through': emit(
    'read when a value starts; the lines of the record follow with it',
  ),
  // CHOICE-MEMORY-1: a record counts with what it says now.
  'resolvedValues[].remembers.same[].fieldId': emit(
    'what was chosen before is looked up at each press',
  ),
  'resolvedValues[].remembers.same[].via[]': emit(
    'only the way from a line to its record',
  ),
  'resolvedValues[].remembers.day.via[]': emit(
    'only the way from a line to its record',
  ),
  // EXCHANGE-ASKS-1: as on a record a step opens: written with the exchange,
  // they say which one it was.
  'operations[].booking.asks.record.ownerRelationId': NEVER_OF_EXCHANGE,
  'operations[].booking.asks.record.backRelationId': NEVER_OF_EXCHANGE,
  'operations[].booking.asks.record.outRelationId': NEVER_OF_EXCHANGE,
  // CHANGE-ACT: an action asks for the link where it is empty.
  'stateMachines[].transitions[].conditions[].fieldId': emit(
    'whether it is filled in, read when the action is made',
  ),
  'surfaces[].list.madePlan.makes': emit('worked out at each read'),
  'surfaces[].list.madePlan.place': emit('worked out at each read'),
  'surfaces[].list.expected.thing': emit('worked out at each read'),
  'surfaces[].list.expected.past.thing': emit('worked out at each read'),
  'surfaces[].list.expected.past.parent': emit('worked out at each read'),
  // DEMAND-1: moved or cleared, a number tried in a plan would order in earnest.
  'surfaces[].list.expected.plan': TRIED_ONLY,
  'surfaces[].list.expectedPlan': TRIED_ONLY,
  'surfaces[].list.figures.sums[].rows.match': emit('list figure, read live'),
  'surfaces[].calendarResourceRows.body.sources[].relationId': emit(
    'where work is shown, read live',
  ),
  'formulaRules[].fieldAnchors[]': emit(
    'where a rule is told; the rule is asked for the new record (S1)',
  ),
  'operations[].effect.keeps.afterArchive[]': emit(
    'what an Archive leaves; asked when the other record is archived',
  ),
  'operations[].effect.keeps.whileLinked[].relationId': emit(
    'what is agreed stays with its record; the writer refuses (kept-records.ts)',
  ),
});

/** What rests on a use the older list knows already. */
const RESTS_OF_OLDER: Readonly<Record<string, readonly LinkRest[]>> =
  Object.freeze({
    'customerLinks[].contactRelationId': ['sent', 'signed'],
    'documentEmails[].customerRelationId': ['sent'],
    // PRICE-LIST-ANY-1: whose price it is, of a customer or a supplier.
    'resolvedValues[].prices.party.relationId': ALL,
    'documentGenerations[].target.header[].from': ['made', 'billed'],
    // What a button or a step wrote keeps, on the records it made.
    'documentGenerations[].target.header[].to': ['from'],
    'operations[].opens.header[].from': ['made', 'billed'],
    'operations[].opens.header[].to': ['from'],
    'operations[].booking.asks.record.header[].from': ['made', 'billed'],
    'operations[].booking.asks.record.header[].to': ['from'],
  });

const RULES: Readonly<Record<string, LinkDependentRule>> = Object.freeze({
  ...LINK_DEPENDENT_REGISTRY,
  ...LATER_RULES,
});

const restsOf = (path: string): readonly LinkRest[] =>
  LATER_RULES[path]?.rests ??
  (Object.hasOwn(RESTS_OF_OLDER, path) ? RESTS_OF_OLDER[path]! : []);

/**
 * Where a design says whom it deals with: whom it bills, prices for, sends to
 * or orders from. A link to a record of such a type asks for everything,
 * whatever the design does with that link itself: a quote whose prices are
 * typed is signed by somebody too.
 */
export const DEALS_WITH: ReadonlySet<string> = new Set([
  ...Object.keys({ ...LATER_RULES, ...RESTS_OF_OLDER }).filter(
    (path) => restsOf(path) === ALL,
  ),
  'openItems[].counterpartyRelationId',
  'customerLinks[].contactRelationId',
  'documentEmails[].customerRelationId',
]);

interface Known {
  /** The types of record it deals with. */
  readonly parties: ReadonlySet<string>;
  /** The kinds each link asks for by its own uses. */
  readonly own: (relationId: string) => readonly LinkRest[];
  /** The links each one is copied into, or starts. */
  readonly into: ReadonlyMap<string, readonly string[]>;
  readonly targetOf: ReadonlyMap<string, string>;
}
const known = new WeakMap<object, Known>();
function knownOf(definition: object): Known {
  const before = known.get(definition);
  if (before) return before;
  const uses = linkUses(definition);
  const targetOf = new Map(
    rows(definition, 'relations').map((one) => [
      String(one.relationId),
      target(one.targetEntity),
    ]),
  );
  const parties = new Set(
    [...targetOf].flatMap(([id, type]) =>
      uses(id).some((path) => DEALS_WITH.has(path)) ? [type] : [],
    ),
  );
  const into = new Map<string, string[]>();
  const goes = (from: unknown, to: unknown) => {
    if (!targetOf.has(String(from)) || !targetOf.has(String(to))) return;
    const at = into.get(String(from)) ?? [];
    into.set(String(from), at);
    at.push(String(to));
  };
  const live = (one: Row) => one.lifecycle !== 'retired';
  for (const made of [
    ...rows(definition, 'documentGenerations')
      .filter(live)
      .map((one) => one.target),
    ...rows(definition, 'operations')
      .filter(live)
      .flatMap((one) => [
        one.opens,
        ((one.booking as Row | undefined)?.asks as Row | undefined)?.record,
      ]),
  ])
    for (const { from, to } of rows(made, 'header')) goes(from, to);
  for (const rule of rows(definition, 'resolvedValues'))
    if (targetOf.has(String(rule.fieldId)))
      for (const id of new Set(JSON.stringify(rule).match(/"[^"]+"/gu) ?? []))
        if (id !== `"${String(rule.fieldId)}"`)
          goes(id.slice(1, -1), rule.fieldId);
  const now: Known = {
    parties,
    into,
    targetOf,
    own: (id) => uses(id).flatMap(restsOf),
  };
  known.set(definition, now);
  return now;
}

export interface LaterLink {
  readonly classification: LinkSetClassification;
  readonly mayChange: boolean;
  /** The kinds asked of a record before its link changes. */
  readonly asks: readonly LinkRest[];
}

export function laterLinkOf(
  definition: unknown,
  relationId: string,
  pathsOf?: LinkReferencePaths,
): LaterLink {
  const classification = classifyLinkDependents(
    definition,
    relationId,
    RULES,
    pathsOf,
  );
  const { parties, own, into, targetOf } = knownOf(definition as object);
  // ONE-SHOP-ROLE-1: the links that say whose shop, department or place it is.
  // Not kept with the rest: a set of changes may choose one after this was asked.
  const persons = new Set(
    rows(definition, 'ledgerDimensions').map((one) => String(one.personLink)),
  );
  const asked = new Set<LinkRest>();
  const reached = new Set([relationId]);
  // What it is copied into, or starts, goes with it: so does what that asks.
  for (const id of reached) {
    // ONE-SHOP-ROLE-1: a bill names the shop, not the person who runs it. Such
    // a link asks what its own uses ask, and no more for being a person's: else
    // the first bill of a shop would keep its manager for ever.
    for (const one of parties.has(targetOf.get(id) ?? '') && !persons.has(id)
      ? ALL
      : own(id))
      asked.add(one);
    for (const next of into.get(id) ?? []) reached.add(next);
  }
  return Object.freeze({
    classification,
    mayChange: linkSetMayBeEmitted(classification),
    asks: Object.freeze(LINK_RESTS.filter((one) => asked.has(one))),
  });
}

type Row = Readonly<Record<string, unknown>>;
function rows(definition: unknown, key: string): readonly Row[] {
  const found = (definition as Row | null)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
}
function target(reference: unknown): string {
  return String((reference as { targetId?: unknown } | undefined)?.targetId);
}
const later = (operation: Row): boolean => {
  const effect = operation.effect as Row | undefined;
  return effect?.kind === 'setRelationEffect' && effect.later === true;
};

/** The links of a design the owner lets change later, by their operation. */
export function laterLinks(definition: unknown): readonly {
  readonly operationId: string;
  readonly entityId: string;
  readonly relationId: string;
}[] {
  return rows(definition, 'operations').flatMap((operation) =>
    operation.lifecycle !== 'retired' && later(operation)
      ? [
          {
            operationId: String(operation.operationId),
            entityId: target((operation.effect as Row).entity),
            relationId: String((operation.effect as Row).relationId),
          },
        ]
      : [],
  );
}

/**
 * A runtime below it would change such a link and ask nothing of the record,
 * or refuse a required one it was told may change.
 */
export const LINK_LATER_OPERATION_READER = 261;
export const declaresLaterLink = (definition: unknown): boolean =>
  rows(definition, 'operations').some(later);

/** Every link of a record type that belongs to it, and is no line's. */
export function linksOf(definition: unknown, entityId: string): readonly Row[] {
  const relations = rows(definition, 'relations').filter(
    (one) => one.lifecycle !== 'retired',
  );
  if (
    relations.some(
      (one) =>
        one.ownership === 'parentScopedChild' &&
        target(one.sourceEntity) === entityId,
    )
  )
    return [];
  return relations.filter(
    (one) =>
      one.ownership === 'reference' &&
      one.cardinality !== 'manyToMany' &&
      target(one.sourceEntity) === entityId,
  );
}

/** Where a booked record that is stock sits has its own button and checks. */
export const isPlaceOfStock = (definition: unknown, relationId: string) =>
  stockPlaceRelations(definition).has(relationId);

/** Why a link cannot change later, as part of a sentence; null when it can.
 * `pathsOf`: from `linkReferencePaths`, for whoever asks about many links. */
export function laterLinkClosed(
  definition: unknown,
  relationId: string,
  pathsOf?: LinkReferencePaths,
): string | null {
  const { classification, mayChange } = laterLinkOf(
    definition,
    relationId,
    pathsOf,
  );
  if (mayChange) return null;
  const at = (one: RegExp) =>
    classification.references.some(
      (reference) =>
        (reference.class === 'never' || reference.class === 'unclassified') &&
        one.test(reference.path),
    );
  if (at(/^(?:openItem|postingRules|ledgerDimensions)|costObjectLink$/u))
    return 'what is posted in the books names it';
  if (at(/^documentGenerations|\.opens\./u))
    return 'a button writes it, and it says where the record came from';
  if (at(/\.booking\.|linkedSteps/u))
    return 'a booking or a step of an action goes by it';
  if (at(/custody|quantityEntries|\.structure\.|lineStock|documentPosting/u))
    return 'stock is counted by it';
  return 'nobody has checked yet what else in this application goes by it';
}

/** Asked of every change that is saved, whichever part came last. */
export function laterLinkProblem(
  definition: unknown,
  nameOf: (relationId: string) => string,
): string | null {
  const links = laterLinks(definition);
  if (!links.length) return null;
  const pathsOf = linkReferencePaths(definition);
  for (const { relationId } of links) {
    const why = laterLinkClosed(definition, relationId, pathsOf);
    if (why)
      return `“${nameOf(relationId)}” may be changed on saved records now, and with this change it could not: ${why}. Take “May be changed later” off for it first, or leave this change out.`;
  }
  return null;
}

/**
 * The fields of a record and its lines that CAN follow one of its links in
 * this design, whatever is in them: what starts from it or is priced by it,
 * and what is worked out from that. A person is told by this, never by the
 * values, whether something may be kept from them.
 */
export function followersOfLink(
  catalog: readonly unknown[],
  relationId: string,
  entityIds: ReadonlySet<string>,
): ReadonlySet<string> {
  const rules = catalog.flatMap((op) => {
    const { effect, inputContract, lifecycle } = op as {
      readonly lifecycle?: string;
      readonly effect?: { readonly entity?: unknown };
      readonly inputContract?: {
        readonly resolvedValues?: readonly { readonly fieldId?: string }[];
        readonly derivedFields?: readonly { readonly fieldId?: string }[];
      };
    };
    return lifecycle === 'active' && entityIds.has(target(effect?.entity))
      ? [
          ...(inputContract?.resolvedValues ?? []),
          ...(inputContract?.derivedFields ?? []),
        ].map((rule) => [rule.fieldId ?? '', JSON.stringify(rule)] as const)
      : [];
  });
  const found = new Set<string>();
  const next = [relationId];
  for (let id = next.pop(); id !== undefined; id = next.pop())
    for (const [fieldId, rule] of rules)
      if (fieldId !== id && !found.has(fieldId) && rule.includes(`"${id}"`)) {
        found.add(fieldId);
        next.push(fieldId);
      }
  found.delete(relationId);
  return found;
}
