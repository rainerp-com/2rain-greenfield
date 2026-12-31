/** READ-SAY-1: eight designs of a made-up trade, four right and four with one
 * thing wrong. What is expected of each stands in EXPECT.md, pushed before the
 * check ran on any of them. */
import {
  applicationDocument,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import type { Row } from '../../test/helpers/company-rule-fixture.js';
import {
  check,
  compare,
  designOf,
  entity,
  field,
  fixed,
  id,
  own,
  role,
} from '../../test/helpers/config-made-up.js';
import {
  jobCredits,
  oilCredits,
  oilPapers,
  wickGoods,
  wickJobs,
  wickPapers,
} from '../../test/helpers/config-papers.js';

const stage = (one: string) => id(`state.custom_wick_jobs_${one}`);
/** The button of the jobs with other stages for it, and for what it billed. */
const jobsWith = (gate: string[], hold?: string[]) =>
  wickJobs(true).map((one) => {
    const patch = one as Row;
    return patch.kind === 'declareDocumentGeneration' &&
      patch.source === entity('wick_jobs')
      ? {
          ...patch,
          gate: { states: gate.map(stage) },
          target: {
            ...(patch.target as Row),
            holdStates: hold?.map(stage),
          },
        }
      : patch;
  });
/** Money that is used on the bills of the jobs. */
const jobMoney = () => [
  ...openDocument(
    entity('job_money'),
    'Job money',
    entity('wick_buyer'),
    'JM',
    'credit',
  ),
  ...applicationDocument(
    entity('job_uses'),
    'Job uses',
    entity('job_money'),
    entity('job_bills'),
    'Receipt',
    'Invoice',
  ),
];
/** A role by whole permissions, of ours and of the program. */
const keeper = (more: readonly string[]) => {
  const one = role('keeper', 'Keeper', [
    'wick_orders_read',
    'wick_arrivals_read',
    'wick_arrivals_lines_read',
    'wick_arrivals_create',
    'wick_arrivals_lines_create',
    'wick_arrivals_action_mark_ready',
    'wick_arrivals_action_receive_stock',
  ]);
  return {
    ...one,
    role: {
      ...one.role,
      applicationPermissions: [
        ...one.role.applicationPermissions,
        ...['item_read', 'location_read', ...more].map((local) =>
          id(`permission.${local}`),
        ),
      ],
    },
  };
};
/** Leaves a box off the form of its type, as the form page of Customize does.
 * (Mended after the first run: a form that says nothing of itself has no `form`
 * yet, and then nothing was left off. The design meant is the same.) */
const hidden = (design: Row, type: string, ids: readonly string[]): Row => {
  const copy = structuredClone(design);
  const form = (copy.surfaces as Row[]).find(
    ({ surfaceId }) => surfaceId === id(`surface.custom_${type}_form`),
  )!;
  form.form = {
    kind: 'surfaceForm',
    schemaVersion: 'v6',
    ...(form.form as Row | undefined),
    omit: ids,
  };
  return copy;
};

export const DESIGNS: Readonly<Record<string, () => Row>> = {
  R1: () =>
    designOf([
      ...jobsWith(['open', 'done'], ['open', 'done', 'closed']),
      ...jobMoney(),
    ]),
  R2: () => designOf([...oilPapers(), ...oilCredits()]),
  R3: () =>
    designOf([
      ...wickGoods(true),
      ...oilPapers(),
      keeper(['inventory_movement_read']),
    ]),
  R4: () =>
    designOf([
      ...wickPapers(),
      {
        kind: 'requireApproval',
        entity: entity('wick_bills'),
        action: 'Issue',
      },
    ]),
  W1: () => designOf([...jobsWith(['closed'], ['open']), ...jobMoney()]),
  /** Beside the eight, made after the check of W1: the button on a job that is
   * done, and nothing said of how long it holds. Then the button's own stages. */
  LATER: () => designOf(jobsWith(['done'])),
  W2: () => designOf([...wickGoods(true), ...oilPapers(), keeper([])]),
  W3: () =>
    hidden(designOf([...wickJobs(true), ...jobCredits()]), 'job_bills', [
      field('job_bills_document_date'),
    ]),
  W3B: () => {
    const says = (type: string, currency: string) =>
      check(
        type,
        `in_${currency.toLowerCase()}`,
        compare(
          own(`${type}_currency`),
          'equal',
          fixed({ kind: 'text', value: currency }),
        ),
      );
    return designOf([
      ...wickPapers(),
      says('wick_bills', 'USD'),
      says('wick_money', 'CAD'),
    ]);
  },
  W3C: () =>
    designOf([
      ...wickPapers(),
      role('checker', 'Checker', ['wick_bills_read', 'wick_bills_lines_read']),
      {
        kind: 'requireApproval',
        entity: entity('wick_bills'),
        action: 'Issue',
        approver: { kind: 'role', roleKey: 'checker' },
      },
    ]),
  W3E: () =>
    designOf([
      ...wickJobs(true),
      check(
        'wick_jobs_lines',
        'what_is_owed_is_below_nothing',
        compare(
          own('wick_jobs_lines_amount'),
          'lessThan',
          fixed({
            ...{ kind: 'decimal', value: '0', precision: 18, scale: 2 },
            ...{ currency: null, unit: null },
          }),
        ),
      ),
    ]),
  W4: () =>
    designOf([
      ...oilPapers(),
      check(
        'oil_paid',
        'money_out_is_below_nothing',
        compare(
          own('oil_paid_amount'),
          'lessThan',
          fixed({
            ...{ kind: 'decimal', value: '0', precision: 18, scale: 2 },
            ...{ currency: null, unit: null },
          }),
        ),
      ),
    ]),
};
