/**
 * LINK-SET-LATER S1: a hand-authored set operation (Customize emits none
 * until S3). Customize builds Account (Name, Credit limit) and Site (Name,
 * Amount), both company-owned, with two optional links on Site: "Billing
 * account" (to Account) and "Parent site" (to Site). The two set operations
 * are written into that package BY HAND; only then are a validation rule
 * (Amount at most the Billing account's credit limit), a lifecycle (Draft ->
 * Approved -> Posted), a change approval while Approved, and the update
 * operation's "only while Draft" precondition added. Everything the writer
 * reads at run time is therefore newer than the set operation (A6, B1).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';
import { fieldComparisonValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';

type Row = Record<string, unknown>;
const id = (local: string) => `northstar.app:${local}`;
export const siteId = id('entity.custom_site');
export const accountId = id('entity.custom_account');
export const billingLink = id('relation.custom_site_billing_account');
export const parentLink = id('relation.custom_site_parent_site');
export const setBilling = id('operation.custom_site_set_billing_account');
export const setParent = id('operation.custom_site_set_parent_site');
/** C11: a link no validation rule reads, so only the read grant decides. */
export const ownerLink = id('relation.custom_site_owner_account');
export const setOwner = id('operation.custom_site_set_owner_account');
/**
 * S2 review P1: Company carries, beside its record get, read-model gets
 * (trial balance, GL detail) under another permission. Only the record get
 * decides whether the actor may read the target.
 */
export const companyLink = id('relation.custom_site_company');
export const setCompany = id('operation.custom_site_set_company');
/**
 * S2 review G1: a set operation whose own precondition compares the Site's
 * due date with a date, which has no canonical equality at run time, so it
 * cannot be evaluated on a record that has a due date. It must keep its own name (not "can't be
 * changed in its current state").
 */
export const setOwnerGuarded = id('operation.custom_site_set_owner_guarded');
/**
 * S2 review P1, scenario B: a type no company owns (tenant-shared) links to
 * Company, whose report gets are company-scoped and whose record get is not.
 */
export const regionCompanyLink = id('relation.custom_region_company');
export const setRegionCompany = id('operation.custom_region_set_company');
export const siteName = id('field.custom_site_name');
export const siteAmount = id('field.custom_site_amount');
export const siteDue = id('field.custom_site_due');
export const accountName = id('field.custom_account_name');
export const creditLimit = id('field.custom_account_credit_limit');
export const ruleMessage = 'The site amount is over the billing credit limit.';

function base(): Row {
  return JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
}

const types: CustomizationPatch[] = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Account',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text' },
          { label: 'Credit limit', type: 'number' },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Site',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text' },
          { label: 'Amount', type: 'number' },
          { label: 'Due', type: 'date' },
        ],
      },
      {
        kind: 'addLink',
        entity: siteId,
        label: 'Billing account',
        target: accountId,
        required: false,
      },
      {
        kind: 'addLink',
        entity: siteId,
        label: 'Owner account',
        target: accountId,
        required: false,
      },
      {
        kind: 'addLink',
        entity: siteId,
        label: 'Parent site',
        target: siteId,
        required: false,
      },
      {
        kind: 'addLink',
        entity: siteId,
        label: 'Company',
        target: id('entity.legal_entity'),
        required: false,
      },
      {
        kind: 'addRecordType',
        label: 'Region',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text' }],
      },
      {
        kind: 'addLink',
        entity: id('entity.custom_region'),
        label: 'Company',
        target: id('entity.legal_entity'),
        required: false,
      },
    ],
  } as CustomizationPatch,
];

type Op = Row & { operationId: string; effect: Row };

/** One hand-authored set operation, a copy of the update's grant and read. */
export function setOperation(
  authored: Row,
  operationId: string,
  relationId: string,
  overrides: Row = {},
  updateId: string = id('operation.custom_site_update'),
): Op {
  const update = (authored.operations as Op[]).find(
    (operation) => operation.operationId === updateId,
  )!;
  assert.ok(update, `the update operation ${updateId}`);
  const rest: Row = { ...update };
  delete rest.precondition;
  return {
    ...rest,
    operationId,
    label: 'Set link',
    confirmation: 'humanRequired',
    effect: {
      entity: update.effect.entity,
      kind: 'setRelationEffect',
      relationId,
      schemaVersion: update.effect.schemaVersion,
    },
    ...overrides,
  };
}

/** The package with the two types and links, and the set operations. */
export function linkSetTypes(extra: (authored: Row) => Op[] = () => []): Row {
  const root = base();
  const applied = applyCustomizationPatches(root, types);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const authored = applied.authored as Row;
  authored.package = root.package;
  // B4: Customize writes every link `restrict`, where create already refuses
  // an archived target. "Parent site" keeps its reference instead, so only
  // the set writer's own check refuses an archived Site there.
  const parent = (authored.relations as Row[]).find(
    (relation) => relation.relationId === parentLink,
  )!;
  parent.archiveBehavior = 'retainReference';
  (authored.operations as Op[]).push(
    setOperation(authored, setBilling, billingLink),
    setOperation(authored, setParent, parentLink),
    setOperation(authored, setOwner, ownerLink),
    setOperation(authored, setCompany, companyLink),
    setOperation(
      authored,
      setRegionCompany,
      regionCompanyLink,
      {},
      id('operation.custom_region_update'),
    ),
    setOperation(authored, setOwnerGuarded, ownerLink, {
      precondition: {
        field: {
          kind: 'fieldReference',
          schemaVersion: 'v6',
          targetId: siteDue,
        },
        kind: 'fieldComparisonPredicate',
        operator: 'equals',
        schemaVersion: 'v6',
        value: { kind: 'dateValue', schemaVersion: 'v6', value: '2026-01-01' },
      },
    }),
    ...extra(authored),
  );
  return authored;
}

/** Everything the writer reads at run time, added after the set operation. */
export function linkSetAuthored(): Row {
  const authored = linkSetTypes();
  const target = customizationTargets(
    normalizeApplicationPackage(authored) as never,
  ).validationTargets?.find((candidate) => candidate.entityId === siteId);
  assert.ok(target, 'Site is a validation target');
  const rule = fieldComparisonValidationDraft(target, {
    fieldId: siteAmount,
    operator: 'lessThanOrEqual',
    otherFieldId: creditLimit,
    relationId: billingLink,
    message: ruleMessage,
  });
  const later = applyCustomizationPatches(authored, [
    rule as CustomizationPatch,
    {
      kind: 'declareLifecycle',
      entity: siteId,
      initial: 'Draft',
      states: [
        { label: 'Draft' },
        { label: 'Approved' },
        { label: 'Posted', role: 'success' },
      ],
      transitions: [
        { from: 'Draft', to: 'Approved', label: 'Approve' },
        { from: 'Approved', to: 'Posted', label: 'Post' },
      ],
    } as CustomizationPatch,
    {
      kind: 'requireApproval',
      entity: siteId,
      changes: true,
      whileIn: ['Approved'],
    } as CustomizationPatch,
  ]);
  assert.equal(later.status, 'applied', JSON.stringify(later).slice(0, 800));
  const result = later.authored as Row;
  result.package = authored.package;
  // B1: the record type's edits become "only while Draft" AFTER the set
  // operation was written; the set operation's own precondition is empty.
  const operations = result.operations as Op[];
  const approve = operations.find(
    (operation) =>
      operation.operationId === id('operation.custom_site_action_approve'),
  )!;
  const update = operations.find(
    (operation) => operation.operationId === id('operation.custom_site_update'),
  )!;
  update.precondition = approve.precondition;
  return result;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release with the set operations (cached per process). */
export function linkSetRelease() {
  if (!fixture) {
    const authored = linkSetAuthored();
    fixture = nextPlatformRelease(
      JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}

/** The Site table and its two link columns, from the compiled storage target. */
export function linkSetStorage(): {
  readonly table: string;
  readonly billing: string;
  readonly parent: string;
} {
  const { application } = parseCompiledApplication(linkSetRelease());
  for (const artifact of application.compiled.bundle.artifacts) {
    const text = Buffer.from(
      (artifact as { canonicalBytes: Uint8Array }).canonicalBytes,
    ).toString('utf8');
    if (!text.includes('"relationColumn"') || !text.includes(billingLink))
      continue;
    const storage = JSON.parse(text) as {
      entities: { entityId: string; physicalTableName: string }[];
      relations: {
        relationId: string;
        relationColumn: { physicalName: string };
      }[];
    };
    const column = (relationId: string) =>
      storage.relations.find((relation) => relation.relationId === relationId)!
        .relationColumn.physicalName;
    return {
      table: storage.entities.find((entity) => entity.entityId === siteId)!
        .physicalTableName,
      billing: column(billingLink),
      parent: column(parentLink),
    };
  }
  throw new Error('no storage target');
}
