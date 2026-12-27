/**
 * REPORT-OPENS-1, without a database: orders with several units (SEVERAL-UNITS-1), billed by
 * Generate charges onto one invoice, and reports of those invoices. "Pump" is
 * only an example of what is out.
 */
import assert from 'node:assert/strict';

import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import {
  draftReport,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';
import {
  dimensionChoices,
  measureChoices,
} from '../../apps/web/src/customize-report.js';
import { N, entity, field } from './proof-names.js';
import type { Step } from './three-in-one-setup.js';
import { INVOICE } from './several-units-steps.js';

export const LINES = `${INVOICE}_lines`;
export const targetOn = (authored: unknown, type: string) => {
  const target = reportTargets(catalogDefinition(authored)).find(
    (one) => one.source.entityId === entity(type),
  );
  assert.ok(target, `no report is offered on ${type}`);
  return target;
};
interface Choice {
  readonly name: string;
  readonly on: string;
  readonly groups: readonly string[];
  readonly sums: readonly string[];
  readonly filters?: readonly Record<string, unknown>[];
  readonly more?: Record<string, unknown>;
}
/** A report by the labels its form shows. */
export const reportStep = (choice: Choice): Step => ({
  name: choice.name,
  draft: (authored) => {
    const target = targetOn(authored, choice.on);
    const pick = <T extends { label: string; value: unknown }>(
      from: readonly T[],
      label: string,
    ) => {
      const found = from.find((one) => one.label === label);
      assert.ok(
        found,
        `${label} is not offered: ${from.map((one) => one.label).join(', ')}`,
      );
      return found.value;
    };
    return draftReport(target, choice.name, {
      ...(target.grain === 'line' && { grain: 'line' }),
      dimensions: choice.groups.map((g) =>
        pick(dimensionChoices(target, ''), g),
      ),
      measures: choice.sums.map((m) => pick(measureChoices(target), m)),
      filters: choice.filters ?? [],
      outputs: [{ kind: 'table' }, { kind: 'csv' }],
      ...choice.more,
    } as never);
  },
});

export const STATE = `${N}derived_state_field.machine.${INVOICE}`;
export const DAY_OF = field(`${INVOICE}_document_date`);
