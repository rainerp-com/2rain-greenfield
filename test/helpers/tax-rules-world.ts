/**
 * SALES-TAX-T4A: tax rules on the invoices of the hires in rate-hires.ts. A
 * hire says where it is handed over; its time is "Rent" and the percentage
 * beside it is "Fee". Every rate, place, kind and rule is invented.
 */
import { randomUUID } from 'node:crypto';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import type { TaxReasons } from '../../packages/canonical-model/src/tax-answer-words.js';
import { COMPANY } from '../agent/agent-world.js';
import { INVOICE } from './sales-tax-world.js';
import type { Hires } from './rate-hires.js';

const NS = 'northstar.app:';
export const HIRE_TYPE = 'custom_hires';
export const HANDED_OVER = `${NS}field.${HIRE_TYPE}_handed_over_at`;
/** 28 days for 1,000.00 and a percentage of it, in one rule. */
export const RULED_HIRES = {
  local: HIRE_TYPE,
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['day', 'week', 'fourWeek'],
  prices: ['100', '400', '1000', '10'],
  percentages: ['Cover'],
} as const;
export const PLACE_FIELD: CustomizationPatch = {
  kind: 'addField',
  entity: `${NS}entity.${HIRE_TYPE}`,
  field: { label: 'Handed over at', type: 'text' },
} as unknown as CustomizationPatch;
const maker = (component: string) =>
  JSON.stringify(['Time rates', '1', component]);
/** Rules on: the place from the hire, and what each charge drafts. */
export const RULES_ON = {
  kind: 'declareDocumentTax',
  schemaVersion: 'v6',
  entity: `${NS}entity.${INVOICE}`,
  rules: {
    places: [{ entity: `${NS}entity.${HIRE_TYPE}`, field: HANDED_OVER }],
  },
  lineCodes: [
    { maker: maker('time_rates'), kind: 'Rent' },
    { maker: maker('cover'), kind: 'Fee' },
    // The rule of the unit orders keeps a fixed code beside them.
    {
      maker: JSON.stringify(['Unit rates', '1', 'unit_rates']),
      code: 'NONE',
    },
  ],
} as unknown as CustomizationPatch;

export const lineField = (name: string) =>
  `${NS}field.${INVOICE}_lines_${name}`;
export const PLACE = `${NS}field.${INVOICE}_place`;

export function taxRules({ app, pool, world }: Hires) {
  const headers = { cookie: 'northstar-demo-actor=manager' };
  const { taxSettings, taxReasons } = app.runtime;
  /** One rule, looked at and confirmed as the Sales tax page does it. */
  const enter = (
    kind: string,
    code: string | null,
    {
      from = '2020-01-01',
      place = 'place-1',
      company = COMPANY,
    }: { from?: string; place?: string; company?: string } = {},
  ) =>
    app.runtime.entry.run({ headers }, async (view) => {
      const reviewed = await taxSettings.review(
        view,
        'putRule',
        { companyId: company, kind, placeId: place, effectiveFrom: from, code },
        company,
      );
      return taxSettings.confirm(view, reviewed, company);
    });
  const change = async (
    type: string,
    recordId: string,
    patch: Record<string, string | null>,
  ) => {
    const done = await world.invoke(`${type}_update`, {
      recordId,
      expectedRevision: (await world.read(type, recordId)).revision,
      patch,
    } as never);
    if (done.outcome !== 'succeeded') throw new Error(JSON.stringify(done));
  };
  /** The live lines a button put on an invoice: [id, kind], by kind. */
  const drafted = async (invoice: string) => {
    const { rows } = await pool.query<{ id: string }>(
      'SELECT line_id::text AS id FROM platform.open_item_supplied_lines WHERE item_id=$1 AND released_at IS NULL',
      [invoice],
    );
    const lines = await Promise.all(
      rows.map(async ({ id }) => ({
        id,
        kind: String(
          (await world.read(`${INVOICE}_lines`, id)).values[
            lineField('kind_of_line')
          ],
        ),
      })),
    );
    return lines.sort((a, b) => a.kind.localeCompare(b.kind));
  };
  /** Each line's code and why, as the invoice's page asks for it. */
  const reasons = (invoice: string): Promise<TaxReasons | null> =>
    app.runtime.entry.run({ headers }, (view) =>
      taxReasons(
        view,
        { entityId: `${NS}entity.${INVOICE}`, recordId: invoice },
        `${NS}query.${INVOICE}_get`,
      ),
    );
  const place = async (label: string) => {
    const id = `place-${randomUUID()}`;
    const { tenantId, environmentId } = app.runtime.identity;
    await pool.query(
      'INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,$3,$4)',
      [tenantId, environmentId, id, label],
    );
    return id;
  };
  return { enter, change, drafted, reasons, place };
}
