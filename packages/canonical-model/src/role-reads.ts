import type { RoleReadDeclaration } from './role-reads-schema.js';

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
 * - anything else would still show it, so the change is refused, in words. A
 *   kind of declaration added later is refused here until somebody rules on it.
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
  /^fields\[\]\.fieldId$/u,
  /^(?:dateTimeFields|logicalFields|createOnlyFields)\[\]\.fieldId$/u,
  /^(?:calculatedDisplayFields|derivedDecimals|derivedTotals|rollups)\[\]\.fieldId$/u,
  /^queries\[\]\.selections\[\]\.field\.targetId$/u,
  // A page, its columns, saved lists and forms.
  /^surfaces\[\]\.list\.columns\[\]\.field$/u,
  /^surfaces\[\]\.list\.views\[\]\.(?:filters|before)\[\]\.field$/u,
  /^surfaces\[\]\.form\.fields\[\]\.fieldId$/u,
  /^surfaces\[\]\.composition\.fields\[\]\.field$/u,
  /^surfaces\[\]\.composition\.children\[\]\.columns\[\]\.field$/u,
  /^surfaces\[\]\.composition\.children\[\]\.sort\[\]\.fieldId$/u,
  /^surfaces\[\]\.documentEditor\.(?:header|line)Fields\[\]\.fieldId$/u,
  // A report that reads it is withheld whole; this is what a report may use.
  /^entities\[\]\.reportSource\.amounts\[\]\.(?:fieldId|currency\.fieldId)$/u,
  /^surfaces\[\]\.report\.body\.(?:dimensions|operands|filters)\[\]\.fieldId$/u,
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
  'calculatedDisplayFields',
  'createOnlyFields',
  'dateTimeFields',
  'derivedDecimals',
  'derivedTotals',
  'entities',
  'fields',
  'formulaRules',
  'logicalFields',
  'operations',
  'permissions',
  'queries',
  'relations',
  'rollups',
  'stateMachines',
  'storageMappings',
  'surfaces',
]);
/** What an action or a page of the type may not be: it reads beside the gate. */
const OWN_EXCEPT: readonly RegExp[] = [
  /^operations\[\]\.(?:booking|custody|documentPosting|lineFill|lineStock|openItem|openItemApplication|opens|progress|stockCost|structure|timeClock|workLog)\./u,
  /^surfaces\[\]\.(?:calendarResourceRows|launcher|map|measure|timeline)\./u,
  /^stateMachines\[\]\.transitions\[\]\.(?:approval|linkedSteps)/u,
];
/** Where another type may name it: a link, whose name is withheld, a list of
 * linked records, a total or a report, which are withheld whole. */
const OWN_NAMED_BY_OTHERS: readonly RegExp[] = [
  // What the platform tries on a new release, on records of its own.
  /^assertions\[\]\.invocation\./u,
  /^relations\[\]\.(?:relationId|sourceEntity\.targetId|targetEntity\.targetId)$/u,
  /^rollups\[\]\./u,
  /^surfaces\[\]\.report\.body\./u,
  /^surfaces\[\]\.list\.columns\[\]\./u,
  /^surfaces\[\]\.form\.(?:fields|relations)\[\]\./u,
  /^surfaces\[\]\.composition\.(?:fields|children)\[\]\./u,
  /^surfaces\[\]\.composition\.actions\[\]\.navigate\./u,
  /^surfaces\[\]\.documentEditor\.(?:header|line)(?:Fields|Relations)\[\]\./u,
];

/** What an owner calls each part of the application. */
const PART_WORDS: Readonly<Record<string, string>> = {
  billingPlans: 'a price or billing rule',
  connectorBindings: 'an address looked up on a map',
  customerLinks: 'a link sent to a customer',
  documentCategories: 'the files of a record',
  documentEmails: 'a paper sent by email',
  documentFields: 'the files or signatures of a record',
  documentGenerations: 'a button that makes another record or an invoice',
  documentMatches: 'a comparison of documents',
  documentTaxes: 'the tax of a document',
  documentTemplateRevisions: 'a printed paper',
  dueRules: 'a rule for what is due again',
  entities: 'the figures offered to reports',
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
  postingRules: 'the books',
  progressLinks: 'a count of what is done',
  progressMeasures: 'a count of what is done',
  quantityEntries: 'a measured amount',
  queries: 'the search for records',
  resolvedValues: 'a price looked up in a list',
  stateMachines: 'an action, its condition or its approval',
  workflows: 'an automatic step',
};

interface Mention {
  readonly path: string;
  readonly section: string;
  readonly row: Json;
}

/** Every place of the live definition that names one of `ids`. */
function mentions(definition: unknown, ids: ReadonlySet<string>): Mention[] {
  const found: Mention[] = [];
  if (!isObject(definition) || ids.size === 0) return found;
  const walk = (value: unknown, path: string, section: string, row: Json) => {
    if (typeof value === 'string') {
      if (ids.has(value)) found.push({ path, section, row });
    } else if (Array.isArray(value))
      for (const entry of value) walk(entry, `${path}[]`, section, row);
    else if (isObject(value))
      for (const [key, entry] of Object.entries(value)) {
        // An ID may be a key as well: no listed path has one.
        if (ids.has(key)) found.push({ path: `${path}.{key}`, section, row });
        walk(entry, `${path}.${key}`, section, row);
      }
  };
  for (const [section, value] of Object.entries(definition)) {
    if (section === 'roleReads') continue;
    if (Array.isArray(value)) {
      for (const row of value)
        if (!isObject(row)) walk(row, `${section}[]`, section, {});
        else if (active(row)) walk(row, `${section}[]`, section, row);
    } else walk(value, section, section, {});
  }
  return found;
}

/** `fieldIds` and every value worked out from them, on any record type. */
export function hiddenWith(
  definition: unknown,
  fieldIds: readonly string[],
): ReadonlySet<string> {
  const hidden = new Set(fieldIds);
  const made = WORKED_OUT.flatMap((section) =>
    rowsOf(definition, section).map(({ fieldId, ...from }) => ({
      fieldId: String(fieldId),
      text: JSON.stringify(from),
    })),
  );
  for (let before = -1; before !== hidden.size;) {
    before = hidden.size;
    for (const { fieldId, text } of made)
      if ([...hidden].some((id) => text.includes(`"${id}"`)))
        hidden.add(fieldId);
  }
  return hidden;
}

export function roleReadsOf(
  definition: unknown,
): readonly RoleReadDeclaration[] {
  return rowsOf(
    definition,
    'roleReads',
  ) as unknown as readonly RoleReadDeclaration[];
}

export const declaresRoleReads = (definition: unknown): boolean =>
  roleReadsOf(definition).length > 0;

const labels = (definition: unknown, section: string, key: string) =>
  new Map(
    rowsOf(definition, section).map((row) => [
      String(row[key]),
      String(row.label ?? row[key]),
    ]),
  );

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

/** The person a link names: the type a sign-in can be linked to. */
const peopleTypes = (definition: unknown): ReadonlySet<string> =>
  new Set(
    rowsOf(definition, 'entities')
      .filter((entity) => active(entity) && entity.accountLinkTarget)
      .map((entity) => String(entity.entityId)),
  );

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
    PART_WORDS[section] ?? 'another part of the application',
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
export function roleReadsProblem(definition: unknown): RoleReadProblem | null {
  const declared = roleReadsOf(definition);
  if (declared.length === 0) return null;
  const roles = new Map(
    restrictableRoles(definition).map((role) => [role.roleKey, role.label]),
  );
  const types = labels(definition, 'entities', 'entityId');
  const fieldLabels = labels(definition, 'fields', 'fieldId');
  for (const entry of declared) {
    const subject = entry.entityId;
    const role = roles.get(entry.roleKey);
    if (role === undefined)
      return {
        subject,
        rule: 'Choose a role made of selected permissions. A role with every permission, and the owner, cannot be kept from anything.',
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
          rule: `Only a field you added to ${type} can be hidden (${fieldLabels.get(fieldId) ?? fieldId}).`,
        };
      const problem = hidingProblem(definition, entry, fieldId, label, role);
      if (problem) return { subject: fieldId, rule: problem };
    }
    if (entry.ownRelationId !== undefined) {
      if (
        !ownerBuilt(entry.entityId) ||
        !personLinks(definition, entry.entityId).includes(entry.ownRelationId)
      )
        return {
          subject,
          rule: `Choose a link from ${type}, a record type you built, to a person who can sign in.`,
        };
      const problem = ownRecordsProblem(definition, entry.entityId, type, role);
      if (problem) return { subject, rule: problem };
    }
  }
  return null;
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
  for (const mention of mentions(definition, ids)) {
    const { section, row, path } = mention;
    if (section === 'workflows' && !path.includes('.grants.operations'))
      return ownRefusal(definition, mention, type, role);
    const mine = types.has(homeOf(definition, section, row) ?? '');
    if (mine) {
      if (
        OWN_PARTS.has(section) &&
        !OWN_EXCEPT.some((except) => except.test(path))
      )
        continue;
    } else if (OWN_NAMED_BY_OTHERS.some((allowed) => allowed.test(path)))
      continue;
    return ownRefusal(definition, mention, type, role);
  }
  return null;
}

const ownRefusal = (
  definition: unknown,
  mention: Mention,
  type: string,
  role: string,
): string =>
  `“${role}” cannot be kept to its own records of ${type}: ${partName(definition, mention)} would still show, or use, those of others. Take that part off first, or give the role all records.`;

function hidingProblem(
  definition: unknown,
  { roleKey, entityId }: RoleReadDeclaration,
  fieldId: string,
  label: string,
  role: string,
): string | null {
  const refused = (why: string) =>
    `“${label}” cannot be hidden from “${role}”: ${why}`;
  const names = labels(definition, 'fields', 'fieldId');
  for (const id of hiddenWith(definition, [fieldId]))
    for (const mention of mentions(definition, new Set([id]))) {
      if (WITHHELD.some((path) => path.test(mention.path))) continue;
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
        `${partName(definition, mention)} would still show ${from}, or tell something of it. Take it out there first.`,
      );
    }
  const field = rowsOf(definition, 'fields').find(
    (row) => row.fieldId === fieldId,
  );
  const permissions = rowsOf(definition, 'staffRoles').find(
    (row) => row.roleKey === roleKey,
  )?.applicationPermissions as readonly string[];
  const adds = rowsOf(definition, 'operations').some(
    (operation) =>
      active(operation) &&
      isObject(operation.effect) &&
      operation.effect.kind === 'createRecordEffect' &&
      target(operation.effect.entity) === entityId &&
      permissions.includes(target(operation.permission)),
  );
  if (field?.presence === 'required' && adds)
    return refused(
      `it must be filled in when a record is added, and this role may add one. Make it optional, or take that right from the role, first.`,
    );
  return null;
}

/** What the running application needs of the entries; null without any. */
export interface CompiledRoleRead {
  readonly roleKey: string;
  readonly hiddenFieldIds: readonly string[];
  readonly own: {
    readonly entityId: string;
    readonly relationId: string;
    /** Its line tables: a line is the person's when its record is. */
    readonly lines: readonly {
      readonly entityId: string;
      readonly parentRelationId: string;
    }[];
  } | null;
}

/** One type of which this person reads only their own records. */
export interface OwnRecordsPlan {
  readonly kind: 'ownRecordsPlan';
  readonly entityId: string;
  /** The link to the person, on the record itself or on its parent. */
  readonly relationId: string;
  /** For a line: the link to the record it belongs to. */
  readonly parentRelationId?: string;
}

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

export function compiledRoleReads(
  definition: unknown,
): readonly CompiledRoleRead[] | null {
  const declared = roleReadsOf(definition);
  if (declared.length === 0) return null;
  return declared.map((entry) => ({
    roleKey: entry.roleKey,
    hiddenFieldIds: [
      ...hiddenWith(definition, entry.hiddenFieldIds ?? []),
    ].sort(),
    own:
      entry.ownRelationId === undefined
        ? null
        : {
            entityId: entry.entityId,
            relationId: entry.ownRelationId,
            lines: lineTypesOf(definition, entry.entityId),
          },
  }));
}

/** Asked of the policy: which roles does this person hold? It allows nothing. */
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
