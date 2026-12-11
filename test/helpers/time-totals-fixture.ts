/**
 * TIME-TOTALS-1: the TIME-CLOCK release (Repair order and Delivery, each with
 * a time block) plus a Job that Repair orders link to, and the totals an owner
 * adds in Customize: a Repair order's "Actual hours" (hours, 1 place) and
 * "Clock entries" (count) over its clocked time, and a Job's "Actual hours"
 * that adds its repair orders' hours (seconds, rounded once).
 *
 * A job is a test case only: every block here is general (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customPermissionBindings,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { recordComposition } from '../../packages/customization/src/apply/editor.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  repairOrderId,
  timeClockChain,
  TIME_NS,
} from './time-clock-fixture.js';

type Row = Record<string, unknown>;
const at = (local: string) => `${TIME_NS}:${local}`;
export const JOB = 'custom_job';
export const jobId = at('entity.custom_job');
export const JOB_LINK = at('relation.custom_repair_order_job');
export const ORDER_HOURS = at('field.custom_repair_order_actual_hours');
export const ORDER_ENTRIES = at('field.custom_repair_order_clock_entries');
export const JOB_HOURS = at('field.custom_job_actual_hours');
export const JOB_PLAN = at('field.custom_job_planned_hours');
export const JOB_PERCENT = at('field.custom_job_of_plan');
export const GET = (local: string) => at(`query.${local}_get`);
export const GET_SCOPE = (local: string) =>
  at(`parameter.${local}_get_legal_entity_scope`);

const total = (entity: string, value: Row) =>
  CustomizationPatchSchema.parse({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: { kind: 'total', ...value },
  });

/** The Job, its link from Repair order, and the three totals. */
export function timeTotalsPatches(
  options: { readonly rollupScale?: number } = {},
): CustomizationPatch[] {
  return [
    CustomizationPatchSchema.parse({
      kind: 'addRecordType',
      label: 'Job',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Planned hours', type: 'decimal', scale: 2 },
      ],
    }),
    CustomizationPatchSchema.parse({
      kind: 'addLink',
      entity: repairOrderId,
      label: 'Job',
      target: jobId,
    }),
    total(repairOrderId, {
      label: 'Actual hours',
      source: { kind: 'timeEntries' },
      scale: options.rollupScale ?? 1,
    }),
    total(repairOrderId, {
      label: 'Clock entries',
      source: { kind: 'timeEntries' },
      operator: 'count',
    }),
    total(jobId, {
      label: 'Actual hours',
      relationId: JOB_LINK,
      aggregandFieldId: ORDER_HOURS,
      maximumLines: 100,
    }),
    CustomizationPatchSchema.parse({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: jobId,
      value: {
        kind: 'derivedTotal',
        label: 'Of plan',
        scale: 1,
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: {
            kind: 'arithmetic',
            operator: 'divide',
            left: { kind: 'value', label: 'Actual hours' },
            right: { kind: 'field', fieldId: JOB_PLAN },
          },
          right: { kind: 'decimalLiteral', value: '100' },
        },
      },
    }),
  ];
}

export function timeTotalsChain(base: Row): CustomizationPatch[] {
  return [...timeClockChain(base), ...timeTotalsPatches()];
}

export function timeTotalsAuthored(
  base: Row,
  chain: readonly CustomizationPatch[] = timeTotalsChain(base),
): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  const authored = (result as { authored: Row }).authored;
  authored.package = base.package;
  return authored;
}

export const readApp = () =>
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;
const readCompiled = () =>
  JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')) as Row;

/**
 * The totals shown on their record pages, as a column of the page's
 * composition (the way an added field is placed): "Add a total" does not
 * place a total on the page by itself.
 */
function onPages(authored: Row): Row {
  const columns: [string, string, string][] = [
    [repairOrderId, ORDER_HOURS, 'Actual hours'],
    [repairOrderId, ORDER_ENTRIES, 'Clock entries'],
    [jobId, JOB_HOURS, 'Actual hours'],
  ];
  for (const [entityId, field, label] of columns) {
    const local = entityId.split(':entity.')[1]!;
    const surface = (authored.surfaces as Row[]).find(
      (candidate) => candidate.surfaceId === at(`surface.${local}_detail`),
    )!;
    const composition = recordComposition(authored, surface, entityId) as {
      fields: Row[];
    };
    composition.fields.push({
      columnId: at(`column.${field.split(':field.')[1]!}`),
      field,
      label,
      orderKey:
        Math.max(
          ...composition.fields.map((column) => Number(column.orderKey)),
        ) + 10,
      showWhenEmpty: true,
    });
  }
  return authored;
}

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
/** The compiled release with the time totals. */
export function timeTotalsRelease() {
  if (!fixture) {
    const authored = onPages(timeTotalsAuthored(readApp()));
    fixture = nextPlatformRelease(
      readCompiled(),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
