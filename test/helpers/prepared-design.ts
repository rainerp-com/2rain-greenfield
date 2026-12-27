/**
 * REPEAT-BILL-1 as a company sets it up in Customize: agreements billed by the
 * month, whose draft invoices are prepared on the day they are due.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as customization from '../../packages/customization/src/index.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app:';
export const AGREEMENTS = `${NS}entity.custom_agreements`;

export function preparedAuthored(): Json {
  const applied = (authored: Json, patch: unknown): Json => {
    const result = customization.applyCustomizationPatches(authored, [
      patch as customization.CustomizationPatch,
    ]);
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored as Json;
  };
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const field = (name: string) => `${NS}field.custom_agreements_${name}`;
  const booked = applied(
    base,
    customization.draftBookedRecord(base, {
      label: 'Agreements',
      customer: { target: `${NS}entity.party`, label: 'Customer' },
      booked: { newLabel: 'Places' },
    }),
  );
  const billed = applied(
    booked,
    customization.draftPriceRule(booked, {
      record: AGREEMENTS,
      name: 'Monthly amount',
      unit: 'eachMonth',
      schedule: 'month',
      currency: 'CAD',
      customer: `${NS}relation.custom_agreements_customer`,
      currencyField: field('currency'),
      start: field('starts_at'),
      end: field('ends_at'),
      zone: 'America/Edmonton',
      invoice: { newLabel: 'Agreement invoice', prefix: 'AI' },
    }),
  );
  return applied(billed, {
    kind: 'declarePreparedBills',
    entity: AGREEMENTS,
    prepare: 'whenDue',
  });
}
