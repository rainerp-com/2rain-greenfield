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
const jobsWith = (gate: string[], hold: string[]) =>
  wickJobs(true).map((one) => {
    const patch = one as Row;
    return patch.kind === 'declareDocumentGeneration' &&
      patch.source === entity('wick_jobs')
      ? {
          ...patch,
          gate: { states: gate.map(stage) },
          target: { ...(patch.target as Row), holdStates: hold.map(stage) },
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
/** Leaves boxes off every form, as the form page of Customize does. */
const hidden = (design: Row, ids: readonly string[]): Row => {
  const copy = structuredClone(design);
  for (const surface of copy.surfaces as Row[]) {
    const form = surface.form as Row | undefined;
    if (!form) continue;
    const query = (copy.queries as Row[]).find(
      ({ queryId }) =>
        queryId === (surface.dataSource as Row | undefined)?.targetId,
    );
    const of = String((query?.sourceEntity as Row | undefined)?.targetId);
    const mine = ids.filter((one) =>
      (copy.fields as Row[]).some(
        (f) => f.fieldId === one && (f.entity as Row).targetId === of,
      ),
    );
    if (mine.length)
      form.omit = [...((form.omit as string[] | undefined) ?? []), ...mine];
  }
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
  W2: () => designOf([...wickGoods(true), ...oilPapers(), keeper([])]),
  W3: () =>
    hidden(designOf([...wickJobs(true), ...jobCredits()]), [
      field('job_bills_document_date'),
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
