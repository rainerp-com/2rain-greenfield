import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { SALES_CHAIN, local } from './progress-chain.js';
import type { Authored } from '../helpers/line-totals-fixture.js';

const app = (kind: string, name: string) =>
  'northstar.app:' + kind + '.' + name;
// The inputs are strict owner changes. No authored metadata is added by hand.
export function ownerChain(names = SALES_CHAIN) {
  const entity = (label: string) => app('entity', local(label));
  const lineField = (label: string, field: string) =>
    app('field', local(label) + '_lines_' + field);
  const records = (label: string) => [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity: entity(label),
      label: 'Lines',
      fields: [
        { label: 'Hours', type: 'decimal', scale: 2, required: true },
        { label: 'Unit', type: 'text', required: true },
      ],
    },
  ];
  const count = (label: string, cap: object) => [
    ...records(label),
    {
      kind: 'addLink',
      entity: entity(label) + '_lines',
      target: entity(names.source) + '_lines',
      label: 'Authority',
      required: true,
    },
    {
      kind: 'declareLifecycle',
      entity: entity(label),
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Counted' }],
      transitions: [
        { label: 'Issue', from: 'Draft', to: 'Counted' },
        { label: 'Reopen', from: 'Counted', to: 'Draft' },
      ],
      progress: {
        sourceLink: app('relation', local(label) + '_lines_authority'),
        quantity: lineField(label, 'hours'),
        unit: lineField(label, 'unit'),
        apply: 'Issue',
        undo: 'Reopen',
        cap,
      },
    },
  ];
  const received = entity(names.receive);
  return [
    {
      kind: 'changeSet',
      patches: [
        ...records(names.source),
        ...count(names.receive, {
          kind: 'stored',
          quantity: lineField(names.source, 'hours'),
          unit: lineField(names.source, 'unit'),
        }),
        ...count(names.giveBack, { kind: 'net', from: received }),
        ...count(names.bill, {
          kind: 'net',
          from: received,
          minus: entity(names.giveBack),
        }),
      ],
    },
    {
      kind: 'changeSet',
      patches: [
        ...count(names.reverse, { kind: 'reduce', of: received }),
        ...count(names.credit, { kind: 'reduce', of: entity(names.bill) }),
      ],
    },
  ];
}

export const baseApp = () =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Authored;
export const configure = (changes: unknown[]) =>
  applyCustomizationPatches(
    baseApp(),
    changes.map((change) => CustomizationPatchSchema.parse(change)),
    undefined,
    true,
  );
