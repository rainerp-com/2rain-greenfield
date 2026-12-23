/**
 * READ-RIGHT-1, review round 1: the designs whose record types have more than
 * one single-record query, and what the engines of their compiled releases ask
 * to read. A live release is compared with these answers each time it is
 * loaded (`request-runtime-view-service.ts`) and when it is registered
 * (`release-repository.ts`), so a design compiled by an earlier compiler has
 * to get the same answers from this one. Every piece goes through the
 * Customize members, but for the dimensions, which no member declares.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { bindLiteralValidation } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { parseFormulaValidationBindings } from '../../packages/canonical-model/src/formula-validation-projection.js';
import {
  canonicalize,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { lineFillCatalogMatches } from '../../packages/canonical-model/src/line-fill.js';
import { documentPostingReleaseProblem } from '../../packages/compiler/src/document-posting-admission.js';
import { documentStockDependencies } from '../../packages/compiler/src/document-stock-dependencies.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  createChainApplier,
  CustomizationPatchSchema,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import { composeBusinesses, installableRelease } from './combined-business.js';
import { visitId } from './linked-move-fixture.js';
import {
  approveLineChanges,
  bookedLinesAuthored,
  change,
} from './read-right-fixture.js';
import { composeThreeInOne } from './three-in-one-setup.js';

type Row = Record<string, unknown>;
type Pkg = VersionedNormalizedApplicationPackage;

const id = (kind: string, local: string) =>
  `northstar.app:${kind}.custom_${local}`;
const JOURNAL_POST = 'northstar.app:operation.bookkeeping_draft_post';
const v = 'v6';
const record = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }, ...fields],
});

/** A Sheet's reference may not repeat a text of the record it links to. */
const repeats = (local: string, relationId: string, fieldId: string) => ({
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: id('rule', `sheet_${local}_text`),
    targetId: id('entity', 'sheet'),
    boundOperationIds: [
      id('operation', 'sheet_create'),
      id('operation', 'sheet_update'),
    ],
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: v },
    absence: { kind: 'validationThreeValued', schemaVersion: v },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: `The reference repeats a text of the ${local}.`,
    fieldAnchors: [id('field', 'sheet_reference')],
    predicate: {
      schemaVersion: v,
      kind: 'comparison',
      operator: 'notEqual',
      left: {
        schemaVersion: v,
        kind: 'field',
        fieldId: id('field', 'sheet_reference'),
        select: 'value',
      },
      right: {
        schemaVersion: v,
        kind: 'path',
        relationIds: [relationId],
        fieldId,
      },
    },
  },
});

/**
 * The booked Visit in every place an engine asks the read of a record: a cost
 * object of the journal, or a dimension of it; the source lines are copied
 * from; the linked record a rule reads.
 */
export function bookedEverywhereAuthored(as: 'costObject' | 'dimension'): Row {
  const parse = (patch: unknown) =>
    preparePatchForRecording(CustomizationPatchSchema.parse(patch));
  const sheet = id('entity', 'sheet');
  const crew = id('entity', 'crew');
  const filled = change(bookedLinesAuthored(), [
    ...[
      record('Sheet', [
        { label: 'Ordered', type: 'decimal', scale: 2 },
        { label: 'Reference', type: 'text' },
      ]),
      record('Crew', []),
      { kind: 'addLink', entity: sheet, label: 'Visit', target: visitId },
      {
        kind: 'addLink',
        entity: sheet,
        label: 'Customer',
        target: 'northstar.app:entity.party',
      },
      {
        kind: 'declareLifecycle',
        entity: sheet,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Closed' }],
        transitions: [{ label: 'Close', from: 'Draft', to: 'Closed' }],
      },
      {
        kind: 'addLineTable',
        entity: sheet,
        label: 'Lines',
        fields: [{ label: 'Item', type: 'text' }],
      },
      {
        kind: 'declareLineFill',
        schemaVersion: v,
        recordType: sheet,
        lines: id('relation', 'sheet_lines_parent'),
        sourceLink: id('relation', 'sheet_visit'),
        sourceLines: id('relation', 'visit_lines_parent'),
        quantity: id('field', 'sheet_ordered'),
        map: [
          {
            from: id('field', 'visit_lines_line_number'),
            to: id('field', 'sheet_lines_line_number'),
            scaled: false,
          },
          {
            from: id('field', 'visit_lines_item'),
            to: id('field', 'sheet_lines_item'),
            scaled: false,
          },
        ],
        states: [id('state', 'sheet_draft')],
      },
      repeats(
        'visit',
        id('relation', 'sheet_visit'),
        id('field', 'visit_name'),
      ),
      // A customer has a second single-record query without any calendar.
      repeats(
        'customer',
        id('relation', 'sheet_customer'),
        'northstar.app:field.party_name',
      ),
      {
        kind: 'declareJournalCostObject',
        entityId: as === 'costObject' ? visitId : crew,
        scope: 'line',
        relationId: id('relation', 'journal_cost_object'),
        operationId: JOURNAL_POST,
      },
    ].map(parse),
    approveLineChanges(),
  ]);
  if (as === 'costObject') return filled;
  const authored = structuredClone(filled);
  const relations = authored.relations as Row[];
  const costObject = relations.find(
    ({ relationId }) => relationId === id('relation', 'journal_cost_object'),
  )!;
  const link = id('relation', 'journal_visit');
  relations.push({
    ...costObject,
    relationId: link,
    targetEntity: { ...(costObject.targetEntity as Row), targetId: visitId },
    orderKey: Number(costObject.orderKey) + 1,
  });
  authored.ledgerDimensions = [{ dimensionId: 'visit', entityId: visitId }];
  const post = (authored.operations as Row[]).find(
    ({ operationId }) => operationId === JOURNAL_POST,
  )!.documentPosting as Row;
  delete post.costObject;
  post.bindingVersion = 'documentPosting/v3';
  post.dimensions = [
    {
      dimensionId: 'costObject',
      scope: 'line',
      relationId: id('relation', 'journal_cost_object'),
    },
    { dimensionId: 'visit', scope: 'line', relationId: link },
  ];
  return authored;
}

interface ApplicationFile {
  readonly artifacts: readonly {
    readonly contentHash: string;
    readonly canonicalBytesBase64: string;
  }[];
  readonly normalizedDefinitionBytesBase64: string;
  readonly releaseManifest: {
    readonly projections: readonly {
      readonly familyId: string;
      readonly artifactRoot: string;
    }[];
  };
  readonly releaseRoot: string;
}

const over = (authored: Row): ApplicationFile =>
  (
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    ) as unknown as { applications: ApplicationFile[] }
  ).applications.at(-1)!;

/**
 * The random parts of a drafted view's IDs, numbered instead, so that a design
 * drafted twice is the same design. The shipped application's own stay.
 */
function settled<T>(design: T): T {
  const shipped = readFileSync('apps/web/release/app.authored.json', 'utf8');
  const known = new Map<string, string>();
  return JSON.parse(
    JSON.stringify(design).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gu,
      (random) => {
        if (shipped.includes(random)) return random;
        const next = String(known.size + 1).padStart(12, '0');
        if (!known.has(random))
          known.set(random, `00000000-0000-4000-8000-${next}`);
        return known.get(random)!;
      },
    ),
  ) as T;
}

/** The two booked visits, built anew each time. */
export const BOOKED_VISITS = {
  'booked visit, a cost object': () =>
    over(settled(bookedEverywhereAuthored('costObject'))),
  'booked visit, a dimension': () =>
    over(settled(bookedEverywhereAuthored('dimension'))),
} as const;

/** The two whole businesses, as the changes an owner made one by one. */
export const COMPOSED_CHAINS = {
  'three in one': () =>
    settled(composeThreeInOne().changes.map(({ patch }) => patch)),
  'combined rental, repair and distribution': () =>
    settled(composeBusinesses(createChainApplier()).chain),
} as const;

/** A business compiled from its recorded changes. */
export const compiledChain = (chain: readonly unknown[]): ApplicationFile =>
  installableRelease(chain.map((one) => CustomizationPatchSchema.parse(one)))
    .application as unknown as ApplicationFile;

/** Every release the shipped application was ever published as, as stored. */
export const shippedReleases = (): readonly ApplicationFile[] =>
  (
    readCompiledRelease('apps/web/release/app.compiled') as unknown as {
      applications: ApplicationFile[];
    }
  ).applications;

/** What the engines of one release ask to read, as its catalogs store it. */
export interface StoredReads {
  readonly ledgerCostObjects: unknown;
  readonly ledgerDimensions: unknown;
  /** The operations with a line fill, whole. */
  readonly lineFills: unknown;
  /** The rules, each with the reads it was bound to. */
  readonly rules: unknown;
  /** Not in a catalog: worked out again wherever stock is posted. */
  readonly stock: unknown;
}

const LINE_FILL = 'line_fill';

export function openRelease(file: ApplicationFile) {
  const decode = (hash: string) =>
    JSON.parse(
      Buffer.from(
        file.artifacts.find(({ contentHash }) => contentHash === hash)!
          .canonicalBytesBase64,
        'base64',
      ).toString('utf8'),
    ) as Row;
  const projection = (family: string): Row | undefined => {
    const reference = file.releaseManifest.projections.find(({ familyId }) =>
      familyId.endsWith(`.${family}`),
    );
    if (!reference) return undefined;
    const { chunks } = decode(reference.artifactRoot) as {
      chunks: { contentHash: string }[];
    };
    assert.equal(chunks.length, 1, `${family} has more than one chunk`);
    return decode(chunks[0]!.contentHash);
  };
  return {
    releaseRoot: file.releaseRoot,
    definition: JSON.parse(
      Buffer.from(file.normalizedDefinitionBytesBase64, 'base64').toString(
        'utf8',
      ),
    ) as Pkg,
    operations: projection('operation-catalog')!,
    queries: projection('query-catalog')!,
    rules: projection('formula-rule'),
  };
}
export type OpenRelease = ReturnType<typeof openRelease>;

const isFill = (operation: Row) =>
  operation.lineFill !== undefined ||
  JSON.stringify(operation.effect ?? null).includes(LINE_FILL);

export function storedReads(release: OpenRelease): StoredReads {
  return JSON.parse(
    canonicalize({
      ledgerCostObjects: release.queries.ledgerCostObjects ?? null,
      ledgerDimensions: release.queries.ledgerDimensions ?? null,
      lineFills: (release.operations.operations as Row[]).filter(isFill),
      rules: release.rules ? parseFormulaValidationBindings(release.rules) : [],
      stock: (
        documentStockDependencies(release.definition as never)?.operations ?? []
      ).map(({ operationId, reads }) => ({ operationId, reads })),
    }),
  ) as StoredReads;
}

/** The same release with the engine reads an earlier compiler stored. */
export function withStoredReads(
  release: OpenRelease,
  stored: StoredReads,
): OpenRelease {
  const fills = new Map(
    (stored.lineFills as Row[]).map((row) => [row.operationId, row]),
  );
  return {
    ...release,
    operations: {
      ...release.operations,
      operations: (release.operations.operations as Row[]).map(
        (row) => fills.get(row.operationId) ?? row,
      ),
    },
    queries: {
      ...release.queries,
      ...(stored.ledgerCostObjects
        ? { ledgerCostObjects: stored.ledgerCostObjects }
        : {}),
      ...(stored.ledgerDimensions
        ? { ledgerDimensions: stored.ledgerDimensions }
        : {}),
    },
    ...(release.rules
      ? { rules: { ...release.rules, rules: stored.rules } }
      : {}),
  };
}

/**
 * The comparisons the loader and the registration make with a stored release,
 * by the functions they call. Null: it opens.
 */
export function refusedAtLoad(release: OpenRelease): string | null {
  const { definition, operations, queries, rules } = release;
  if (!lineFillCatalogMatches(definition, operations))
    return 'Line fill disagrees with its declaration.';
  const posting = documentPostingReleaseProblem(
    definition,
    operations,
    queries,
  );
  if (posting) return JSON.stringify(posting);
  const declared = (
    (definition as unknown as { formulaRules?: unknown[] }).formulaRules ?? []
  ).map((rule) => {
    const bound = bindLiteralValidation(rule as never, definition as never);
    return bound.status === 'refused' ? bound.message : bound.binding;
  });
  return canonicalize(rules ? parseFormulaValidationBindings(rules) : []) ===
    canonicalize(declared)
    ? null
    : 'the formula/rule projection disagrees with the declared rules';
}

/** The shipped application a compiled design rests on. */
export const shippedDigest = (): string =>
  createHash('sha256')
    .update(readFileSync('apps/web/release/app.authored.json'))
    .digest('hex');
