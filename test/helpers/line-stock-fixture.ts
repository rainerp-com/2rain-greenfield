/**
 * PARTS-FROM-STOCK slice 1: a repair order built through Customize (the
 * design's RP-4, §1) and the "Lines take stock" member on its lines. A
 * repair order is a test case only (rule 17); a fabrication job with
 * `noun: "material"` is the second business (§12).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

import { withDeliveries, withPurchases } from './cost-home-designs.js';

export const NS = 'northstar.app';
export type Authored = Record<string, unknown>;
export const ent = (local: string) => `${NS}:entity.custom_${local}`;
export const fld = (local: string) => `${NS}:field.custom_${local}`;
export const rel = (local: string) => `${NS}:relation.custom_${local}`;
export const op = (local: string) => `${NS}:operation.custom_${local}`;

export const authoredPath = resolve('apps/web/release/app.authored.json');
export const base = (): Authored =>
  JSON.parse(readFileSync(authoredPath, 'utf8')) as Authored;
export const tip = () =>
  parseCompiledApplication(
    readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
  ).application;
export const acknowledgement = () =>
  readUnboundPermissionAcknowledgementFor(
    authoredPath,
    'northstar.app:package.application',
  );

export interface HostOptions {
  /** The record type's label (default "Repair order"). */
  readonly label?: string;
  readonly lines?: string;
  /** Where the location link sits (default the record: "Take from"). */
  readonly locationOn?: 'header' | 'line';
  /** With the lifecycle Open -> Parts used -> Done -> Invoiced, Cancelled. */
  readonly lifecycle?: boolean;
  /** A Unit text field on the lines. */
  readonly unit?: boolean;
}

/** The record type with lines (one change), as an owner builds it. */
export function hostChange(options: HostOptions = {}) {
  const label = options.label ?? 'Repair order';
  const lines = options.lines ?? 'Lines';
  const local = label.toLowerCase().replaceAll(' ', '_');
  // Customize names a record type's first line table `<record>_lines`,
  // whatever its label (apply/shared.ts lineTableEntityId).
  const lineLocal = `${local}_lines`;
  const lifecycle = options.lifecycle ?? true;
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      ...(options.locationOn === 'line'
        ? []
        : [
            {
              kind: 'addLink',
              entity: ent(local),
              label: 'Take from',
              target: `${NS}:entity.location`,
            },
          ]),
      {
        kind: 'addLineTable',
        entity: ent(local),
        label: lines,
        fields: [
          { label: 'Description', type: 'text' },
          { label: 'Qty', type: 'decimal', scale: 2 },
          { label: 'Price', type: 'decimal', scale: 2 },
          ...(options.unit ? [{ label: 'Unit', type: 'text' }] : []),
        ],
      },
      {
        kind: 'addLink',
        entity: `${ent(lineLocal)}`,
        label: 'Item',
        target: `${NS}:entity.item`,
      },
      ...(options.locationOn === 'line'
        ? [
            {
              kind: 'addLink',
              entity: `${ent(lineLocal)}`,
              label: 'Take from',
              target: `${NS}:entity.location`,
            },
          ]
        : []),
      ...(lifecycle
        ? [
            {
              kind: 'declareLifecycle',
              entity: ent(local),
              initial: 'Open',
              states: [
                { label: 'Open' },
                { label: 'Parts used', role: 'inProgress' },
                { label: 'Done', role: 'success' },
                { label: 'Invoiced', role: 'success' },
                { label: 'Cancelled', role: 'blocked' },
              ],
              transitions: [
                { label: 'Parts used', from: 'Open', to: 'Parts used' },
                { label: 'Done', from: 'Parts used', to: 'Done' },
                { label: 'Reopen', from: 'Parts used', to: 'Open' },
                { label: 'Invoice', from: 'Done', to: 'Invoiced' },
                { label: 'Cancel', from: 'Open', to: 'Cancelled' },
              ],
            },
          ]
        : []),
    ],
  };
}

/** The "Lines take stock" member on that record type's lines. */
export function lineStockMember(
  options: HostOptions & { noun?: string } = {},
  overrides: Record<string, unknown> = {},
) {
  const label = options.label ?? 'Repair order';
  const local = label.toLowerCase().replaceAll(' ', '_');
  // Customize names a record type's first line table `<record>_lines`,
  // whatever its label (apply/shared.ts lineTableEntityId).
  const lineLocal = `${local}_lines`;
  return {
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType: ent(local),
    lines: rel(`${lineLocal}_parent`),
    ...(options.noun ? { noun: options.noun } : {}),
    item: rel(`${lineLocal}_item`),
    quantity: fld(`${lineLocal}_qty`),
    ...(options.unit ? { unit: fld(`${lineLocal}_unit`) } : {}),
    location:
      options.locationOn === 'line'
        ? { on: 'line', link: rel(`${lineLocal}_take_from`) }
        : { on: 'header', link: rel(`${local}_take_from`) },
    take: { when: 'button' },
    costing: 'quantityOnly',
    ...overrides,
  };
}

export function parse(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed')
    throw new Error(
      `not parsed: ${'message' in parsed ? parsed.message : parsed.issues.join(' | ')}`,
    );
  return parsed.patch;
}

/** Apply a chain over the first-party base. */
export function applyChain(chain: readonly unknown[], from = base()) {
  return applyCustomizationPatches(from, chain.map(parse), undefined, true);
}

/**
 * The first-party base of a company that says how goods come in at a cost:
 * its own purchases and deliveries. Taking stock at cost needs that first.
 */
let arrivals: Authored | undefined;
export const baseWithArrivals = (): Authored =>
  structuredClone(
    (arrivals ??= withDeliveries(withPurchases(base())) as Authored),
  );
export const applyChainWithArrivals = (
  chain: readonly unknown[],
  from = baseWithArrivals(),
) => applyChain(chain, from);

export { serializeRelease };
