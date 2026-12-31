/**
 * AI-COVERAGE-AUDIT-1: every Semantic Operation and Semantic Query of the
 * checked-in release is reachable by the assistant (the five-tool profile,
 * ADR-0009) or sits in the dated gap list of
 * `docs/execution/audits/AI-COVERAGE.md` (section G). A new block cannot ship
 * without agent coverage silently: it fails here until it is reachable, or
 * until a person adds a dated `catalog:<id>` row, and it must have a row in
 * the audit's appendix tables. A gap row for something now reachable is stale.
 */
// With every part of the engines placed: what a company can have, all of it.
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { capabilityChildren } from '../../packages/domain/src/app/capability-children.js';
import { CUSTOMIZATION_PATCH_KINDS } from '../../packages/customization/src/patch.js';
import { businessMapStructure } from '../../packages/operations-agent/src/business-map.js';
import {
  effectKind,
  localName,
  pinnedCatalog,
} from '../../packages/operations-agent/src/catalog.js';
import { OPERATIONS_AGENT_TOOLS } from '../../packages/operations-agent/src/tools.js';
import {
  moveDeclaresLinkedStep,
  requiresIssueReview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';

import { compiledAppView } from '../agent/compiled-view.js';

const AUDIT = readFileSync(
  resolve('docs/execution/audits/AI-COVERAGE.md'),
  'utf8',
);

/** Section G rows: gap id -> ISO date. */
function gapList(): Map<string, string> {
  const section = AUDIT.split(/^## G\./mu)[1] ?? '';
  const gaps = new Map<string, string>();
  for (const line of section.split('\n')) {
    const cells = line.split('|').map((cell) => cell.trim());
    const id = cells[1];
    const since = cells[2];
    if (id && /^(catalog|surface):/u.test(id) && since) gaps.set(id, since);
  }
  return gaps;
}

function unreachable() {
  const view = compiledAppView();
  const catalog = pinnedCatalog(view);
  const map = businessMapStructure(view);
  const mappedOperations = new Set(
    map.entities.flatMap((entity) =>
      entity.operations.map((operation) => operation.operationId),
    ),
  );
  const mappedQueries = new Set(
    map.entities.flatMap((entity) =>
      entity.queries.map((query) => query.queryId),
    ),
  );
  const queries = new Set(catalog.queries.map((q) => localName(q.queryId)));
  const missing = new Map<string, string>();
  for (const operation of catalog.operations) {
    const id = `catalog:${localName(operation.operationId)}`;
    if (!mappedOperations.has(operation.operationId))
      missing.set(id, 'not in the assistant business map');
    else if (requiresIssueReview(view, operation.operationId))
      missing.set(id, 'issue review: existing draft only, person approves');
    else if (moveDeclaresLinkedStep(view, operation.operationId))
      missing.set(id, 'linked step: refused for the assistant');
    else if (effectKind(operation) === 'registeredCapabilityEffect') {
      try {
        for (const read of capabilityChildren(localName(operation.operationId)))
          if (!queries.has(read.query))
            missing.set(id, `capability reads absent query ${read.query}`);
      } catch {
        missing.set(id, 'capability the planner cannot plan');
      }
    }
    if (!operation.readBackQueryId)
      missing.set(id, 'no declared read-back, so erp_verify cannot check it');
  }
  for (const query of catalog.queries)
    if (!mappedQueries.has(query.queryId))
      missing.set(
        `catalog:${localName(query.queryId)}`,
        'not in the assistant business map',
      );
  return { catalog, missing };
}

test('the agent profile is exactly the five ADR-0009 tools', () => {
  assert.deepEqual(
    OPERATIONS_AGENT_TOOLS.map((tool) => tool.name),
    ['erp_discover', 'erp_query', 'erp_plan', 'erp_execute', 'erp_verify'],
  );
});

test('every operation and query is reachable by the agent or in the dated gap list', () => {
  const { catalog, missing } = unreachable();
  assert.ok(catalog.operations.length > 0 && catalog.queries.length > 0);
  const gaps = gapList();
  const unlisted = [...missing].filter(([id]) => !gaps.has(id));
  assert.deepEqual(
    unlisted,
    [],
    'not reachable by the assistant and not in AI-COVERAGE.md section G: add agent coverage, or a dated catalog:<id> row',
  );
  const stale = [...gaps.keys()].filter(
    (id) => id.startsWith('catalog:') && !missing.has(id),
  );
  assert.deepEqual(stale, [], 'gap rows for things now reachable');
  for (const [id, since] of gaps)
    assert.match(since, /^\d{4}-\d{2}-\d{2}$/u, `${id}: gap needs an ISO date`);
});

test('every operation and query has a row in the audit tables', () => {
  const { catalog } = unreachable();
  const rows = new Set(
    AUDIT.split('\n').flatMap((line) => {
      const cell = line.split('|')[1]?.trim();
      return cell ? [cell] : [];
    }),
  );
  const absent = [
    ...catalog.operations.map((o) => localName(o.operationId)),
    ...catalog.queries.map((q) => localName(q.queryId)),
  ].filter((name) => !rows.has(name));
  assert.deepEqual(
    absent,
    [],
    'add rows to docs/execution/audits/AI-COVERAGE.md',
  );
});

test('every customization patch kind has a row in the audit drafter table', () => {
  const rows = new Set(
    AUDIT.split('\n').flatMap((line) => {
      const cell = line.split('|')[1]?.trim();
      return cell ? [cell] : [];
    }),
  );
  assert.deepEqual(
    CUSTOMIZATION_PATCH_KINDS.filter((kind) => !rows.has(kind)),
    [],
  );
});
