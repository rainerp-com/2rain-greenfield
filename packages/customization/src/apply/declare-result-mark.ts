import { slug } from '../../../canonical-model/src/record-field.js';
import { LEDGER_GENERAL_LEDGER_CAPABILITY } from '../../../canonical-model/src/ledger-document-posting.js';
import { LEDGER_DIMENSION_BINDING_VERSION } from '../../../canonical-model/src/document-posting-schema.js';
import { personLinks } from '../../../canonical-model/src/role-reads.js';
import { goodsMarkSources } from '../../../canonical-model/src/ledger-dimension.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { relationLabels } from '../relation-labels.js';
// Not from editor.js: it reads patch.ts, which reads this kind's schema while
// it is made (as declare-journal-tax.ts says).
import {
  type Json,
  type Outcome,
  TENANT_LOCAL_PREFIX,
  isTenantId,
  list,
  localOf,
  nextOrder,
  refusal,
} from './shared.js';

/** At most three kinds beside the record that collects costs (schemas.ts). */
export const RESULT_KIND_LIMIT = 3;

const idOf = (reference: unknown) =>
  String((reference as Json | undefined)?.targetId);
const rowsOf = (definition: Readonly<Json>, key: string) =>
  (definition[key] ?? []) as readonly Json[];
const live = (row: Json) => row.lifecycle !== 'retired';

/** The search, the read and the name of a list whose records can be picked. */
function pickable(definition: Readonly<Json>, entityId: string) {
  const entity = rowsOf(definition, 'entities').find(
    (e) => e.entityId === entityId && live(e),
  );
  const queries = rowsOf(definition, 'queries');
  const id = (suffix: string) =>
    `${entityId.split(':')[0]!}:query.${localOf(entityId)}_${suffix}`;
  const get = queries.find((q) => q.queryId === id('get'));
  const search = queries.find((q) => q.queryId === id('list'));
  if (!entity || !get || !search) return undefined;
  const text = (get.selections as Json[])
    .map((s) => idOf(s.field))
    .filter((fieldId) =>
      rowsOf(definition, 'fields').some(
        (f) =>
          f.fieldId === fieldId &&
          live(f) &&
          (f.fieldType as Json).kind === 'textFieldType',
      ),
    );
  const labelFieldId = text.find((f) => f.endsWith('_name')) ?? text[0];
  return labelFieldId === undefined
    ? undefined
    : {
        label: String(entity.label),
        labelFieldId,
        queryId: String(search.queryId),
        getQueryId: String(get.queryId),
      };
}

/** What can say which one: a link of a paper or its lines, a journal, or what
 * goods name when they go. */
export interface ResultMarkSource {
  /** The link; for a journal its own record type, which gets both choices. */
  readonly id: string;
  readonly list: string | null;
  readonly paper: string;
  readonly scope: 'line' | 'header' | 'journal' | 'goods';
  readonly label: string;
  /** The kind this source gives already. */
  readonly given?: string;
}

/**
 * SHOP-RESULT-1A: every place the books can read a mark from in this slice: an
 * invoice, a bill or a credit note that posts, by its own links and those of
 * its lines, and a journal posted by hand. A credit that takes back invoice
 * lines follows its invoice, and one for goods sent back books no cost.
 * SHOP-RESULT-2: and what goods name when they are sold, used, counted or
 * scrapped: the lines, the document, the record they are for, their place.
 */
export function resultMarkSources(
  definition: Readonly<Json>,
): readonly ResultMarkSource[] {
  const relations = rowsOf(definition, 'relations').filter(live);
  const nameOf = (entityId: string) =>
    String(
      rowsOf(definition, 'entities').find((e) => e.entityId === entityId)
        ?.label,
    );
  const papers = rowsOf(definition, 'openItemPostings').flatMap((rule) => {
    const paper = String(rule.openItemEntityId);
    const item = rowsOf(definition, 'openItems').find(
      (i) => i.entityId === paper,
    );
    if (!item || item.credits || item.returned) return [];
    const lines = idOf(
      relations.find(
        (r) => r.relationId === (item.lines as Json | undefined)?.relationId,
      )?.sourceEntity,
    );
    const given = ((rule.counterRole as Json).dimensionLinks ??
      []) as readonly Json[];
    return relations.flatMap((link): ResultMarkSource[] => {
      const source = idOf(link.sourceEntity);
      if (
        (source !== paper && source !== lines) ||
        link.ownership !== 'reference' ||
        link.cardinality !== 'manyToOne'
      )
        return [];
      const id = String(link.relationId);
      const list = idOf(link.targetEntity);
      const kind = given.find(
        (g) => g.lineRelationId === id || g.headerRelationId === id,
      )?.dimensionId;
      const says =
        typeof link.label === 'string' ? link.label : nameOf(String(list));
      return [
        {
          id,
          list,
          paper,
          scope: source === paper ? 'header' : 'line',
          label:
            source === paper
              ? `${nameOf(paper)}: “${says}”`
              : `${nameOf(paper)}, each line: “${says}”`,
          ...(kind !== undefined && { given: String(kind) }),
        },
      ];
    });
  });
  const journals = rowsOf(definition, 'operations').flatMap(
    (operation): ResultMarkSource[] => {
      const binding = operation.documentPosting as Json | undefined;
      if (
        !live(operation) ||
        binding?.engine !== LEDGER_GENERAL_LEDGER_CAPABILITY
      )
        return [];
      const paper = String((binding.header as Json).entity);
      return [
        {
          id: paper,
          list: null,
          paper,
          scope: 'journal',
          label: `${nameOf(paper)}: a choice on each line, and one for all its lines`,
        },
      ];
    },
  );
  const kinds = rowsOf(definition, 'ledgerDimensions');
  const from = goodsMarkSources(definition);
  const goods = relations.flatMap((link): ResultMarkSource[] => {
    const paper = idOf(link.sourceEntity);
    const as = from.get(paper);
    const id = String(link.relationId);
    const list = idOf(link.targetEntity);
    // Only a link the owner added, and never to what goods name anyway: the
    // record they are for, their document, another place.
    if (
      as === undefined ||
      !isTenantId(id) ||
      from.has(list) ||
      link.ownership !== 'reference' ||
      link.cardinality !== 'manyToOne'
    )
      return [];
    const says = `“${typeof link.label === 'string' ? link.label : nameOf(list)}”`;
    const kind = kinds.find((k) =>
      ((k.goodsLinks ?? []) as string[]).includes(id),
    )?.dimensionId;
    return [
      {
        id,
        list,
        paper,
        scope: 'goods',
        label: {
          line: `${nameOf(paper)}, the goods of each line: ${says}`,
          paper: `${nameOf(paper)}, its goods: ${says}`,
          record: `Goods taken for ${nameOf(paper)}: ${says}`,
          place: `Goods of each ${nameOf(paper)}, when nothing else says it: ${says}`,
        }[as],
        ...(kind !== undefined && { given: String(kind) }),
      },
    ];
  });
  return [...papers, ...journals, ...goods];
}

/** A list of the company, and what can say which of its records it is. */
export interface ResultMarkList {
  readonly entityId: string;
  readonly label: string;
  /** The kind it holds already, by the company's own name. */
  readonly name?: string;
  readonly sources: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  /** ONE-SHOP-ROLE-1: its links to a person who can sign in, where it has any,
   * and the one that says whose it is now. */
  readonly people?: readonly { readonly id: string; readonly label: string }[];
  readonly person?: string;
}

export function resultMarkLists(
  definition: Readonly<Json>,
): readonly ResultMarkList[] {
  const kinds = rowsOf(definition, 'ledgerDimensions');
  const sources = resultMarkSources(definition);
  const papers = new Set(
    sources.filter((s) => s.scope !== 'goods').map((s) => s.paper),
  );
  const lineTypes = new Set(
    rowsOf(definition, 'relations')
      .filter((r) => live(r) && r.ownership === 'parentScopedChild')
      .map((r) => idOf(r.sourceEntity)),
  );
  return rowsOf(definition, 'entities').flatMap((entity): ResultMarkList[] => {
    const entityId = String(entity.entityId);
    if (papers.has(entityId) || lineTypes.has(entityId)) return [];
    const kind = kinds.find((k) => k.entityId === entityId);
    if (!kind && kinds.length >= RESULT_KIND_LIMIT) return [];
    const at = pickable(definition, entityId);
    const linked = sources.filter((s) => s.list === entityId);
    // A shipped list is offered only where a paper of the company links to it.
    if (!at || (linked.length === 0 && !isTenantId(entityId))) return [];
    const open = [
      ...linked.filter((s) => s.given === undefined),
      ...sources.filter(
        (s) =>
          s.scope === 'journal' &&
          !journalKinds(definition, s.paper).includes(
            String(kind?.dimensionId),
          ),
      ),
    ];
    const links = personLinks(definition, entityId);
    const chosen = kind?.personLink as string | undefined;
    const nameOfLink = relationLabels(definition);
    return open.length === 0 && !(kind && links.some((id) => id !== chosen))
      ? []
      : [
          {
            entityId,
            label: at.label,
            ...(kind && { name: String(kind.label ?? kind.dimensionId) }),
            // One link can give it to a paper's own lines and to its goods.
            sources: [...Map.groupBy(open, (s) => s.id)].map(([value, of]) => ({
              value,
              label: of.map((s) => s.label).join('; '),
            })),
            ...(links.length > 0 && {
              people: links.map((id) => ({ id, label: nameOfLink(id) })),
            }),
            ...(chosen !== undefined && { person: chosen }),
          },
        ];
  });
}

const journalOf = (definition: Readonly<Json>, entityId: string) =>
  rowsOf(definition, 'operations').find((o) => {
    const binding = o.documentPosting as Json | undefined;
    return (
      live(o) &&
      binding?.engine === LEDGER_GENERAL_LEDGER_CAPABILITY &&
      (binding.header as Json).entity === entityId
    );
  })?.documentPosting as Json | undefined;

function journalKinds(definition: Readonly<Json>, entityId: string): string[] {
  const binding = journalOf(definition, entityId);
  return ((binding?.dimensions ?? []) as Json[]).map((d) =>
    String(d.dimensionId),
  );
}

/** “Selling place” is stored as sellingPlace, and is unlike every other kind. */
function kindId(name: string, taken: readonly string[]): string {
  const words = slug(name).split('_');
  const stem = [
    words[0]!,
    ...words.slice(1).map((w) => w[0]!.toUpperCase() + w.slice(1)),
  ].join('');
  let id = stem;
  for (let n = 2; id === 'costObject' || taken.includes(id); n += 1)
    id = stem + String(n);
  return id;
}

/**
 * SHOP-RESULT-1A, “Result by...”: the company names its own kind (a shop, a
 * department, a place), the list that holds it, and what gives it on each
 * paper. The books then keep it on the income and cost lines of that paper
 * only. It adds no permission, no account and no figure.
 */
export function applyResultMark(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareResultMark' }>,
): Outcome | null {
  const reject = (message: string) =>
    refusal('CUSTOMIZE_RESULT_MARK_INVALID', message);
  const { entity, name, sources, person } = patch;
  const target = pickable(authored, entity);
  const known = resultMarkSources(authored);
  if (!target || known.some((s) => s.scope !== 'goods' && s.paper === entity))
    return reject(
      `Choose a list of your own whose records have a name (${entity}).`,
    );
  const kinds = (authored.ledgerDimensions ?? []) as Json[];
  let kind = kinds.find((k) => k.entityId === entity);
  if (sources.length === 0 && (!kind || person === undefined))
    return reject(
      'Choose at least one thing that says which one an income or a cost belongs to.',
    );
  if (kind && name !== undefined && name !== (kind.label ?? kind.dimensionId))
    return reject(
      `${target.label} already gives the result by “${String(kind.label ?? kind.dimensionId)}”. Leave the name empty, or type the same one.`,
    );
  if (!kind) {
    if (name === undefined)
      return reject('Say what one of them is called, for example Shop.');
    if (kinds.length >= RESULT_KIND_LIMIT)
      return reject(
        `There are three kinds already: ${kinds.map((k) => `“${String(k.label ?? k.dimensionId)}”`).join(', ')}. Three is the most for all companies of this app together.`,
      );
    if (
      kinds.some(
        (k) =>
          String(k.label ?? k.dimensionId).toLowerCase() === name.toLowerCase(),
      )
    )
      return reject(`Another list already gives the result by “${name}”.`);
    kind = {
      dimensionId: kindId(
        name,
        kinds.map((k) => String(k.dimensionId)),
      ),
      entityId: entity,
      label: name,
    };
    authored.ledgerDimensions = [...kinds, kind];
  }
  const dimensionId = String(kind.dimensionId);
  const label = String(kind.label ?? kind.dimensionId);
  if (new Set(sources).size !== sources.length)
    return reject('Name each choice once.');
  for (const id of sources) {
    const uses = known.filter((s) => s.id === id);
    if (
      uses.length === 0 ||
      uses.some((s) => s.list !== null && s.list !== entity)
    )
      return reject(
        `Choose what gives the ${label} from the list: a link to ${target.label} on a paper that posts, on what goods are taken by or for, or on a place, or a journal (${id}).`,
      );
    // A link that gives it to its paper already can still give it to the goods.
    const open = uses.filter((s) => s.given === undefined);
    for (const source of open.length > 0 ? open : uses) {
      const outcome =
        source.scope === 'journal'
          ? markJournal(
              authored,
              source.paper,
              dimensionId,
              label,
              entity,
              target,
            )
          : source.scope === 'goods'
            ? markGoods(kind, source, known, label)
            : markPaper(authored, source, dimensionId, label);
      if (outcome) return outcome;
    }
  }
  if (person !== undefined) {
    if (!personLinks(authored, entity).includes(person))
      return reject(
        `Choose a link of ${target.label} to a person who can sign in (${person}). Without one, add a link to a contact first.`,
      );
    if (kind.personLink === person && sources.length === 0)
      return reject(`This link already says whose ${label} it is.`);
    kind.personLink = person;
  }
  return null;
}

/** One link of each record type that goods name. */
function markGoods(
  kind: Json,
  source: ResultMarkSource,
  known: readonly ResultMarkSource[],
  label: string,
): Outcome | null {
  const links = (kind.goodsLinks ?? []) as string[];
  if (links.includes(source.id))
    return refusal(
      'CUSTOMIZE_RESULT_MARK_INVALID',
      `${source.label} already gives a mark.`,
    );
  if (
    known.some(
      (s) =>
        s.scope === 'goods' && s.paper === source.paper && links.includes(s.id),
    )
  )
    return refusal(
      'CUSTOMIZE_RESULT_MARK_INVALID',
      `${source.label}: another link there already gives the ${label} of its goods.`,
    );
  kind.goodsLinks = [...links, source.id].sort();
  return null;
}

function markPaper(
  authored: Json,
  source: ResultMarkSource,
  dimensionId: string,
  label: string,
): Outcome | null {
  const role = (list(authored, 'openItemPostings').find(
    (r) => r.openItemEntityId === source.paper,
  )!.counterRole ?? {}) as Json;
  const key =
    source.scope === 'line' ? 'lineRelationId' : ('headerRelationId' as const);
  const links = (role.dimensionLinks ?? []) as Json[];
  if (
    links.some(
      (l) => l.lineRelationId === source.id || l.headerRelationId === source.id,
    )
  )
    return refusal(
      'CUSTOMIZE_RESULT_MARK_INVALID',
      `${source.label} already gives a mark.`,
    );
  const own = links.find((l) => l.dimensionId === dimensionId);
  if (own?.[key] !== undefined)
    return refusal(
      'CUSTOMIZE_RESULT_MARK_INVALID',
      `${source.label}: another link there already gives the ${label}. One link of the lines and one of the paper itself can give it.`,
    );
  role.dimensionLinks = [
    ...links.filter((l) => l !== own),
    { ...(own ?? { dimensionId }), [key]: source.id },
  ].sort((a, b) => (String(a.dimensionId) < String(b.dimensionId) ? -1 : 1));
  return null;
}

/** The two links of a journal: one of each line, one for all its lines. */
function markJournal(
  authored: Json,
  entityId: string,
  dimensionId: string,
  label: string,
  target: string,
  read: NonNullable<ReturnType<typeof pickable>>,
): Outcome | null {
  const binding = journalOf(authored, entityId)!;
  if (journalKinds(authored, entityId).includes(dimensionId))
    return refusal(
      'CUSTOMIZE_RESULT_MARK_INVALID',
      `The lines of this journal already name the ${label}.`,
    );
  const relations = list(authored, 'relations');
  const parent = relations.find(
    (r) => r.relationId === (binding.lines as Json).relation,
  )!;
  const line = idOf(parent.sourceEntity);
  const ref = (targetId: string) => ({
    kind: 'entityReference',
    schemaVersion: 'v6',
    targetId,
  });
  const add = (source: string, editorKey: string) => {
    const relationId = `${source.split(':')[0]!}:relation.${TENANT_LOCAL_PREFIX}${localOf(source)}_${slug(label)}`;
    if (relations.some((r) => r.relationId === relationId)) return undefined;
    relations.push({
      kind: 'relationDefinition',
      schemaVersion: 'v6',
      relationId,
      sourceEntity: ref(source),
      targetEntity: ref(target),
      ownership: 'reference',
      cardinality: 'manyToOne',
      archiveBehavior: 'restrict',
      joinEligibility: 'query',
      orderKey: nextOrder(
        relations.filter((r) => idOf(r.sourceEntity) === source),
      ),
      required: false,
    });
    for (const surface of list(authored, 'surfaces')) {
      const editor = surface.documentEditor as Json | undefined;
      if (!editor || editor.parentRelationId !== parent.relationId) continue;
      ((editor[editorKey] ??= []) as Json[]).push({
        fieldId: relationId,
        label,
        reference: {
          queryId: read.queryId,
          getQueryId: read.getQueryId,
          labelFieldIds: [read.labelFieldId],
        },
      });
    }
    return relationId;
  };
  const own = add(line, 'lineRelations');
  const all = add(entityId, 'headerRelations');
  if (own === undefined || all === undefined)
    return refusal(
      'CUSTOMIZE_RESULT_MARK_INVALID',
      `This journal already has a link called “${label}”.`,
    );
  // The record that collects costs keeps its place beside the new kind.
  const before: Json[] =
    binding.costObject !== undefined
      ? [{ dimensionId: 'costObject', ...(binding.costObject as Json) }]
      : ((binding.dimensions ?? []) as Json[]);
  delete binding.costObject;
  binding.bindingVersion = LEDGER_DIMENSION_BINDING_VERSION;
  binding.dimensions = [
    ...before,
    { dimensionId, scope: 'line', relationId: own, otherwise: all },
  ].sort((a, b) => (String(a.dimensionId) < String(b.dimensionId) ? -1 : 1));
  return null;
}
