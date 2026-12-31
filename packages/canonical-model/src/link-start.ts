/**
 * LINK-START-1: whether a link is no more than a name, so that it may be
 * filled in by itself from a linked record. A link may decide who sees a
 * record, who is billed, what is booked or taken from stock; such a one is
 * chosen by a person.
 *
 * The question is not the one of `link-set-dependents.ts` (may this link be
 * changed later): there "whose records a role sees" is harmless, because a
 * person changes it. So the verdicts are a table of their own. The whole
 * design is walked for the link's ID, and the list of harmless places is
 * closed: a place nobody has ruled on closes the link. It is asked of every
 * change of the design, whichever came last.
 */
import { recordTreesOf } from './record-tree.js';
import type { StartingValueDeclaration } from './starting-value-schema.js';

type Json = Readonly<Record<string, unknown>>;
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rowsOf = (definition: unknown, section: string): readonly Json[] => {
  const rows = isObject(definition) ? definition[section] : undefined;
  return Array.isArray(rows) ? rows.filter(isObject) : [];
};
const live = (row: Json) => row.lifecycle !== 'retired';

/** Only a name: it is shown, found by, counted by or followed, and what may be
 * read stays what the reader may read anyway. */
export const LINK_ONLY_A_NAME: readonly RegExp[] = [
  // The link itself, forms and the record page, also as somebody arranged them.
  /^surfaces\[\]\.(?:form|layouts?)\b/u,
  /^surfaces\[\]\.composition\.fields\[\]\.field$/u,
  /^surfaces\[\]\.composition\.children\[\]\./u,
  /^surfaces\[\]\.composition\.actions\[\]\.navigate\./u,
  /^surfaces\[\]\.documentEditor\.(?:header|line)Relations\[\]\.fieldId$/u,
  // The filter of another picker, which only a person's choice goes through.
  /\.(?:eligibility|within)\.relationId$/u,
  // Lists, saved views ("mine" too), search, columns, figures, metric cards.
  /^surfaces\[\]\.list\.(?!progress\b)/u,
  /^surfaces\[\]\.(?:launcher|map|measure|report|timeline|board|calendar)\b/u,
  /^(?:changeHistories|fileImports|recordCodes|oddRules|readyBefore|partnerCodes|otherNames|recordTrees|recordCopies|newBeside|firstPages|ownPages|documentTemplateRevisions)\[\]\./u,
  /^queries\[\]\.(?:selections|sorts?|search|filter)\b/u,
  // Totals and counts, worked out at each read.
  /^(?:rollups|derivedTotals)\[\]\./u,
  // Checks that can only refuse, asked after it was filled in.
  /^formulaRules\[\]\./u,
  /\.conditions\[(?:linkedIn|linkedActive|linksAgree|linkedHas)\]\./u,
  // The change of this link itself, by a person, with a yes.
  /^operations\[\]\.effect\.relationId$/u,
  // Another value that starts through it, and this one itself.
  /^resolvedValues\[\]\./u,
  // What the platform tries on a new release, on records of its own.
  /^assertions\[\]\./u,
];

/** More than a name, with why, as part of a sentence. */
export const LINK_MORE_THAN_A_NAME: readonly (readonly [RegExp, string])[] = [
  [/^roleReads\[\]\./u, 'it decides whose records a role sees'],
  [
    /^ledgerDimensions\[\]\.personLink\b/u,
    'it decides who reads the result of which one',
  ],
  [
    /^(?:entities\[\]\.accountLinkTarget|permissions|staffRoles|operationRoleNarrowings)\b|\.conditions\[ownWork\]/u,
    'it decides what a person may see or do',
  ],
  [
    /(?:changeApproval|\.approval\b|approver|^workflows)/u,
    'it decides who approves, or what',
  ],
  [/^(?:customerLinks|documentEmails)\b/u, 'it decides who is sent something'],
  [/\.booking\b|^booking|[bB]ookingSet/u, 'bookings are made by it'],
  [
    /^operations\[\]\.(?:lineStock|custody|stockCost|gatheredCost|structure|progress)\b|^(?:progressLinks|progressMeasures|quantityEntries)\b|\.list\.progress\b/u,
    'stock or what was delivered is counted by it',
  ],
  [
    /^(?:openItems|openItemPostings|openItemApplications|openItemCarryIns|postingRules|ledgerDimensions|costObjects|documentTaxes|documentMatches|billingPlans)\b|\.(?:documentPosting|openItem|openItemApplication)\b/u,
    'bills or the books go by it',
  ],
  [
    /^(?:orderedCosts|companyBudgets?|costPlans?|recordFollowers|dueRules|meterReadings|stepDeadlines|placePlans)\b|creditLimit/u,
    'costs, limits or what is due are worked out by it',
  ],
  [
    /^(?:derivedDecimals|calculatedDisplayFields|logicBlocks|lineFills)\b/u,
    'a calculation reads through it',
  ],
  [
    /^documentGenerations\b|^operations\[\]\.opens\b/u,
    'the system writes it, or prices and bills are made by it',
  ],
];

/**
 * The places of every link of a design, by one walk: the form asks for all of
 * its links at once. An entry of `conditions` is told by its kind, for some of
 * them only check and others decide who may act.
 */
export function linkUses(
  definition: unknown,
): (relationId: string) => readonly string[] {
  const found = new Map(
    rowsOf(definition, 'relations').map((row) => [
      String(row.relationId),
      new Set<string>(),
    ]),
  );
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'string') {
      if (path !== 'relations[].relationId') found.get(value)?.add(path);
    } else if (Array.isArray(value))
      for (const one of value)
        walk(
          one,
          path.endsWith('.conditions') && isObject(one)
            ? `${path}[${String(one.kind)}]`
            : `${path}[]`,
        );
    else if (isObject(value) && live(value))
      for (const [key, one] of Object.entries(value))
        walk(one, path ? `${path}.${key}` : key);
  };
  walk(definition, '');
  return (relationId) => [...(found.get(relationId) ?? [])].sort();
}

/** The links a button or a step copies this one into; one that is itself more
 * than a name makes this one so. */
const copiedInto = (definition: unknown, relationId: string): string[] =>
  [
    ...rowsOf(definition, 'documentGenerations')
      .filter(live)
      .map(({ target }) => target),
    ...rowsOf(definition, 'operations')
      .filter(live)
      .map(({ opens }) => opens),
  ].flatMap((made) =>
    rowsOf(made, 'header')
      .filter(({ from }) => from === relationId)
      .map(({ to }) => String(to)),
  );
const COPIED =
  /^(?:documentGenerations\[\]\.target|operations\[\]\.opens)\.header\[\]\.(?:from|to)$/u;

/** Null: it is no more than a name. Otherwise why it is not, as part of a
 * sentence ("..., because it decides whose records a role sees"). */
export function linkIsMoreThanAName(
  definition: unknown,
  relationId: string,
  uses: (relationId: string) => readonly string[] = linkUses(definition),
  asked: ReadonlySet<string> = new Set(),
): string | null {
  for (const path of uses(relationId)) {
    if (COPIED.test(path)) continue;
    // What decides is asked first: a harmless place never hides it.
    const why = LINK_MORE_THAN_A_NAME.find(([one]) => one.test(path))?.[1];
    if (why) return why;
    if (!LINK_ONLY_A_NAME.some((one) => one.test(path)))
      return 'another part of the application works by it';
  }
  // RECORD-TREE-6: a link of a tree in which what is a role's own passes down.
  if (
    recordTreesOf(definition).some(
      ({ treeId, links }) =>
        links.includes(relationId) &&
        rowsOf(definition, 'roleReads').some(
          ({ ownTreeId }) => ownTreeId === treeId,
        ),
    )
  )
    return 'it decides whose records a role sees';
  const below = new Set([...asked, relationId]);
  for (const to of copiedInto(definition, relationId))
    if (!below.has(to)) {
      const why = linkIsMoreThanAName(definition, to, uses, below);
      if (why)
        return `a button or a step copies it into a link of which this holds: ${why}`;
    }
  return null;
}

/** Parts of a design that show a field, find records by it or only check it. */
const FIELD_ONLY_SHOWN: ReadonlySet<string> = new Set([
  'assertions',
  'calculatedDisplayFields',
  'changeHistories',
  'fileImports',
  'recordCodes',
  'oddRules',
  'recordCopies',
  'partnerCodes',
  'otherNames',
  'recordTrees',
  'newBeside',
  'readyBefore',
  'connectorBindings',
  'createOnlyFields',
  'customerLinks',
  'dateTimeFields',
  'derivedDecimals',
  'derivedTotals',
  'documentGenerations',
  'documentTemplateRevisions',
  'entities',
  'erasings',
  'fields',
  'firstPages',
  'ownPages',
  'formulaRules',
  'logicalFields',
  'mapPlacements',
  'outsideForms',
  'outsideViews',
  'permissions',
  'queries',
  'resolvedValues',
  'roleReads',
  'rollups',
  'stateMachines',
  'storageMappings',
  'surfaces',
]);
/** Parts of an action that book, count or post. */
const ENGINES = [
  'booking',
  'custody',
  'documentPosting',
  'lineStock',
  'openItem',
  'openItemApplication',
  'progress',
  'stockCost',
  'gatheredCost',
  'structure',
] as const;

/**
 * The same of a field that is no amount: a lot, a reason that decides a tax,
 * the hour a booking begins. Null: nothing works with it but people.
 */
export function fieldIsWorkedWith(
  definition: unknown,
  fieldId: string,
): string | null {
  const names = (tree: unknown) =>
    (JSON.stringify(tree) ?? '').includes(`"${fieldId}"`);
  if (
    rowsOf(definition, 'stateMachines').some(
      ({ stateField }) =>
        isObject(stateField) && stateField.fieldId === fieldId,
    )
  )
    return 'it is the stage of the record';
  // BILL-ACCOUNT-1: the account a line says may start as the usual one of its
  // supplier or item. The person who issues reads it before the yes.
  if (saysLineAccount(definition, fieldId)) return null;
  if (
    rowsOf(definition, 'operations')
      .filter(live)
      .some((operation) => ENGINES.some((engine) => names(operation[engine])))
  )
    return 'bookings, stock or the books work with it';
  for (const section of Object.keys(isObject(definition) ? definition : {}))
    if (
      section !== 'operations' &&
      !FIELD_ONLY_SHOWN.has(section) &&
      rowsOf(definition, section).some((row) => live(row) && names(row))
    )
      return 'another part of the application works by it';
  return holdsAnId(definition, fieldId)
    ? 'it holds the ID of a record a person picks'
    : null;
}

/** BILL-ACCOUNT-1: the text of a document's lines that holds their account. */
export const saysLineAccount = (
  definition: unknown,
  fieldId: string,
): boolean =>
  rowsOf(definition, 'openItemPostings').some(
    ({ counterRole }) =>
      isObject(counterRole) && counterRole.lineAccountFieldId === fieldId,
  );

/** BILL-CONTROL-1: a line of text a company added to a money document that has
 * no lines (a payment, a receipt), such as the account it is paid to. Nothing
 * works by it, and no amount of a document ever starts by itself. */
export const textOfPayment = (
  definition: unknown,
  entityId: string,
  fieldId: string,
): boolean =>
  /:field\.custom_/u.test(fieldId) &&
  rowsOf(definition, 'openItems').some(
    (item) =>
      item.entityId === entityId &&
      item.lines === undefined &&
      !Object.values(item).includes(fieldId),
  ) &&
  rowsOf(definition, 'fields').some(
    (field) =>
      field.fieldId === fieldId &&
      isObject(field.fieldType) &&
      field.fieldType.kind === 'textFieldType' &&
      field.numbering === undefined,
  );

/** A text that a record picker fills (BUILTIN-LINKS-2): no line of text. */
export const holdsAnId = (definition: unknown, fieldId: string): boolean =>
  rowsOf(definition, 'surfaces').some(({ documentEditor }) =>
    ['headerFields', 'lineFields'].some((key) =>
      rowsOf(documentEditor, key).some(
        (one) => one.fieldId === fieldId && one.reference !== undefined,
      ),
    ),
  );

/** Every link that is filled in by itself and may not be (any more), with why
 * and with both ways out. Asked of each change that is saved. */
export function startedLinkProblem(
  definition: unknown,
  nameOf: (relationId: string) => string,
): string | null {
  const starts = rowsOf(definition, 'resolvedValues').filter(
    (row) => row.kind === 'start' && row.suggest !== true,
  );
  if (!starts.length) return null;
  const links = new Set(
    rowsOf(definition, 'relations').map((row) => String(row.relationId)),
  );
  const uses = linkUses(definition);
  for (const { fieldId } of starts) {
    const id = String(fieldId);
    const why = links.has(id)
      ? linkIsMoreThanAName(definition, id, uses)
      : null;
    if (why) return moreThanAName(nameOf(id), why);
  }
  return null;
}
export const moreThanAName = (name: string, why: string): string =>
  `“${name}” cannot be filled in by itself from a linked record, because ${why}. Take that rule off (“What a field starts as”) or let it only suggest a value on the form; or leave this change out.`;

/** CHOICE-MEMORY-1: the fields that are remembered, each after those it is
 * remembered by, as far as they do not wait for each other. */
export function memoriesInOrder(
  starts: readonly StartingValueDeclaration[],
): readonly StartingValueDeclaration[] {
  const waiting = [...starts];
  const order: StartingValueDeclaration[] = [];
  while (waiting.length) {
    const at = waiting.findIndex(
      ({ remembers }) =>
        !remembers?.same.some(({ fieldId }) =>
          waiting.some((one) => one.fieldId === fieldId),
        ),
    );
    order.push(...waiting.splice(Math.max(at, 0), 1));
  }
  return order;
}

/**
 * The links that start, each after those it is looked up through, so that a
 * value that starts through a link finds it filled. `circle`: the links that
 * wait for each other.
 */
export function startingLinksInOrder(
  starts: readonly StartingValueDeclaration[],
  isLink: (id: string) => boolean,
):
  | readonly StartingValueDeclaration[]
  | { readonly circle: readonly StartingValueDeclaration[] } {
  const links = new Map(
    starts
      .filter(({ fieldId }) => isLink(fieldId))
      .map((one) => [one.fieldId as string, one] as const),
  );
  const done = new Set<string>();
  const order: StartingValueDeclaration[] = [];
  const visit = (
    id: string,
    above: readonly string[],
  ): readonly string[] | null => {
    const start = links.get(id);
    if (!start || done.has(id)) return null;
    if (above.includes(id)) return above.slice(above.indexOf(id));
    for (const { relationId } of [
      start,
      ...(start.next ?? []),
      ...(start.otherwise?.kind === 'linked' ? [start.otherwise] : []),
      // CHOICE-MEMORY-1: by which links of the record it is remembered.
      ...(start.remembers?.same ?? []).flatMap((one) =>
        one.via.length ? [] : [{ relationId: one.fieldId }],
      ),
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
    if (circle) return { circle: circle.map((one) => links.get(one)!) };
  }
  return order;
}
