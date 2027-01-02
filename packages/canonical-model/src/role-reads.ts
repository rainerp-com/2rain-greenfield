import { mustBeGiven } from './older-may-lack.js';
import { derivedStateFieldId } from './board.js';
import {
  engineCatalogue,
  listsTold,
  type EngineCatalogue,
} from './engine-sources.js';
import { standardCostFieldIds } from './item-costs.js';
import { recordReadQuery } from './record-read-query.js';
import { bindRecordTrees, recordTreesOf } from './record-tree.js';
import { keptToOwn, type RoleReadDeclaration } from './role-reads-schema.js';
import {
  startingValueCopies,
  startingValueFields,
  startingValueReads,
  startingValues,
  type StartingValueDeclaration,
} from './starting-value-schema.js';
import { takenTitles } from './taken-titles.js';

/**
 * READ-SCOPE-1: what follows from a `roleReads` entry in one application, and
 * what stands in its way.
 *
 * As `link-set-dependents.ts` does it, nothing here looks for known kinds of
 * declaration. The whole definition is walked, and every place that names a
 * hidden field is looked up in a closed list by its generalized path
 * (`surfaces[].form.fields[].fieldId`):
 *
 * - `withheld`: the query gateway takes the field out for this reader, and the
 *   page leaves it out (`withheld-fields.ts`);
 * - `follows`: a value is worked out from it, so that value is hidden too;
 * - anything else would still show it, so the change is refused, in words.
 *   Among these is all that leaves by itself: a paper sent by email
 *   (`documentEmails`), a link sent to a customer (`customerLinks`), an
 *   automatic step (`workflows`), a reminder of what is due (`dueRules`), a
 *   printed paper and its file (`documentTemplateRevisions`). A list's
 *   download, and the assistant, read through the same gateway as a page. A
 *   kind of declaration added later is refused here until somebody rules on it.
 *
 * ROLE-PDF-1: a paper of the record's own fields and lines is the one printed
 * part that may stand beside a role: whoever makes or opens it is asked what
 * their roles show them (`document-attachments.ts`). One that reaches other
 * records, or takes its number from the hidden field, is refused as before.
 *
 * A part that chooses the text it shows by itself names no field: those are
 * listed in `taken-titles.ts` and count as anything else that shows it.
 */
type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rowsOf = (definition: unknown, key: string): readonly Json[] => {
  const found = isObject(definition) ? definition[key] : undefined;
  return Array.isArray(found) ? found.filter(isObject) : [];
};
const target = (value: unknown): string =>
  isObject(value) ? String(value.targetId ?? '') : '';
const active = (row: Json): boolean => row.lifecycle !== 'retired';

/** Where a field may stand and is taken out when this person reads. */
const WITHHELD: readonly RegExp[] = [
  // The declaration itself, and what it is made of.
  /^fields\[\]\.(?:tellsF|f)ieldId$/u,
  /^(?:dateTimeFields|logicalFields|createOnlyFields)\[\]\.fieldId$/u,
  /^(?:calculatedDisplayFields|derivedDecimals|derivedTotals|rollups)\[\]\.fieldId$/u,
  /^queries\[\]\.selections\[\]\.field\.targetId$/u,
  // A page, its columns, saved lists and forms.
  /^surfaces\[\]\.list\.columns\[\]\.field$/u,
  /^surfaces\[\]\.list\.views\[\]\.(?:filters|before|linked)\[\]\.field$/u,
  // SMART-LIST-1: such a view goes whole, and the gateway refuses its condition.
  /^surfaces\[\]\.list\.views\[\]\.conditions\.(?:where\..*fieldId|currencies\[\]\.(?:of|by))$/u,
  /^surfaces\[\]\.form\.fields\[\]\.fieldId$/u,
  /^surfaces\[\]\.composition\.fields\[\]\.field$/u,
  /^surfaces\[\]\.composition\.children\[\]\.columns\[\]\.field$/u,
  /^surfaces\[\]\.composition\.children\[\]\.sort\[\]\.fieldId$/u,
  /^surfaces\[\]\.documentEditor\.(?:header|line)Fields\[\]\.fieldId$/u,
  // BUDGET-CHARTS-1: the statement then shows this reader no budget at all.
  /^companyBudget\.(?:account|month|amount)FieldId$/u,
  // SMALL-GAPS-271: what is ordered is withheld whole without it.
  /^orderedCosts\[\]\.amountFieldId$/u,
  /^orderedCosts\[\]\.quantity\.(?:billed\[\]\.)?(?:unitF|f)ieldId$/u,
  // A report that reads it is withheld whole; this is what a report may use.
  /^entities\[\]\.reportSource\.amounts\[\]\.(?:fieldId|currency\.fieldId)$/u,
  /^surfaces\[\]\.report\.body\.(?:(?:dimensions|operands|filters)\[\]|measures\[\]\.operator)\.fieldId$/u,
  // BOOKS-REPORT-1: over the rows of a source each column is asked for by
  // itself: a figure reads "Not shown to you", and a report that sorts, counts
  // or is timed by one is refused in words.
  /^surfaces\[\]\.report\.body\.engine\./u,
  // JOB-GAPS-276: an amount a fill copies is asked for at the press, and
  // whoever may not see it adds the lines without it. What it is copied into
  // must be hidden as well (`copiedInto`).
  /^lineFills\[\]\.amounts\[\]\.(?:from|to)$/u,
  // CODE-READ-1: a company's own query that names it, for a column or only to
  // narrow, gives this person no answer at all; it stops before its program
  // runs (`company-query-read.ts`). A choice named only in `gives` is not asked:
  // it shows a label of the design, no record's value.
  /^logicBlocks\[\]\.looksUp\.(?:reads\[\]\.(?:columns|only)\[\]\.of|gives\.columns\[\]\.value\.fieldId)$/u,
  // COPY-RECORD-1: read at the press as this person; what they may not see is
  // left out of the new record, and said.
  /^recordCopies\[\]\.(?:along\[\]|asksField)$/u,
  // ASKED-SHORT-1: kept beside an ask, and told only in a column that asks for the
  // right to this very field.
  /^askedShort\[\]\.worthFieldId$/u,
  // FIRST-PAGE-1: Late leaves out a rule by a date this person may not see.
  /^stepDeadlines\[\]\.by\.fieldId$/u,
  // OUTSIDE-1: what a role of the company does not see says nothing of what a
  // customer is shown. No person of a role reads by it; the page that shows
  // staff what outsiders see has to read as that person, through the gateway.
  /^outsideViews\[\]\.(?:(?:only|order|parts\[\](?:\.parts\[\])?)\.fieldId|narrowBy\[\])$/u,
  // OUTSIDE-1-C6: what people outside fill in; it shows no record to anybody.
  /^outsideForms\[\]\.(?:(?:lines\.)?fields\[\]\.fieldId|lines\.manyField|dates\.(?:from|until)|said\.(?:amountField|atField))$/u,
  // ROUTES-3: a list tells nothing that rests on a field kept from the person.
  /^placePlans\[\]\./u,
  // and how long it is kept: an owner reads that page, and no value stands on it.
  /^erasings\[\]\.(?:after|parts\[\])\.fieldId$/u,
];

/** Values worked out from a field: hidden with it, wherever they stand. */
const WORKED_OUT = [
  'calculatedDisplayFields',
  'derivedDecimals',
  'derivedTotals',
  'rollups',
] as const;

/**
 * Where a record type of which a role sees only its own records may be named,
 * by the parts that are about that very type (or its lines): each of them
 * reads through the one gateway, or is asked there first.
 */
const OWN_PARTS: ReadonlySet<string> = new Set([
  // BANK-MATCH-1: days, an amount and account numbers; it reads no record.
  'amountMatching',
  'calculatedDisplayFields',
  'createOnlyFields',
  'dateTimeFields',
  'derivedDecimals',
  'derivedTotals',
  'entities',
  // BANK-RULES-1: its rows and records are read by the one who presses, through
  // the reader of every source.
  'rowRules',
  // OUTSIDE-1, E: how long it is kept. The list asks who may read each record.
  'erasings',
  // GOING-OUT-1: says how far ahead a date lies; it reads no record.
  'farDates',
  // ASKED-SHORT-1: says of which types an ask is kept; it reads no record.
  'askedShort',
  // NEW-BESIDE-1: says which form opens beside a link; it reads no record.
  'newBeside',
  'fields',
  'formulaRules',
  'logicalFields',
  'operations',
  // OUTSIDE-1: for people outside; the same holds as for a hidden field.
  'outsideForms',
  'outsideViews',
  'permissions',
  'queries',
  // COPY-RECORD-1: read through the one gateway, as whoever presses.
  'recordCopies',
  'relations',
  'rollups',
  'stateMachines',
  // FIRST-PAGE-1: Late asks whose the record is, in its SQL.
  'stepDeadlines',
  // BILL-FIRST-1: how many days back stock is dated; it reads no record.
  'stockBack',
  'storageMappings',
  'surfaces',
]);
/** What an action or a page of the type may not be: it reads beside the gate.
 * The time clock and the work log read through the record's own get. */
const OWN_EXCEPT: readonly RegExp[] = [
  // Whole bindings of an action are ruled on by their key (`ACTION_KEYS`).
  /^operations\[\]\.(?:booking|custody|documentPosting|lineFill|lineStock|openItem|openItemApplication|opens|progress|stockCost|structure)\./u,
  /^surfaces\[\]\.(?:calendarResourceRows|launcher|map|measure|timeline)\./u,
  /^stateMachines\[\]\.transitions\[\]\.linkedSteps/u,
];
const STARTS_FROM =
  /^resolvedValues\[\]\.(?:sourceFieldId|atLeastFieldId|otherwise\.fieldId|bands\.)/u;
/** Where another type may name it: a link, whose name is withheld, a list of
 * linked records, a total or a report, which are withheld whole. */
const OWN_NAMED_BY_OTHERS: readonly RegExp[] = [
  // What the platform tries on a new release, on records of its own.
  /^assertions\[\]\.invocation\./u,
  // An action a role loses: it names the action, and shows nothing.
  /^operationRoleNarrowings\[\]\.operationId$/u,
  // CODE-READ-1: a query over records of which the person sees only their own
  // is withheld whole, or says that it is worked out from those alone.
  /^logicBlocks\[\]\.looksUp\./u,
  /^relations\[\]\.(?:relationId|sourceEntity\.targetId|targetEntity\.targetId)$/u,
  /^rollups\[\]\./u,
  /^surfaces\[\]\.report\.body\./u,
  /^surfaces\[\]\.list\.columns\[\]\./u,
  /^surfaces\[\]\.form\.(?:fields|relations)\[\]\./u,
  /^surfaces\[\]\.composition\.(?:fields|children)\[\]\./u,
  /^surfaces\[\]\.composition\.actions\[\]\.navigate\./u,
  /^surfaces\[\]\.documentEditor\.(?:header|line)(?:Fields|Relations)\[\]\./u,
  // RECORD-TREE-1: a tree says which links lead up, and opens no record. A list
  // kept to what stands under one record asks this rule of its own rows, of the
  // record at the top and of the records its rows link to.
  /^recordTrees\[\]\.links\[\]$/u,
  // OUTSIDE-1: a field of a linked record, for people outside. Staff who look
  // read it through the gateway, which says of others that they are not shown.
  /^outsideViews\[\]\.parts\[\](?:\.parts\[\])?\.(?:fieldId|relationId)$/u,
  // OUTSIDE-1-C6: a line of a form names the type by the link it is chosen by.
  /^outsideForms\[\]\.lines\.(?:relationId|chosen\.relationId)$/u,
];

/**
 * What each key of an action, and of a stage change, means for a role that
 * does not see a field (`hide`) or sees only its own records (`own`). A part
 * that is attached by its place, as an approval is, names neither the field
 * nor the type, so the list of paths cannot find it. A key that is not here is
 * refused for both, and a test holds the list against the language.
 *
 * - `named`: it can only tell what it names; the lists of paths decide.
 * - `asked`: the running application asks this person's own rule there.
 * - `refused`: it reaches records or figures no rule is asked for.
 */
type Ruling = 'named' | 'asked' | 'refused';
const plainKeys = { hide: 'named', own: 'named' } as const;
const reaches = { hide: 'named', own: 'refused' } as const;
const asks = { hide: 'asked', own: 'asked' } as const;
export const ACTION_KEYS: Readonly<
  Record<string, { readonly hide: Ruling; readonly own: Ruling }>
> = {
  booking: reaches,
  // The request, its card, its history and the decision (serving-gateways.ts).
  changeApproval: asks,
  confirmation: plainKeys,
  custody: reaches,
  documentPosting: reaches,
  effect: plainKeys,
  generationTarget: reaches,
  kind: plainKeys,
  label: plainKeys,
  lifecycle: plainKeys,
  lineStock: reaches,
  module: plainKeys,
  opens: reaches,
  operationId: plainKeys,
  orderAction: reaches,
  permission: plainKeys,
  precondition: plainKeys,
  readBack: plainKeys,
  schemaVersion: plainKeys,
  stagedChangeWriter: reaches,
  stockBinding: reaches,
  stockCost: reaches,
  gatheredCost: reaches,
  structure: reaches,
  tier: plainKeys,
  // Both start with the person's own read of the record.
  timeClock: { hide: 'named', own: 'asked' },
  workLog: { hide: 'named', own: 'asked' },
};
export const STAGE_CHANGE_KEYS: typeof ACTION_KEYS = {
  approval: asks,
  argumentFields: plainKeys,
  conditions: plainKeys,
  fromState: plainKeys,
  kind: plainKeys,
  label: plainKeys,
  linkedSteps: reaches,
  meaning: plainKeys,
  orderKey: plainKeys,
  permission: plainKeys,
  schemaVersion: plainKeys,
  toState: plainKeys,
  transitionId: plainKeys,
};

/** The first part of an action on `types` that `rule` does not allow. */
function refusedByPlace(
  definition: unknown,
  types: ReadonlySet<string>,
  rule: 'hide' | 'own',
): Mention | null {
  const first = (
    section: string,
    row: Json,
    at: Json,
    keys: typeof ACTION_KEYS,
  ): Mention | null => {
    const key = Object.keys(at).find(
      (one) =>
        at[one] !== undefined && (keys[one]?.[rule] ?? 'refused') === 'refused',
    );
    return key === undefined ? null : { section, row, path: key };
  };
  for (const row of rowsOf(definition, 'operations'))
    if (active(row) && types.has(homeOf(definition, 'operations', row) ?? '')) {
      const found = first('operations', row, row, ACTION_KEYS);
      if (found) return found;
    }
  for (const row of rowsOf(definition, 'stateMachines'))
    if (active(row) && types.has(target(row.entity)))
      for (const change of rowsOf(row, 'transitions')) {
        const found = first('stateMachines', change, change, STAGE_CHANGE_KEYS);
        if (found) return found;
      }
  return null;
}

/** ROLE-PDF-1: whether a paper prints its own record and its lines alone. */
const printsOnlyOwn = (row: Json): boolean =>
  row.statementSource === undefined &&
  rowsOf(row, 'layout').every(
    (block) =>
      ['heading', 'text'].includes(String(block.kind)) ||
      (block.kind === 'field' && block.via === undefined) ||
      (block.kind === 'table' &&
        rowsOf(block, 'columns').every(({ via }) => via === undefined)),
  );

/** Whether a paper names this field only where it prints it of its own record. */
function printsOwn(row: Json, fieldId: string): boolean {
  const fields = new Set<string>();
  for (const block of rowsOf(row, 'layout'))
    for (const place of block.kind === 'table'
      ? rowsOf(block, 'columns')
      : block.kind === 'field'
        ? [block]
        : [])
      if (place.via === undefined) fields.add(String(place.fieldId));
  const others = rowsOf(row, 'layout').map((block) =>
    block.kind === 'table'
      ? {
          ...block,
          columns: rowsOf(block, 'columns').filter(
            ({ via }) => via !== undefined,
          ),
        }
      : block.kind === 'field' && block.via === undefined
        ? {}
        : block,
  );
  return (
    fields.has(fieldId) &&
    !JSON.stringify({ ...row, layout: others }).includes(`"${fieldId}"`)
  );
}

/** Those of `fieldIds` that some paper of the design prints of its own record. */
export const printedOwn = (
  definition: unknown,
  fieldIds: readonly string[],
): readonly string[] =>
  fieldIds.filter((id) =>
    rowsOf(definition, 'documentTemplateRevisions').some((paper) =>
      printsOwn(paper, id),
    ),
  );

/**
 * Whether a paper prints what some role of the design does not see, or a type
 * of which it sees only its own records. An older runtime opens such a paper
 * without asking.
 */
export function papersBesideRoleReads(definition: unknown): boolean {
  const papers = rowsOf(definition, 'documentTemplateRevisions');
  return (
    papers.length > 0 &&
    roleReadsOf(definition).some(
      (one) =>
        (keptToOwn(one) &&
          papers.some((paper) => paper.entityId === one.entityId)) ||
        [...roleSees(definition, one.roleKey).hidden].some((id) =>
          papers.some((paper) => printsOwn(paper, id)),
        ),
    )
  );
}

/**
 * ROLE-SEND-1: whether this part only sends a paper of the record itself to
 * its customer: the email of it, or a link to read it. Who sends is asked
 * whose the record is, by the database (`paper_kept_from_roles`, 0379).
 */
const sendsItsPaper = (section: string, row: Json): boolean =>
  section === 'documentEmails' ||
  (section === 'customerLinks' &&
    isObject(row.purpose) &&
    row.purpose.kind === 'view');

/** Whether a type of which some role sees only its own records is sent so. An
 * older runtime would not ask whose the record is. */
export const sendsBesideOwnRecords = (definition: unknown): boolean =>
  roleReadsOf(definition).some(
    (one) =>
      keptToOwn(one) &&
      ['documentEmails', 'customerLinks'].some((section) =>
        rowsOf(definition, section).some(
          (row) => row.entityId === one.entityId && sendsItsPaper(section, row),
        ),
      ),
  );

/** What an owner calls each part of the application. */
const PART_WORDS: Readonly<Record<string, string>> = {
  billingPlans: 'a price or billing rule',
  costObjects: 'the cost of a record',
  companyLook: 'how the application looks',
  connectorBindings: 'an address looked up on a map',
  catalogPricing: 'the prices of the catalog',
  customerLinks: 'a link sent to a customer',
  documentCategories: 'the files of a record',
  documentEmails: 'a paper sent by email',
  documentFields: 'the files or signatures of a record',
  documentGenerations: 'a button that makes another record or an invoice',
  documentMatches: 'a comparison of documents',
  documentTaxes: 'the tax of a document',
  documentTemplateRevisions: 'a printed paper',
  dueRules: 'a rule for what is due again',
  recordFollowers: 'a record that follows another',
  entities: 'the figures offered to reports',
  firstPages: 'the first page of a role',
  ownPages: 'a page of your own',
  menuCounts: 'a number in the menu',
  ownMenu: 'the menu',
  recordTrees: 'a tree of records',
  formulaRules: 'a check made when a record is saved',
  ledgerDimensions: 'the books',
  lineFills: 'lines filled from a list',
  logicBlocks: 'a calculation of your own',
  logicalFields: 'the currency of an amount',
  meterReadings: 'the readings of a meter',
  openItemApplications: 'payments',
  openItemPostings: 'the books',
  openItems: 'an open amount',
  operations: 'an action',
  orderedCosts: 'what is ordered for a record and not billed',
  postingRules: 'the books',
  progressLinks: 'a count of what is done',
  progressMeasures: 'a count of what is done',
  quantityEntries: 'a measured amount',
  queries: 'the search for records',
  readyBefore: 'what has to be done before an action',
  rowRules: 'a rule that goes by the rows of a list',
  resolvedValues: 'a price or value looked up on another record',
  stateMachines: 'an action, its condition or its approval',
  placePlans: 'the order and times of work at a place',
  stepDeadlines: 'the day a stage must be done by',
  workflows: 'an automatic step',
};

/** What an owner calls the parts one section of a design holds. */
export const partWords = (section: string): string =>
  PART_WORDS[section] ?? 'another part of the application';

interface Mention {
  readonly path: string;
  readonly section: string;
  readonly row: Json;
}

/** PAY-FILE-1: a condition that says who changed a field and when, and never
 * what it is or was (`field-changed.ts`): made for the person who may not read
 * it. Every other condition is a place like any other. */
const tellsNoValue = (value: Json, path: string): boolean =>
  value.kind === 'unchangedFor' &&
  path === 'stateMachines[].transitions[].conditions[]';

/** Every place of the live definition that names one of `ids`. */
function mentions(definition: unknown, ids: ReadonlySet<string>): Mention[] {
  const found: Mention[] = [];
  if (!isObject(definition) || ids.size === 0) return found;
  const walk = (value: unknown, path: string, section: string, row: Json) => {
    if (typeof value === 'string') {
      if (ids.has(value)) found.push({ path, section, row });
    } else if (Array.isArray(value))
      for (const entry of value) walk(entry, `${path}[]`, section, row);
    else if (isObject(value) && !tellsNoValue(value, path))
      for (const [key, entry] of Object.entries(value)) {
        // An ID may be a key as well: no listed path has one.
        if (ids.has(key)) found.push({ path: `${path}.{key}`, section, row });
        walk(entry, `${path}.${key}`, section, row);
      }
  };
  for (const [section, value] of Object.entries(definition)) {
    // PARTS-1: what is not there is shown to nobody.
    if (section === 'roleReads' || section === 'partsAway') continue;
    if (Array.isArray(value)) {
      for (const row of value)
        if (!isObject(row)) walk(row, `${section}[]`, section, {});
        else if (active(row)) walk(row, `${section}[]`, section, row);
    } else walk(value, section, section, {});
  }
  return found;
}

/** The values of a design that start from another record. */
export const startsOf = (
  definition: unknown,
): readonly StartingValueDeclaration[] =>
  startingValues(
    rowsOf(definition, 'resolvedValues'),
  ) as unknown as readonly StartingValueDeclaration[];

const isStart = ({ section, row }: Mention): boolean =>
  section === 'resolvedValues' && startsOf({ [section]: [row] }).length > 0;

/**
 * What a value that starts from another record tells of what it was made of.
 * The two fields of its evidence tell all of it, and the value. The value
 * tells it too, but for one the role is shown: with a mark-up between, that
 * tells only what it may take over as it is.
 */
export function startTells(
  rule: Parameters<typeof startingValueFields>[0],
  from: readonly string[],
  copies: readonly string[],
  shown: ReadonlySet<string>,
): readonly { readonly fieldId: string; readonly from: readonly string[] }[] {
  const [value, ...evidence] = startingValueFields(rule) as [string];
  return [
    { fieldId: value, from: shown.has(value) ? copies : from },
    ...(evidence as readonly string[]).map((fieldId) => ({
      fieldId,
      from: [...from, value],
    })),
  ];
}

/** `fieldIds` and every value worked out from them, on any record type, but
 * for the prices in `shown`. */
export function hiddenWith(
  definition: unknown,
  fieldIds: readonly string[],
  shown: readonly string[] = [],
  /** Dependencies of stored values that the current design alone cannot name. */
  also: readonly { readonly fieldId: string; readonly from: unknown }[] = [],
): ReadonlySet<string> {
  const hidden = new Set(fieldIds);
  if (!hidden.size) return hidden;
  const seen = new Set(shown);
  followHiddenFields(hidden, [
    ...also,
    ...WORKED_OUT.flatMap((section) =>
      rowsOf(definition, section).map(({ fieldId, ...from }) => ({
        fieldId: String(fieldId),
        from,
      })),
    ),
    // PRICE-LIST-ANY-1: a field that says of itself which one it tells, for as
    // long as it is there, also when no rule fills it any more.
    ...rowsOf(definition, 'fields').flatMap(({ fieldId, tellsFieldId }) =>
      typeof tellsFieldId === 'string'
        ? [{ fieldId: String(fieldId), from: [tellsFieldId] }]
        : [],
    ),
    ...startsOf(definition).flatMap((rule) =>
      startTells(
        rule,
        startingValueReads(rule),
        startingValueCopies(rule),
        seen,
      ),
    ),
  ]);
  return hidden;
}

/** Follow the same exact field names in the design and in the saved
 * calculations and copies of earlier releases. Extend the caller's set. */
export function followHiddenFields(
  hidden: Set<string>,
  formulas: readonly { readonly fieldId: string; readonly from: unknown }[],
): void {
  if (!hidden.size || !formulas.length) return;
  const made = formulas.map(({ fieldId, from }) => ({
    fieldId,
    text: JSON.stringify(from) ?? '',
  }));
  let inputs: ReturnType<typeof quotedInputs> | undefined;
  // Keep the previous declaration and insertion order, including cycles.
  for (let before = -1; before !== hidden.size;) {
    before = hidden.size;
    // A few direct checks take less work than splitting every expression.
    if (before <= 8) {
      for (const { fieldId, text } of made)
        if ([...hidden].some((id) => text.includes(`"${id}"`)))
          hidden.add(fieldId);
      continue;
    }
    inputs ??= quotedInputs(made, hidden);
    for (const { fieldId, names } of inputs)
      if (names.some((id) => hidden.has(id))) hidden.add(fieldId);
  }
}

/** An app may have thousands of waiting fields. Index the quoted names
 * in each expression once. A literal match in the serialized text
 * includes keys and exact strings. Do not unescape labels or match parts
 * of longer names. A name containing a quote can span several pieces. */
function quotedInputs(
  made: readonly { readonly fieldId: string; readonly text: string }[],
  hidden: ReadonlySet<string>,
) {
  const possible = new Set([...hidden, ...made.map(({ fieldId }) => fieldId)]);
  const quoted = [...possible].filter((id) => id.includes('"'));
  return made.map(({ fieldId, text }) => {
    const names = text
      .split('"')
      .slice(1, -1)
      .filter((id) => possible.has(id));
    for (const id of quoted) if (text.includes(`"${id}"`)) names.push(id);
    return { fieldId, names };
  });
}

export function roleReadsOf(
  definition: unknown,
): readonly RoleReadDeclaration[] {
  return rowsOf(
    definition,
    'roleReads',
  ) as unknown as readonly RoleReadDeclaration[];
}

/** All that one role does not see, and the prices it is shown. */
export function roleSees(
  definition: unknown,
  roleKey: string,
  chosen?: readonly string[],
) {
  const mine = roleReadsOf(definition).filter((one) => one.roleKey === roleKey);
  const shown = mine.flatMap(({ shownFieldIds }) => shownFieldIds ?? []);
  return {
    shown,
    hidden: hiddenWith(
      definition,
      chosen ?? mine.flatMap(({ hiddenFieldIds }) => hiddenFieldIds ?? []),
      shown,
    ),
  };
}

/** What an item costs, and everything that tells it. */
export const costsOf = (definition: unknown): ReadonlySet<string> =>
  hiddenWith(
    definition,
    rowsOf(definition, 'entities').flatMap((entity) =>
      standardCostFieldIds(String(entity.entityId)),
    ),
  );

/** The prices of a type that are made of an amount and a mark-up. */
export function markedUpPrices(
  definition: unknown,
  entityId: string,
): readonly StartingValueDeclaration[] {
  return startsOf(definition).filter(
    (rule) => rule.entityId === entityId && rule.bands !== undefined,
  );
}

/** The fields that say how much is put on top of a cost. */
export const markUpFields = ({
  bands,
}: Pick<StartingValueDeclaration, 'bands'>): readonly string[] =>
  bands ? [bands.upToFieldId, bands.percentFieldId] : [];

export const declaresRoleReads = (definition: unknown): boolean =>
  roleReadsOf(definition).length > 0;

const labels = (definition: unknown, section: string, key: string) =>
  new Map(
    rowsOf(definition, section).map((row) => [
      String(row[key]),
      String(row.label ?? row[key]),
    ]),
  );

/** What each field is called; a total is no field of its type and names itself. */
export const fieldLabels = (definition: unknown): ReadonlyMap<string, string> =>
  new Map([
    ...WORKED_OUT.flatMap((section) => [
      ...labels(definition, section, 'fieldId'),
    ]),
    ...labels(definition, 'fields', 'fieldId'),
  ]);

/** The roles that can be kept from something: made of named permissions. */
export function restrictableRoles(
  definition: unknown,
): readonly { readonly roleKey: string; readonly label: string }[] {
  return rowsOf(definition, 'staffRoles')
    .filter(
      (role) =>
        Array.isArray(role.applicationPermissions) && role.manageStaff !== true,
    )
    .map((role) => ({
      roleKey: String(role.roleKey),
      label: String(role.label),
    }));
}

/** DOOR-1: a role for an app of the company, never for a person. */
export const forApp = (definition: unknown, roleKey: string): boolean =>
  rowsOf(definition, 'staffRoles').some(
    ({ roleKey: key, choices }) =>
      key === roleKey && Array.isArray(choices) && choices.includes('app'),
  );

/** The person a link names: the type a sign-in can be linked to. */
const peopleTypes = (definition: unknown): ReadonlySet<string> =>
  new Set(
    rowsOf(definition, 'entities')
      .filter((entity) => active(entity) && entity.accountLinkTarget)
      .map((entity) => String(entity.entityId)),
  );

/** The types whose records stand for somebody who can sign in. */
export const personTypes = (definition: unknown): readonly string[] => [
  ...peopleTypes(definition),
];

/** The links of a type that can name the signed-in person. */
export function personLinks(
  definition: unknown,
  entityId: string,
): readonly string[] {
  const people = peopleTypes(definition);
  return rowsOf(definition, 'relations')
    .filter(
      (relation) =>
        active(relation) &&
        relation.ownership === 'reference' &&
        relation.cardinality !== 'manyToMany' &&
        target(relation.sourceEntity) === entityId &&
        people.has(target(relation.targetEntity)),
    )
    .map((relation) => String(relation.relationId));
}

const ownerBuilt = (id: string): boolean =>
  /:(?:entity|field|relation)\.custom_/u.test(id);

/** The fields the company added to a type, which it may hide. */
export function hideableFields(
  definition: unknown,
  entityId: string,
): readonly { readonly fieldId: string; readonly label: string }[] {
  return rowsOf(definition, 'fields')
    .filter(
      (field) =>
        active(field) &&
        target(field.entity) === entityId &&
        ownerBuilt(String(field.fieldId)),
    )
    .map((field) => ({
      fieldId: String(field.fieldId),
      label: String(field.label ?? field.fieldId),
    }));
}

export interface RoleReadProblem {
  readonly subject: string;
  /** For the owner: what would still show it, and what to do. */
  readonly rule: string;
}

/** What each part of the page is called, or the part it belongs to. */
function partName(
  definition: unknown,
  { section, row, path }: Mention,
): string {
  const own = row.label ?? row.title ?? row.name;
  if (section === 'surfaces') {
    const named = `“${String(own ?? row.surfaceId)}”`;
    if (path.includes('.labelField'))
      return `the name shown on links, on ${named},`;
    return `the page ${named}`;
  }
  const entityId = [
    row.entityId,
    row.sourceEntityId,
    row.targetId,
    target(row.entity),
    target(row.sourceEntity),
  ].find((id) => typeof id === 'string' && id.includes(':entity.'));
  const type = entityId
    ? labels(definition, 'entities', 'entityId').get(String(entityId))
    : undefined;
  return [
    partWords(section),
    typeof own === 'string' ? `(“${own}”)` : type ? `of ${type}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * The first reason why an entry cannot hold in this application, or null.
 * Asked for every change to a design, whichever part came last: a paper added
 * after a field was hidden is refused as the hiding would be.
 */
export function roleReadsProblem(
  definition: unknown,
  /** BATCH-275: the prices whose cost could be worked out before this change
   * (`pricesTellingCosts`); `recorded` for a design that is live already. */
  toldBefore: ReadonlySet<string> | 'recorded' = new Set(),
): RoleReadProblem | null {
  const declared = roleReadsOf(definition);
  if (declared.length === 0) return null;
  const roles = new Map(
    restrictableRoles(definition).map((role) => [role.roleKey, role.label]),
  );
  const types = labels(definition, 'entities', 'entityId');
  const fieldNames = fieldLabels(definition);
  for (const entry of declared) {
    const subject = entry.entityId;
    const role = roles.get(entry.roleKey);
    if (role === undefined)
      return {
        subject,
        rule: `Something of ${types.get(entry.entityId) ?? entry.entityId} is kept from the role “${labels(definition, 'staffRoles', 'roleKey').get(entry.roleKey) ?? entry.roleKey}”, or shown to it alone. Give that back first (“What a role does not see”); then the role can be taken off or get every permission.`,
      };
    const offered = new Map(
      hideableFields(definition, entry.entityId).map((field) => [
        field.fieldId,
        field.label,
      ]),
    );
    const type = types.get(entry.entityId) ?? entry.entityId;
    for (const fieldId of entry.hiddenFieldIds ?? []) {
      const label = offered.get(fieldId);
      if (label === undefined)
        return {
          subject,
          rule: `Only a field you added to ${type} can be hidden (${fieldNames.get(fieldId) ?? fieldId}).`,
        };
      const problem = hidingProblem(definition, entry, fieldId, label, role);
      if (problem) return { subject: fieldId, rule: problem };
    }
    for (const fieldId of entry.shownFieldIds ?? []) {
      const problem = showingProblem(
        definition,
        entry,
        fieldId,
        offered.get(fieldId),
        role,
        toldBefore === 'recorded' || toldBefore.has(shownKey(entry, fieldId)),
      );
      if (problem) return { subject: fieldId, rule: problem };
    }
    if (keptToOwn(entry)) {
      if (forApp(definition, entry.roleKey))
        return {
          subject,
          rule: `“${role}” is for an app, and an app has no records of its own. Take a field or a whole list from it instead.`,
        };
      if (
        !ownerBuilt(entry.entityId) ||
        (entry.ownRelationId !== undefined &&
          !personLinks(definition, entry.entityId).includes(
            entry.ownRelationId,
          ))
      )
        return {
          subject,
          rule: `Choose a link from ${type}, a record type you built, to a person who can sign in.`,
        };
      const under = ownTreeProblem(definition, entry, type, role);
      if (under) return { subject, rule: under };
      const problem = ownRecordsProblem(definition, entry.entityId, type, role);
      if (problem) return { subject, rule: problem };
    }
  }
  return null;
}

/**
 * MARKUP-1 (B2): the fields a role sees from which it can work out one that is
 * hidden from it, through any number of steps; null when one of them is not
 * seen, or the field is worked out from nothing.
 */
function workedOutOfSeen(
  definition: unknown,
  fieldId: string,
  sees: (id: string) => boolean,
  above: ReadonlySet<string> = new Set(),
): readonly string[] | null {
  if (above.has(fieldId)) return null;
  const below = new Set([...above, fieldId]);
  const through = (id: string) =>
    sees(id) ? [id] : workedOutOfSeen(definition, id, sees, below);
  const all = (ids: readonly string[]) => {
    const from = ids.map(through);
    return from.every((one) => one !== null)
      ? [...new Set(from.flatMap((one) => one!))]
      : null;
  };
  // One that may be taken over as it is tells it by itself; so does one with
  // a percentage on top, which stands in the rule, and one with a table's,
  // for who sees the table.
  for (const rule of startsOf(definition))
    if (rule.fieldId === fieldId)
      for (const ids of [
        ...startingValueCopies(rule).map((id) => [id]),
        ...(rule.percent === undefined ? [] : [[rule.sourceFieldId]]),
        ...(rule.bands ? [[rule.sourceFieldId, ...markUpFields(rule)]] : []),
      ]) {
        const from = all(ids);
        if (from) return from;
      }
  const known = rowsOf(definition, 'fields').map((row) => String(row.fieldId));
  for (const section of WORKED_OUT)
    for (const { fieldId: made, ...rest } of rowsOf(definition, section)) {
      if (made !== fieldId) continue;
      const text = JSON.stringify(rest);
      const found = all(
        known.filter((id) => id !== fieldId && text.includes(`"${id}"`)),
      );
      if (found) return found;
    }
  return null;
}

const shownKey = ({ roleKey }: RoleReadDeclaration, fieldId: string) =>
  `${roleKey} ${fieldId}`;

/** What a price that a role is shown tells of its hidden cost, by the fields
 * the role sees (MARKUP-1, B2). */
function costInSight(
  definition: unknown,
  roleKey: string,
  sourceFieldId: string,
): readonly string[] | null {
  const { hidden } = roleSees(definition, roleKey);
  const costs = costsOf(definition);
  return workedOutOfSeen(
    definition,
    sourceFieldId,
    (id) => !costs.has(id) && !hidden.has(id),
  );
}

/**
 * BATCH-275: the prices shown without a cost that the role can work out, by
 * role and field. MARKUP-1 asks this of a change that is being saved; one that
 * was live before stops nothing, or the company could never save another.
 */
export function pricesTellingCosts(definition: unknown): ReadonlySet<string> {
  const starts = startsOf(definition);
  return new Set(
    roleReadsOf(definition).flatMap((entry) =>
      (entry.shownFieldIds ?? []).flatMap((fieldId) => {
        const rule = starts.find(
          (one) => one.entityId === entry.entityId && one.fieldId === fieldId,
        );
        return rule &&
          costInSight(definition, entry.roleKey, rule.sourceFieldId)?.length
          ? [shownKey(entry, fieldId)]
          : [];
      }),
    ),
  );
}

/**
 * Why a role cannot be shown a price without the cost. It holds as long as
 * the price is made so: taken off, it asks nothing, and the price stays seen.
 */
function showingProblem(
  definition: unknown,
  { roleKey, entityId, hiddenFieldIds }: RoleReadDeclaration,
  fieldId: string,
  label: string | undefined,
  role: string,
  toldBefore: boolean,
): string | null {
  if (label === undefined)
    return `Only a field you added to this record type can be shown as a price (${fieldId}).`;
  const refused = (why: string) =>
    `“${label}” cannot be shown to “${role}” without the cost: ${why}`;
  const starts = startsOf(definition);
  if (starts.some((one) => startingValueFields(one).slice(1).includes(fieldId)))
    return refused('it says what the price was made of.');
  if (hiddenFieldIds?.includes(fieldId))
    return refused(
      'it is hidden from this role as well. Choose one of the two.',
    );
  const rule = starts.find(
    (one) => one.entityId === entityId && one.fieldId === fieldId,
  );
  if (!rule) return null;
  const names = fieldLabels(definition);
  // MARKUP-1 (B2): a table can be hidden from a role, a percentage of the rule
  // itself cannot: whoever opens the design reads it, and so the cost.
  if (rule.percent !== undefined)
    return refused(
      `its percentage stands in the rule itself, where it cannot be hidden, and with both the cost could be worked out. Let it start with a mark-up table instead: one record with “up to” left empty and ${rule.percent} as its percentage gives the same price. Or take the price from the role first.`,
    );
  const { hidden } = roleSees(definition, roleKey);
  const costs = costsOf(definition);
  const copied = startingValueCopies(rule).find(
    (id) => costs.has(id) || hidden.has(id),
  );
  if (copied !== undefined)
    return refused(
      `it may be exactly “${names.get(copied) ?? copied}”, with no mark-up between. Let it start with a mark-up and from nothing else that this role does not see, or take the price from the role first.`,
    );
  if (!costs.has(rule.sourceFieldId) && !hidden.has(rule.sourceFieldId))
    return refused(
      `it starts from “${names.get(rule.sourceFieldId) ?? rule.sourceFieldId}”, which this role sees, and with both the mark-up could be worked out. Hide that from the role too, or take the price from the role first.`,
    );
  const from = toldBefore
    ? null
    : costInSight(definition, roleKey, rule.sourceFieldId);
  if (from?.length)
    return refused(
      `it starts from “${names.get(rule.sourceFieldId) ?? rule.sourceFieldId}”, which is worked out from ${from.map((id) => `“${names.get(id) ?? id}”`).join(' and ')}, and this role sees ${from.length > 1 ? 'all of them' : 'that'}. With the price the mark-up could be worked out. Hide ${from.length > 1 ? 'one of them' : 'that'} from the role too, or take the price from the role first.`,
    );
  const markUp = markUpFields(rule).find((id) => !hidden.has(id));
  return markUp === undefined
    ? null
    : refused(
        `with “${names.get(markUp) ?? markUp}” of ${labels(definition, 'entities', 'entityId').get(rule.bands!.entityId) ?? 'the mark-up'} the role could work the cost out. Hide that from the role too, or take the price from the role first.`,
      );
}

/** The type a part of the application is about; null when it says none. */
function homeOf(
  definition: unknown,
  section: string,
  row: Json,
): string | null {
  const queryHome = (id: unknown) => {
    const query = rowsOf(definition, 'queries').find(
      (one) => one.queryId === id,
    );
    return query ? target(query.sourceEntity) : null;
  };
  if (section === 'surfaces') return queryHome(target(row.dataSource));
  if (section === 'permissions') return target(row.resource);
  if (section === 'operations') {
    const effect = isObject(row.effect) ? row.effect : {};
    if (target(effect.entity)) return target(effect.entity);
    const machine = rowsOf(definition, 'stateMachines').find(
      ({ transitions }) =>
        Array.isArray(transitions) &&
        transitions.some(
          (one: unknown) =>
            isObject(one) && one.transitionId === target(effect.transition),
        ),
    );
    return machine ? target(machine.entity) : queryHome(target(row.readBack));
  }
  return (
    ([
      row.entityId,
      row.targetId,
      target(row.entity),
      target(row.sourceEntity),
    ].find((id) => typeof id === 'string' && id !== '') as
      string | undefined) ?? null
  );
}

function ownRecordsProblem(
  definition: unknown,
  entityId: string,
  type: string,
  role: string,
): string | null {
  const types = new Set([
    entityId,
    ...lineTypesOf(definition, entityId).map((line) => line.entityId),
  ]);
  const idsOf = (section: string, key: string) =>
    rowsOf(definition, section)
      .filter((row) => types.has(homeOf(definition, section, row) ?? ''))
      .map((row) => String(row[key]));
  const ids = new Set([
    ...types,
    ...idsOf('fields', 'fieldId'),
    ...idsOf('queries', 'queryId'),
    ...idsOf('operations', 'operationId'),
    ...rowsOf(definition, 'relations')
      .filter(
        (row) =>
          types.has(target(row.sourceEntity)) ||
          types.has(target(row.targetEntity)),
      )
      .map((row) => String(row.relationId)),
  ]);
  const placed = refusedByPlace(definition, types, 'own');
  if (placed) return ownRefusal(definition, placed, type, role);
  for (const mention of mentions(definition, ids)) {
    const { section, row, path } = mention;
    // Written on the person's own record, whatever it starts from; a value
    // that starts from a record of this type may take over somebody else's.
    if (isStart(mention) && !STARTS_FROM.test(path)) continue;
    // CHOICE-MEMORY-1: what was chosen before counts only the records that the
    // one who asks may open, in the statement itself (`choice-memory.ts`).
    if (
      isStart(mention) &&
      row.remembers !== undefined &&
      path === 'resolvedValues[].sourceFieldId'
    )
      continue;
    // RECORD-TREE-6: a person moves another record into or out of one of this
    // type. Only the page of the link does it, which names no record they may
    // not open and takes none for a new place (`link-change-gateway.ts`).
    if (path === 'operations[].effect.relationId' && movesLater(row)) continue;
    if (section === 'workflows' && !path.includes('.grants.operations'))
      return ownRefusal(definition, mention, type, role);
    const mine = types.has(homeOf(definition, section, row) ?? '');
    if (mine) {
      if (
        OWN_PARTS.has(section) &&
        !OWN_EXCEPT.some((except) => except.test(path))
      )
        continue;
      if (section === 'documentTemplateRevisions' && printsOnlyOwn(row))
        continue;
      if (sendsItsPaper(section, row)) continue;
    } else if (OWN_NAMED_BY_OTHERS.some((allowed) => allowed.test(path)))
      continue;
    return ownRefusal(definition, mention, type, role);
  }
  return null;
}

/**
 * BATCH-284: what one role is kept from, with the lists that tell it. An
 * automatic step reads with rights of its own and may write what it read
 * anywhere, so one that reads such a list THROUGH something else (a company's
 * own query, rows and figures of an engine) is told it like one that names the
 * list. But what stands under a source grows by itself: with the design, and
 * with our own next version. So that alone refuses nothing: such a workflow
 * RESTS (`workflow-rests.ts`). It is refused only where the workflow itself or
 * the role's own entry is being saved (`workflowBesideRoleProblem`).
 */
interface KeptLists {
  readonly entry: RoleReadDeclaration;
  readonly lists: ReadonlySet<string>;
  /** What of it is told, and to whom it is not, as the end of a sentence. */
  readonly tells: string;
  /** What is said to whoever saves the entry. */
  readonly refused: (part: string) => string;
}
function keptLists(definition: unknown): readonly KeptLists[] {
  const declared = roleReadsOf(definition);
  if (!declared.length) return [];
  const types = labels(definition, 'entities', 'entityId');
  const roles = labels(definition, 'staffRoles', 'roleKey');
  const names = fieldLabels(definition);
  const listsOf = (of: ReadonlySet<string>) =>
    new Set(
      rowsOf(definition, 'queries')
        .filter((query) => active(query) && of.has(target(query.sourceEntity)))
        .map((query) => String(query.queryId)),
    );
  return declared.flatMap((entry): KeptLists[] => {
    const role = roles.get(entry.roleKey) ?? entry.roleKey;
    const type = types.get(entry.entityId) ?? entry.entityId;
    return [
      ...(entry.hiddenFieldIds ?? []).map((fieldId): KeptLists => {
        const label = names.get(fieldId) ?? fieldId;
        return {
          entry,
          lists: listsOf(toldWith(definition, entry, fieldId)),
          tells: `“${label}” of ${type}, which “${role}” does not see`,
          refused: (part) =>
            `“${label}” cannot be hidden from “${role}”: ${part} may read it and pass it on. Take that step off first, or leave “${label}” visible.`,
        };
      }),
      ...(!keptToOwn(entry)
        ? []
        : [
            {
              entry,
              lists: listsOf(
                new Set([
                  entry.entityId,
                  ...lineTypesOf(definition, entry.entityId).map(
                    (line) => line.entityId,
                  ),
                ]),
              ),
              tells: `the records of others of ${type}, and “${role}” is kept to its own`,
              refused: (part: string) => ownRefused(part, type, role),
            },
          ]),
    ];
  });
}
/** Once for each design a catalogue was made of: a design holds many workflows. */
const keptOf = new WeakMap<EngineCatalogue, readonly KeptLists[]>();
function keptThrough(
  definition: unknown,
  reads: readonly string[],
  catalogue: EngineCatalogue,
): readonly KeptLists[] {
  const kept = keptOf.get(catalogue) ?? keptLists(definition);
  keptOf.set(catalogue, kept);
  if (!kept.length) return [];
  const told = reads.flatMap((id) => {
    const source = catalogue.sources.get(id);
    return [
      ...(source?.parts ?? []),
      ...(source?.columns ?? []),
      ...[catalogue.figures.get(id)],
    ].flatMap((one) => (one?.rests ? listsTold(one.rests) : []));
  });
  return kept.filter(({ lists }) => told.some((list) => lists.has(list)));
}

/** What these reads of a workflow tell although a role is kept from it, as the
 * end of a sentence, or null. */
export const keptFromRole = (
  definition: unknown,
  reads: readonly string[],
  catalogue: EngineCatalogue,
): string | null => keptThrough(definition, reads, catalogue)[0]?.tells ?? null;

const readsOf = (workflow: Json): readonly string[] =>
  isObject(workflow.grants) && Array.isArray(workflow.grants.reads)
    ? workflow.grants.reads.map(String)
    : [];
/** The workflows that rest in this design for such a read, by their IDs. */
export function restBesideRole(definition: unknown): ReadonlySet<string> {
  const steps = rowsOf(definition, 'workflows').filter(
    (row) => readsOf(row).length,
  );
  if (!steps.length || !roleReadsOf(definition).length) return new Set();
  const catalogue = engineCatalogue(definition);
  return new Set(
    steps
      .filter((row) => keptThrough(definition, readsOf(row), catalogue).length)
      .map((row) => String(row.workflowId)),
  );
}

/**
 * Asked with force ONCE, of what is being saved: a workflow that would read what
 * a role is kept from, or an entry of a role beside a workflow that reads it
 * and does not rest already. No other change is ever refused for it.
 */
export function workflowBesideRoleProblem(
  definition: unknown,
  saved: {
    readonly workflowIds: readonly string[];
    readonly roles: readonly {
      readonly roleKey: string;
      readonly entity: string;
    }[];
  },
  restedBefore: ReadonlySet<string>,
): RoleReadProblem | null {
  if (!saved.workflowIds.length && !saved.roles.length) return null;
  const steps = rowsOf(definition, 'workflows').filter(
    (row) => readsOf(row).length,
  );
  if (!steps.length || !roleReadsOf(definition).length) return null;
  const catalogue = engineCatalogue(definition);
  for (const row of steps) {
    const id = String(row.workflowId);
    const itself = saved.workflowIds.includes(id);
    if (!itself && restedBefore.has(id)) continue;
    const found = keptThrough(definition, readsOf(row), catalogue).find(
      ({ entry }) =>
        itself ||
        saved.roles.some(
          ({ roleKey, entity }) =>
            roleKey === entry.roleKey && entity === entry.entityId,
        ),
    );
    if (found)
      return {
        subject: found.entry.entityId,
        rule: itself
          ? `What this workflow reads may tell ${found.tells}, and it could pass that on. Give that role back what is kept from it, or let the workflow read something else.`
          : found.refused(
              partName(definition, {
                section: 'workflows',
                row,
                path: 'workflows[].grants.reads[]',
              }),
            ),
      };
  }
  return null;
}

const ownRefused = (part: string, type: string, role: string): string =>
  `“${role}” cannot be kept to its own records of ${type}: ${part} would still show, or use, those of others. Take that part off first, or give the role all records.`;
const ownRefusal = (
  definition: unknown,
  mention: Mention,
  type: string,
  role: string,
): string => ownRefused(partName(definition, mention), type, role);

/** The types that tell this field: its own, and each with a value worked out
 * from it that this role would not see either. */
function toldWith(
  definition: unknown,
  { roleKey, entityId }: RoleReadDeclaration,
  fieldId: string,
): ReadonlySet<string> {
  const typeOf = typesOfFields(definition);
  return new Set(
    [...roleSees(definition, roleKey, [fieldId]).hidden].map(
      (id) => typeOf.get(id) ?? entityId,
    ),
  );
}

/** JOB-GAPS-276: the first amount a fill copies `fieldId` into, by somebody
 * who sees it, and that this role would then read. */
const copiedInto = (
  definition: unknown,
  fieldId: string,
  hidden: ReadonlySet<string>,
): string | undefined =>
  rowsOf(definition, 'lineFills')
    .flatMap((fill) => rowsOf(fill, 'amounts'))
    .filter(({ from, to }) => from === fieldId && !hidden.has(String(to)))
    .map(({ to }) => String(to))[0];

function hidingProblem(
  definition: unknown,
  entry: RoleReadDeclaration,
  fieldId: string,
  label: string,
  role: string,
): string | null {
  const { roleKey, entityId } = entry;
  const refused = (why: string) =>
    `“${label}” cannot be hidden from “${role}”: ${why}`;
  const names = fieldLabels(definition);
  const titles = takenTitles(definition);
  for (const id of roleSees(definition, roleKey, [fieldId]).hidden) {
    const copy = copiedInto(
      definition,
      id,
      roleSees(definition, roleKey).hidden,
    );
    if (copy !== undefined) {
      const type = typesOfFields(definition).get(copy) ?? '';
      return refused(
        `lines filled from a list copy it into “${names.get(copy) ?? copy}” of ${labels(definition, 'entities', 'entityId').get(type) ?? type}, which this role would still see. Hide that from the role first, or leave “${label}” visible.`,
      );
    }
    for (const mention of [
      ...mentions(definition, new Set([id])),
      // A text such a part chooses by itself: no list of paths has it.
      ...titles
        .filter((one) => one.fieldId === id)
        .map((one) => ({ ...one, path: `${one.section}[].(title)` })),
    ]) {
      if (WITHHELD.some((path) => path.test(mention.path))) continue;
      // What starts from it is hidden with it, and the server alone reads it.
      if (isStart(mention)) continue;
      if (
        mention.section === 'documentTemplateRevisions' &&
        printsOwn(mention.row, id)
      )
        continue;
      if (
        (WORKED_OUT as readonly string[]).includes(mention.section) &&
        mention.row.fieldId !== id
      )
        continue;
      const from =
        id === fieldId
          ? 'it'
          : `“${names.get(id) ?? id}”, which is worked out from it`;
      return refused(
        `${partName(definition, mention)} would still show ${from}, or tell something of it. Take it out of that part first, or leave “${label}” visible.`,
      );
    }
  }
  // An automatic step works with rights of its own and may write what it read
  // anywhere, or send it: one that may read the record, or another one with a
  // value worked out from the field, is refused beside it.
  const told = toldWith(definition, entry, fieldId);
  const placed = refusedByPlace(definition, told, 'hide');
  if (placed)
    return refused(
      `${partName(definition, placed)} may still show it. Take it off first, or leave “${label}” visible.`,
    );
  for (const type of told)
    if (!recordReadQuery(definition as Json, type))
      return refused(
        `nothing says which roles read ${labels(definition, 'entities', 'entityId').get(type) ?? type}. Leave “${label}” visible.`,
      );
  const shows = new Set(
    rowsOf(definition, 'queries')
      .filter((query) => active(query) && told.has(target(query.sourceEntity)))
      .map((query) => String(query.queryId)),
  );
  const automatic = mentions(definition, shows).find(
    ({ section }) => section === 'workflows',
  );
  if (automatic)
    return refused(
      `${partName(definition, automatic)} may read it and pass it on. Take that step off first, or leave “${label}” visible.`,
    );
  const field = rowsOf(definition, 'fields').find(
    (row) => row.fieldId === fieldId,
  );
  const permissions = rowsOf(definition, 'staffRoles').find(
    (row) => row.roleKey === roleKey,
  )?.applicationPermissions as readonly string[];
  const may = (kind: string) =>
    rowsOf(definition, 'operations').some(
      (operation) =>
        active(operation) &&
        isObject(operation.effect) &&
        operation.effect.kind === kind &&
        target(operation.effect.entity) === entityId &&
        permissions.includes(target(operation.permission)),
    );
  if (mustBeGiven(field) && may('createRecordEffect'))
    return refused(
      `it must be filled in when a record is added, and this role may add one. Make it optional, take that right from the role, or leave it visible.`,
    );
  // READ-CHANGE-MUST: it would be told to fill in what it does not see.
  if (field?.olderMayLack === 'whenEdited' && may('updateRecordEffect'))
    return refused(
      `it is asked for when somebody edits a record that has nothing in it, and this role may edit one. Ask it of new records only, take that right from the role, or leave it visible.`,
    );
  return null;
}

/**
 * What one role is kept from on one record type. The running application has
 * one of these for every type an entry reaches: the type it names, its line
 * tables, and any other type that holds a value worked out from a hidden one.
 */
export interface CompiledRoleRead {
  readonly roleKey: string;
  readonly entityId: string;
  readonly hiddenFieldIds: readonly string[];
  /** Prices it sees without the right to see the cost; absent when none. */
  readonly shownFieldIds?: readonly string[];
  readonly own: OwnRecordsPlan | null;
}

/** One type of which this person reads only their own records. */
export interface OwnRecordsPlan {
  readonly kind: 'ownRecordsPlan';
  readonly entityId: string;
  /** The link to the person, on the record itself or on its parent. None:
   * only what stands under an own record in `tree` is theirs, never all. */
  readonly relationId?: string;
  /** For a line: the link to the record it belongs to. */
  readonly parentRelationId?: string;
  /** RECORD-TREE-6: what is theirs passes down this tree. */
  readonly tree?: OwnTree;
}

/** A tree as one role's choice reads it: all that decides which records are
 * theirs, so that two choices are the same only when all of it is. */
export interface OwnTree {
  readonly treeId: string;
  /** The type the choice is about; for a line, that of its record. */
  readonly entityId: string;
  /** The links that lead up from it, however far. */
  readonly links: readonly {
    readonly relationId: string;
    readonly from: string;
    readonly to: string;
  }[];
  /** This role's own links to the person, on the type and on those above. */
  readonly own: readonly {
    readonly entityId: string;
    readonly relationId: string;
  }[];
}

/**
 * RECORD-TREE-6: which records a choice makes a person's own, as one text. Two
 * roles have the same rule only when their texts are the same: the link, the
 * tree and the role's own links above. The link alone never says it.
 * `own_rule` of the database (migration role_tree) says the same.
 */
export const ownRule = (
  plan: Pick<OwnRecordsPlan, 'relationId' | 'tree'>,
): string => JSON.stringify([plan.relationId ?? null, plan.tree ?? null]);

/** The same rule asked of the place a link of its tree names: own there is what
 * makes the record in it own. Null: the link leads up in no tree of the rule. */
export function ownPlace(
  { tree }: OwnRecordsPlan,
  relationId: string,
): OwnRecordsPlan | null {
  const to = tree?.links.find(
    (one) => one.relationId === relationId && one.from === tree.entityId,
  )?.to;
  return tree && to !== undefined
    ? { kind: 'ownRecordsPlan', entityId: to, tree: { ...tree, entityId: to } }
    : null;
}

/** Whether what is some role's own passes down a tree; or a role sees only its
 * own of a type into which another record may be moved later: an older runtime
 * would let whoever moves it take it out of a place they may not open. */
export const ownPassesDown = (definition: unknown): boolean => {
  const kept = roleReadsOf(definition).filter(keptToOwn);
  if (kept.some(({ ownTreeId }) => ownTreeId !== undefined)) return true;
  if (!kept.length) return false;
  const targets = new Map(
    rowsOf(definition, 'relations').map((row) => [
      String(row.relationId),
      target(row.targetEntity),
    ]),
  );
  return rowsOf(definition, 'operations').some((row) => {
    if (!active(row) || !movesLater(row)) return false;
    const { effect } = row as { readonly effect: Json };
    const to = targets.get(String(effect.relationId));
    return kept.some(
      ({ entityId }) => entityId === to && target(effect.entity) !== entityId,
    );
  });
};
/** An action by which a person changes a link of a saved record. */
const movesLater = (row: Json): boolean =>
  isObject(row.effect) &&
  row.effect.kind === 'setRelationEffect' &&
  row.effect.later === true;

/** What one role's choice reads of its tree; null when there is no such tree
 * or the type leads nowhere in it. */
export function ownTreeOf(
  definition: unknown,
  {
    roleKey,
    entityId,
    ownTreeId,
  }: Pick<RoleReadDeclaration, 'roleKey' | 'entityId' | 'ownTreeId'>,
): OwnTree | null {
  const tree = bindRecordTrees(definition).find(
    (one) => one.treeId === ownTreeId,
  );
  const types = new Set([entityId]);
  for (let before = 0; before !== types.size;) {
    before = types.size;
    for (const { from, to } of tree?.links ?? [])
      if (types.has(from)) types.add(to);
  }
  const links = (tree?.links ?? [])
    .filter(({ from }) => types.has(from))
    .map(({ relationId, from, to }) => ({ relationId, from, to }));
  return tree && links.length
    ? {
        treeId: tree.treeId,
        entityId,
        links,
        own: roleReadsOf(definition)
          .flatMap((one) =>
            one.roleKey === roleKey &&
            types.has(one.entityId) &&
            one.ownRelationId !== undefined
              ? [{ entityId: one.entityId, relationId: one.ownRelationId }]
              : [],
          )
          .sort((a, b) => (a.entityId < b.entityId ? -1 : 1)),
      }
    : null;
}

/** Why what is a role's own cannot pass down to this type, or null. */
function ownTreeProblem(
  definition: unknown,
  entry: RoleReadDeclaration,
  type: string,
  role: string,
): string | null {
  if (entry.ownTreeId === undefined) return null;
  const named = recordTreesOf(definition).find(
    (one) => one.treeId === entry.ownTreeId,
  );
  const tree = ownTreeOf(definition, entry);
  if (!named || !tree)
    return `“${role}” sees ${type} by what stands above it in ${named ? `the tree “${named.label}”` : 'a tree of records'}, and ${type} stands in nothing there${named ? '' : ' any more'}. Give that back first (“What a role does not see”), or choose a tree in which ${type} stands in something.`;
  // A record of the type itself is above another one only by a link to its kind.
  const above = new Set(tree.links.map(({ to }) => to));
  return tree.own.some(({ entityId }) => above.has(entityId))
    ? null
    : `Nothing above ${type} in the tree “${named.label}” is “${role}”’s own, so it would see no ${type} by it. Say first, for a record type above it, which link must name the signed-in person, or take the tree out of the choice for ${type}.`;
}

/** What stands for a figure the company keeps from the person's role. */
export const NOT_SHOWN_FOR_ROLE = 'not shown for your role';

/** SHARED-LISTS-2: what stands where a linked record's name may not be read.
 * Never the record's ID, and never a dash: a dash says there is no link. */
export const NAME_NOT_SHOWN = 'not shown to you';

/** What stands where a link leads to a record that is not the person's own. */
export const NOT_VISIBLE_TO_YOU = 'not visible to you';

/** The line tables of a type: children that live in it, one level. */
export function lineTypesOf(
  definition: unknown,
  entityId: string,
): readonly { readonly entityId: string; readonly parentRelationId: string }[] {
  return rowsOf(definition, 'relations')
    .filter(
      (relation) =>
        active(relation) &&
        relation.ownership === 'parentScopedChild' &&
        target(relation.targetEntity) === entityId,
    )
    .map((relation) => ({
      entityId: target(relation.sourceEntity),
      parentRelationId: String(relation.relationId),
    }))
    .sort((a, b) => (a.entityId < b.entityId ? -1 : 1));
}

/** The type each field, total and calculation stands on. */
const typesOfFields = (definition: unknown): ReadonlyMap<string, string> =>
  new Map(
    [
      ...rowsOf(definition, 'fields'),
      ...WORKED_OUT.flatMap((section) => rowsOf(definition, section)),
    ].map((row) => [
      String(row.fieldId),
      target(row.entity) || String(row.entityId),
    ]),
  );

/** Every field, total and link that is there, and the stage of each type: of
 * the whole design, or of one type. */
export function fieldsThere(
  definition: unknown,
  entityId?: string,
): ReadonlySet<string> {
  const of = (type: string) => entityId === undefined || type === entityId;
  return new Set([
    ...['fields', ...WORKED_OUT].flatMap((section) =>
      rowsOf(definition, section)
        .filter(
          (row) =>
            active(row) && of(target(row.entity) || String(row.entityId)),
        )
        .map((row) => String(row.fieldId)),
    ),
    ...rowsOf(definition, 'relations')
      .filter((row) => active(row) && of(target(row.sourceEntity)))
      .map((row) => String(row.relationId)),
    ...rowsOf(definition, 'stateMachines')
      .filter((row) => active(row) && of(target(row.entity)))
      .map((row) => derivedStateFieldId(String(row.machineId))),
  ]);
}

export function compiledRoleReads(
  definition: unknown,
): readonly CompiledRoleRead[] | null {
  const declared = roleReadsOf(definition);
  if (declared.length === 0) return null;
  const typeOf = typesOfFields(definition);
  const reached = new Map<
    string,
    {
      roleKey: string;
      entityId: string;
      hidden: Set<string>;
      shown: readonly string[];
      own: OwnRecordsPlan | null;
    }
  >();
  const at = (roleKey: string, entityId: string) => {
    const key = `${roleKey} ${entityId}`;
    const found = reached.get(key) ?? {
      roleKey,
      entityId,
      hidden: new Set<string>(),
      shown: [],
      own: null,
    };
    reached.set(key, found);
    return found;
  };
  for (const one of declared) {
    const { roleKey, entityId, hiddenFieldIds = [], ownRelationId } = one;
    const tree =
      one.ownTreeId === undefined ? null : ownTreeOf(definition, one);
    for (const id of roleSees(definition, roleKey, hiddenFieldIds).hidden)
      at(roleKey, typeOf.get(id) ?? entityId).hidden.add(id);
    if (one.shownFieldIds) at(roleKey, entityId).shown = one.shownFieldIds;
    if (!keptToOwn(one)) continue;
    // A tree that is not there leaves an entry that names no record as theirs;
    // the compiler refuses such a design.
    const plan = {
      kind: 'ownRecordsPlan' as const,
      ...(ownRelationId !== undefined && { relationId: ownRelationId }),
      ...(tree && { tree }),
    };
    at(roleKey, entityId).own = { ...plan, entityId };
    for (const line of lineTypesOf(definition, entityId))
      at(roleKey, line.entityId).own = { ...plan, ...line };
  }
  return [...reached.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, { hidden, shown, ...one }]) => ({
      ...one,
      hiddenFieldIds: [...hidden].sort(),
      ...(shown.length && { shownFieldIds: [...shown].sort() }),
    }));
}

/** A live role that lets the person read a type, and where they hold it. */
export interface HeldRole {
  readonly roleKey: string;
  /** Null: in every company. */
  readonly legalEntityId: string | null;
}

/**
 * Asked of the policy under a type's own read permission: which live roles let
 * this person read it, and in which companies? It allows nothing.
 */
export const ROLE_READS_POLICY_INPUT_KIND =
  'registeredRoleReadsPolicyInput' as const;

/**
 * The company's own key of a stored role, which carries its version:
 * `staff-business:<key>:<version>` (migration 0118). Any other key is no role
 * of the company's list, and nothing can be kept from it.
 */
export function companyRoleKey(storedKey: string): string {
  return (
    /^staff-business:([a-z][a-z0-9-]*):[0-9a-f-]{36}$/u.exec(storedKey)?.[1] ??
    storedKey
  );
}
