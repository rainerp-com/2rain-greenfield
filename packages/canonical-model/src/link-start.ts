/**
 * LINK-START-1: whether a link is no more than a name, so that it may start
 * from a linked record. A link may decide who sees a record, who is billed,
 * what is booked or taken from stock; such a one is chosen by a person.
 *
 * As for a change of a link (`link-set-dependents.ts`), the whole design is
 * walked for the link's ID, and the list of harmless places is closed: a place
 * nobody has ruled on closes the link. Both are asked on every later change
 * too, by the binder of the starting values.
 */
import { collectLinkReferencePaths } from './link-set-dependents.js';
import type { StartingValueDeclaration } from './starting-value-schema.js';

/** Pages, lists, reports and saved views that show or follow it. */
const ONLY_A_NAME: readonly RegExp[] = [
  /^surfaces\[\]\.composition\.fields\[\]\.field$/u,
  /^surfaces\[\]\.composition\.children\[\]\.(?:columns\[\]\.field|parent\.relationId)$/u,
  /^surfaces\[\]\.composition\.actions\[\]\.navigate\.record\.field$/u,
  /^surfaces\[\]\.documentEditor\.(?:header|line)Relations\[\]\.fieldId$/u,
  /^surfaces\[\]\.form\.(?:fields|relations)\[\]\./u,
  /^surfaces\[\]\.layouts?\b/u,
  /^surfaces\[\]\.list\.(?:columns|views|searchChildren|figures)\b/u,
  /^surfaces\[\]\.report\.body\./u,
  /^queries\[\]\.(?:selections|sorts?|search|filter)\b/u,
  // The change of this link itself, by a person, with a yes.
  /^operations\[\]\.effect\.relationId$/u,
  // Another value that starts through it, and this one itself.
  /^resolvedValues\[\]\./u,
];

/** Why not, for the places an owner is likely to meet. */
const MORE_THAN_A_NAME: readonly (readonly [RegExp, string])[] = [
  [/^roleReads\[\]\./u, 'it decides whose records a role sees'],
  [
    /^(?:entities\[\]\.accountLinkTarget|permissions|staffRoles)\b/u,
    'it decides what a person may see or do',
  ],
  [
    /^(?:openItems|openItemPostings|openItemApplications|postingRules|ledgerDimensions|orderedCosts|creditLimits)\b|\.(?:documentPosting|openItem|openItemApplication)\b/u,
    'bills or the books read it',
  ],
  [
    /^operations\[\]\.(?:lineStock|custody|stockCost|progress|structure)\b|^(?:progressLinks|progressMeasures|quantityEntries|structures)\b/u,
    'stock is counted by it',
  ],
  [/\.booking\b|^booking/u, 'bookings read it'],
  [
    /(?:changeApproval|\.approval\b|approver)/u,
    'it decides who approves, or what',
  ],
  [/^(?:customerLinks|documentEmails)\b/u, 'something is sent by it'],
  [
    /^(?:formulaRules|derivedDecimals|calculatedDisplayFields)\b/u,
    'a rule or a calculation reads through it',
  ],
  [
    /\.reference\.(?:eligibility|within)\b|\.eligibility\b/u,
    'only some records may be chosen, and that is judged when a person chooses',
  ],
  [
    /^documentGenerations\b|^operations\[\]\.opens\b/u,
    'the system writes it, or bills are made by it',
  ],
];

interface Generation {
  readonly target?: {
    readonly header?: readonly {
      readonly from?: unknown;
      readonly to?: unknown;
    }[];
  };
}

/** The links a button copies this one into; one that is itself more than a
 * name makes this one so. */
function copiedInto(definition: unknown, relationId: string): string[] {
  const { documentGenerations = [], operations = [] } = (definition ?? {}) as {
    readonly documentGenerations?: readonly Generation[];
    readonly operations?: readonly { readonly opens?: Generation['target'] }[];
  };
  return [
    ...documentGenerations.map(({ target }) => target),
    ...operations.map(({ opens }) => opens),
  ].flatMap((made) =>
    (made?.header ?? [])
      .filter(({ from }) => from === relationId)
      .map(({ to }) => String(to)),
  );
}
const COPIED =
  /^(?:documentGenerations\[\]\.target|operations\[\]\.opens)\.header\[\]\.(?:from|to)$/u;

/** The places of every link of a design, by one walk: a design is asked for
 * all of its links when a person opens the form. */
export function linkUses(
  definition: unknown,
): (relationId: string) => readonly string[] {
  const { relations = [] } = (definition ?? {}) as {
    readonly relations?: readonly { readonly relationId: string }[];
  };
  const found = new Map(
    relations.map(({ relationId }) => [relationId, new Set<string>()]),
  );
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'string') {
      if (path !== 'relations[].relationId') found.get(value)?.add(path);
    } else if (Array.isArray(value))
      for (const one of value) walk(one, `${path}[]`);
    else if (value !== null && typeof value === 'object')
      for (const [key, one] of Object.entries(value))
        walk(one, path ? `${path}.${key}` : key);
  };
  walk(definition, '');
  return (relationId) => [...(found.get(relationId) ?? [])].sort();
}

/** Null: it is no more than a name. Otherwise why it is not, as part of a
 * sentence ("..., because it decides whose records a role sees"). */
export function linkIsMoreThanAName(
  definition: unknown,
  relationId: string,
  uses: (relationId: string) => readonly string[] = (id) =>
    collectLinkReferencePaths(definition, id),
  asked: ReadonlySet<string> = new Set(),
): string | null {
  for (const path of uses(relationId)) {
    if (COPIED.test(path) || ONLY_A_NAME.some((one) => one.test(path)))
      continue;
    return (
      MORE_THAN_A_NAME.find(([one]) => one.test(path))?.[1] ??
      'another part of the application works by it'
    );
  }
  const below = new Set([...asked, relationId]);
  for (const to of copiedInto(definition, relationId))
    if (!below.has(to)) {
      const why = linkIsMoreThanAName(definition, to, uses, below);
      if (why)
        return `a button or a step copies it to a record where ${why.replace(/^it /u, 'that link ')}`;
    }
  return null;
}

/**
 * Parts of an action that book, count or post. A field one of them names is
 * given by a person: a date there is when something is out, not a note.
 */
const ENGINES = [
  'booking',
  'custody',
  'documentPosting',
  'lineStock',
  'openItem',
  'openItemApplication',
  'progress',
  'stockCost',
  'structure',
] as const;

/** Why this field, of a kind that is no amount, is not filled in by itself. */
export function fieldIsWorkedWith(
  definition: unknown,
  fieldId: string,
): string | null {
  const {
    operations = [],
    openItems = [],
    postingRules = [],
    stateMachines = [],
  } = (definition ?? {}) as Readonly<
    Record<string, readonly Readonly<Record<string, unknown>>[] | undefined>
  >;
  const names = (tree: unknown) =>
    (JSON.stringify(tree) ?? '').includes(`"${fieldId}"`);
  if (
    stateMachines.some(
      ({ stateField }) =>
        (stateField as { readonly fieldId?: unknown } | undefined)?.fieldId ===
        fieldId,
    )
  )
    return 'it is the stage of the record';
  if (
    operations.some((operation) =>
      ENGINES.some((engine) => names(operation[engine])),
    )
  )
    return 'bookings, stock or the books work with it';
  return names(openItems) || names(postingRules)
    ? 'bills or the books read it'
    : null;
}

/**
 * The links that start, each after those it is looked up through, so that a
 * value that starts through a link finds it filled. A text: the link at which
 * they go round in a circle.
 */
export function startingLinksInOrder(
  starts: readonly StartingValueDeclaration[],
  isLink: (id: string) => boolean,
): readonly StartingValueDeclaration[] | string {
  const links = new Map(
    starts
      .filter(({ fieldId }) => isLink(fieldId))
      .map((one) => [one.fieldId as string, one] as const),
  );
  const done = new Set<string>();
  const order: StartingValueDeclaration[] = [];
  const visit = (id: string, above: readonly string[]): string | null => {
    const start = links.get(id);
    if (!start || done.has(id)) return null;
    if (above.includes(id)) return id;
    for (const { relationId } of [
      start,
      ...(start.next ?? []),
      ...(start.otherwise?.kind === 'linked' ? [start.otherwise] : []),
    ]) {
      const circle =
        relationId === undefined ? null : visit(relationId, [...above, id]);
      if (circle) return circle;
    }
    done.add(id);
    order.push(start);
    return null;
  };
  for (const id of [...links.keys()].sort()) {
    const circle = visit(id, []);
    if (circle) return circle;
  }
  return order;
}
