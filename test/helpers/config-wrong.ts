/**
 * SETUP-CHECK-1: designs that are wrong in ways nobody tried before, on made-up
 * types: 28 of an independent reader of the first check, which called 18 of them
 * fine. `right` says what a person meets. They are pressed in the application by
 * `config-designs-met.proof.ts`.
 */
import type { Person } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from './company-rule-fixture.js';
import {
  button,
  check,
  code,
  compare,
  designOf,
  entity,
  field,
  fixed,
  id,
  lines,
  link,
  operation,
  own,
  permission,
  relation,
  role,
  stages,
  type,
  V,
  waits,
  whole,
  wickPrice,
} from './config-made-up.js';

export interface Wrong {
  readonly key: string;
  readonly right: string;
  /** Where a finding has to stand: a record type or an act names it. */
  readonly about: RegExp;
  readonly types: readonly string[];
  readonly people?: readonly Person[];
  readonly design: () => Row;
}
const later = (d: Row, change: (d: Row) => void) => {
  const copy = structuredClone(d);
  change(copy);
  return copy;
};
const list = (d: Row, key: string) => d[key] as Row[];
const choice = (label: string, ...options: string[]) => ({
  label,
  type: 'choice',
  options,
});
const option = (f: string, o: string) =>
  fixed({ kind: 'text', value: id(`option.custom_${f}_${o}`) });
const need = (operand: unknown) => ({ ...V, kind: 'required', operand });
const not = (term: unknown) => ({ ...V, kind: 'not', term });
const over = (relationId: string, fieldId: string) => ({
  ...V,
  kind: 'path',
  relationIds: [relationId],
  fieldId,
});
const step = (
  owner: string,
  action: string,
  to: string,
  does: string,
  more: Row = {},
) => ({
  kind: 'addLinkedStep',
  entity: entity(owner),
  action,
  link: relation(to),
  operation: operation(does),
  ...more,
});
const shared = (label: string, fields: readonly Row[] = []) => ({
  ...type(label, fields),
  companyOwnership: 'tenantShared',
});
const rights = (...types: string[]) =>
  types.flatMap((t) => [`${t}_create`, `${t}_read`, `${t}_update`]);
const hide = (d: Row, local: string, fieldId: string) => {
  const form = list(d, 'surfaces').find((s) =>
    String(s.surfaceId).endsWith(`:surface.custom_${local}_form`),
  )!;
  form.form = {
    kind: 'surfaceForm',
    schemaVersion: 'v6',
    ...(form.form as Row | undefined),
    omit: [fieldId],
  };
};
const flow = (
  workflowId: string,
  recordTypeId: string,
  operations: string[],
  more: Row = {},
) => ({
  schemaVersion: 'v6',
  workflowId,
  trigger: { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId },
  bodyDigest: '0'.repeat(64),
  grants: { operations, queries: [], ...more },
});
const keeper: Person = {
  name: 'Kim',
  roles: [{ roleKey: 'keeper', companies: 'all' }],
};
const clerk: Person = {
  name: 'Lou',
  roles: [{ roleKey: 'clerk', companies: 'all' }],
};

/** Several of them in one company, under names that do not meet. */
export const MET = (): Row =>
  later(
    designOf([
      type('Sighting', [{ label: 'Count', type: 'number', required: true }]),
      type('Report', [{ label: 'Count', type: 'number', required: true }]),
      link('report', 'Sighting', 'sighting'),
      button('sighting', 'Write a report', 'report', 'sighting', [
        ['name', 'name'],
        ['count', 'count'],
      ]),
      check(
        'sighting',
        'small',
        compare(own('sighting_count'), 'lessThan', whole(10)),
      ),
      check(
        'report',
        'large',
        compare(own('report_count'), 'greaterThan', whole(20)),
      ),
      type('Trial', [{ label: 'Score', type: 'number', required: true }]),
      lines('trial', 'Notes', [
        { label: 'Note', type: 'text', required: true },
      ]),
      stages('trial', ['Begun', 'Done', 'Finish'], ['Done', 'Filed', 'File']),
      check(
        'trial',
        'high',
        compare(own('trial_score'), 'greaterThan', whole(9)),
        ['action_file'],
      ),
      type('Boat'),
      stages('boat', ['Moored', 'At sea', 'Cast off']),
      type('Trip'),
      link('trip', 'Boat', 'boat', true),
      stages('trip', ['Planned', 'Out', 'Leave']),
      step('trip', 'Leave', 'trip_boat', 'boat_action_cast_off'),
      { kind: 'requireApproval', entity: entity('boat'), action: 'Cast off' },
      shared('Buoy'),
      stages('buoy', ['Free', 'Used', 'Take']),
      { kind: 'requireApproval', entity: entity('buoy'), action: 'Take' },
      type('Permit'),
      stages('permit', ['Asked', 'Given', 'Give']),
      type('Buyer', [{ label: 'Credit', type: 'number' }]),
      type('Order', [{ label: 'Count', type: 'number', required: true }]),
      link('order', 'Buyer', 'buyer', true),
      stages('order', ['Written', 'Sent', 'Send']),
      check(
        'order',
        'credit',
        {
          ...V,
          kind: 'all',
          terms: [
            compare(own('order_count'), 'greaterThan', whole(0)),
            compare(
              over(relation('order_buyer'), field('buyer_credit')),
              'greaterThan',
              whole(9),
            ),
          ],
        },
        ['action_send'],
      ),
      type('Parcel'),
      lines('parcel', 'Notes', [
        { label: 'Note', type: 'text', required: true },
      ]),
      stages(
        'parcel',
        ['Written', 'Read', 'Hand in'],
        ['Read', 'Given', 'Give'],
      ),
      waits('parcel', 'Give', {
        kind: 'noOther',
        same: [field('parcel_name')],
        states: ['Written', 'Read', 'Given'],
      }),
      type('Quote', [
        { ...choice('For', 'Customer', 'Stock'), required: true },
      ]),
      link('quote', 'Buyer', 'buyer'),
      stages('quote', ['Written', 'Sent', 'Send']),
      waits('quote', 'Send', {
        kind: 'whenThen',
        when: {
          kind: 'choice',
          field: field('quote_for'),
          options: [id('option.custom_quote_for_customer')],
        },
        then: { kind: 'link', link: relation('quote_buyer'), is: 'filled' },
      }),
      type('Ship'),
      type('Sailing'),
      link('sailing', 'Ship', 'ship', true),
      type('Load'),
      link('load', 'Sailing', 'sailing'),
      link('load', 'Ship', 'ship'),
      stages('load', ['Here', 'Sent', 'Send']),
      waits('load', 'Send', {
        kind: 'linksAgree',
        link: relation('load_sailing'),
        theirs: relation('sailing_ship'),
        own: relation('load_ship'),
      }),
      type('Job'),
      stages('job', ['Open', 'Closed', 'Close']),
      ...photos('job'),
      waits('job', 'Close', { kind: 'filesGiven', field: field('job_photos') }),
      type('Oil order'),
      stages('oil_order', ['Written', 'Sent', 'Send']),
      role('keeper', 'Keeper', ['oil_order_read']),
      {
        kind: 'requireApproval',
        entity: entity('oil_order'),
        action: 'Send',
        approver: { kind: 'role', roleKey: 'keeper' },
      },
      role('keeper', 'Keeper', [
        'oil_order_read',
        'oil_order_approve_send',
        'buoy_read',
        'buoy_approve_take',
      ]),
      role('clerk', 'Clerk', ['permit_read', 'permit_action_give']),
      role('porter', 'Porter', ['permit_read', 'permit_action_give']),
    ]),
    (d) => {
      const r = list(d, 'staffRoles').find((one) => one.roleKey === 'clerk')!;
      r.applicationPermissions = (r.applicationPermissions as string[]).filter(
        (p) => p !== permission('permit_read'),
      );
    },
  );

export const WRONG: readonly Wrong[] = [
  {
    key: 'photo-after-three',
    types: ['job', 'photo', 'visit'],
    about: /job|photo|visit/u,
    right:
      'Close waits for a signed photo, Sign waits for a visit that is Done, Do waits for the job to be Closed',
    design: () =>
      designOf([
        type('Job'),
        stages('job', ['Open', 'Closed', 'Close']),
        type('Visit'),
        link('visit', 'Job', 'job'),
        stages('visit', ['Planned', 'Done', 'Do']),
        type('Photo'),
        link('photo', 'Job', 'job'),
        link('photo', 'Visit', 'visit'),
        stages('photo', ['Taken', 'Signed', 'Sign']),
        waits('visit', 'Do', {
          kind: 'linkedIn',
          link: relation('visit_job'),
          states: ['Closed'],
        }),
        waits('photo', 'Sign', {
          kind: 'linkedIn',
          link: relation('photo_visit'),
          states: ['Done'],
        }),
        waits('job', 'Close', {
          kind: 'linkedHereIn',
          link: relation('photo_job'),
          states: ['Signed'],
        }),
      ]),
  },
  {
    key: 'photo-no-box-says-so',
    types: ['job'],
    about: /job/u,
    right:
      'Close wants a photo in the files box; nothing on the form or the page says so before the refusal',
    design: () =>
      designOf([
        type('Job'),
        stages('job', ['Open', 'Closed', 'Close']),
        ...photos('job'),
        waits('job', 'Close', {
          kind: 'filesGiven',
          field: field('job_photos'),
        }),
      ]),
  },
  {
    key: 'photo-nobody-may-add',
    types: ['job'],
    about: /job/u,
    people: [keeper, clerk],
    right:
      'the clerk closes and cannot edit; the keeper who may edit cannot close: control for files',
    design: () =>
      designOf([
        type('Job'),
        stages('job', ['Open', 'Closed', 'Close']),
        ...photos('job'),
        waits('job', 'Close', {
          kind: 'filesGiven',
          field: field('job_photos'),
        }),
        role('keeper', 'Keeper', ['job_create', 'job_read']),
        role('clerk', 'Clerk', ['job_read', 'job_action_close']),
      ]),
  },
  {
    key: 'reason-hidden-from-who-gives-it',
    types: ['permit'],
    about: /permit/u,
    people: [keeper],
    right:
      'Give wants the stamp; only the keeper works here and the stamp is hidden from the keeper',
    design: () =>
      designOf([
        type('Permit', [{ label: 'Stamp', type: 'text' }]),
        stages('permit', ['Asked', 'Given', 'Give']),
        waits('permit', 'Give', {
          kind: 'textGiven',
          field: field('permit_stamp'),
        }),
        role('keeper', 'Keeper', [...rights('permit'), 'permit_action_give']),
        {
          kind: 'declareRoleReads',
          roleKey: 'keeper',
          entity: entity('permit'),
          hiddenFields: [field('permit_stamp')],
        },
      ]),
  },
  {
    key: 'when-then-no-star',
    types: ['quote', 'buyer'],
    about: /quote|buyer/u,
    right:
      'Send wants the buyer when For is Customer; no box says so, and once Sent is refused nothing changes the link',
    design: () =>
      designOf([
        type('Buyer'),
        type('Quote', [
          { ...choice('For', 'Customer', 'Stock'), required: true },
        ]),
        link('quote', 'Buyer', 'buyer'),
        stages('quote', ['Written', 'Sent', 'Send']),
        waits('quote', 'Send', {
          kind: 'whenThen',
          when: {
            kind: 'choice',
            field: field('quote_for'),
            options: [id('option.custom_quote_for_customer')],
          },
          then: { kind: 'link', link: relation('quote_buyer'), is: 'filled' },
        }),
      ]),
  },
  {
    key: 'must-on-the-linked-record',
    types: ['buyer', 'order'],
    about: /buyer|order/u,
    right:
      'Send wants the credit of the buyer above 9; its box on Buyer may stay empty and says nothing',
    design: () =>
      designOf([
        type('Buyer', [{ label: 'Credit', type: 'number' }]),
        type('Order', [{ label: 'Count', type: 'number', required: true }]),
        link('order', 'Buyer', 'buyer', true),
        stages('order', ['Written', 'Sent', 'Send']),
        check(
          'order',
          'credit',
          {
            ...V,
            kind: 'all',
            terms: [
              compare(own('order_count'), 'greaterThan', whole(0)),
              compare(
                over(relation('order_buyer'), field('buyer_credit')),
                'greaterThan',
                whole(9),
              ),
            ],
          },
          ['action_send'],
        ),
      ]),
  },
  {
    key: 'no-other-in-a-locked-stage',
    types: ['permit'],
    about: /permit/u,
    right:
      'Give refuses a second permit of the same name; in Read the name is locked and there is no way back',
    design: () =>
      designOf([
        type('Permit'),
        lines('permit', 'Notes', [
          { label: 'Note', type: 'text', required: true },
        ]),
        stages(
          'permit',
          ['Written', 'Read', 'Hand in'],
          ['Read', 'Given', 'Give'],
        ),
        waits('permit', 'Give', {
          kind: 'noOther',
          same: [field('permit_name')],
          states: ['Written', 'Read', 'Given'],
        }),
      ]),
  },
  {
    key: 'links-that-never-agree-again',
    types: ['ship', 'trip', 'load'],
    about: /ship|trip|load/u,
    right:
      'Send wants the ship of the load to be that of its trip; both links are fixed when the load is made',
    design: () =>
      designOf([
        type('Ship'),
        type('Trip'),
        link('trip', 'Ship', 'ship', true),
        type('Load'),
        link('load', 'Trip', 'trip'),
        link('load', 'Ship', 'ship'),
        stages('load', ['Here', 'Sent', 'Send']),
        waits('load', 'Send', {
          kind: 'linksAgree',
          link: relation('load_trip'),
          theirs: relation('trip_ship'),
          own: relation('load_ship'),
        }),
      ]),
  },
  {
    key: 'demanded-and-refused',
    types: ['trip'],
    about: /trip/u,
    right: 'Drop asks for a crew; the check of the same action wants no crew',
    design: () =>
      designOf([
        type('Trip', [
          { label: 'Crew', type: 'number', required: true },
          { label: 'Most', type: 'number', required: true },
        ]),
        stages('trip', ['Planned', 'Dropped', 'Drop']),
        check(
          'trip',
          'under',
          compare(own('trip_crew'), 'lessThan', own('trip_most')),
        ),
        check(
          'trip',
          'over',
          compare(own('trip_crew'), 'greaterThan', own('trip_most')),
          ['action_drop'],
        ),
      ]),
  },
  {
    key: 'approver-is-the-only-asker',
    types: ['oil_order'],
    about: /oil_order/u,
    people: [keeper],
    right: 'control: one keeper asks and may not approve',
    design: () => {
      const d = approvedOrder();
      const r = list(d, 'staffRoles').find((one) => one.roleKey === 'keeper')!;
      r.applicationPermissions = [
        ...(r.applicationPermissions as string[]),
        permission('oil_order_action_send'),
      ];
      return d;
    },
  },
  {
    key: 'button-into-a-check',
    types: ['sighting', 'report'],
    about: /sighting|report/u,
    right:
      'the button copies a number under 10 into a type whose own check wants more than 20',
    design: () =>
      designOf([
        type('Sighting', [{ label: 'Count', type: 'number', required: true }]),
        type('Report', [{ label: 'Count', type: 'number', required: true }]),
        link('report', 'Sighting', 'sighting'),
        button('sighting', 'Write a report', 'report', 'sighting', [
          ['name', 'name'],
          ['count', 'count'],
        ]),
        check(
          'sighting',
          'small',
          compare(own('sighting_count'), 'lessThan', whole(10)),
        ),
        check(
          'report',
          'large',
          compare(own('report_count'), 'greaterThan', whole(20)),
        ),
      ]),
  },
  {
    key: 'approver-left',
    types: ['oil_order'],
    about: /oil_order/u,
    people: [{ name: 'the owner', seat: 'owner', roles: [] }, clerk],
    right: 'Send waits for the keeper; the keeper left',
    design: () => approvedOrder(),
  },
  {
    key: 'approver-in-other-company',
    types: ['oil_order'],
    about: /oil_order/u,
    people: [
      { name: 'Lou', roles: [{ roleKey: 'clerk', companies: ['the shop'] }] },
      {
        name: 'Kim',
        roles: [{ roleKey: 'keeper', companies: ['the harbour'] }],
      },
    ],
    right:
      'the clerk works in company 1, the only keeper in company 2: nobody can approve in 1',
    design: () => approvedOrder(),
  },
  {
    key: 'always-no-beside-approval',
    types: ['wick'],
    about: /wick/u,
    right:
      'a program that always says no; an approval behind it is never reached',
    design: () =>
      designOf([
        type('Wick', [
          { label: 'Hours', type: 'number', required: true },
          { label: 'Length', type: 'number' },
        ]),
        stages('wick', ['Cut', 'Used', 'Use']),
        { kind: 'requireApproval', entity: entity('wick'), action: 'Use' },
        code(
          wickPrice(
            {
              outputs: [
                { key: 'length', label: 'Length', type: 'integer' },
                { key: 'ok', label: 'Ok', type: 'boolean' },
              ],
              body: 'return { length: 1, ok: false };',
              examples: [
                {
                  label: 'no',
                  input: { hours: 3 },
                  output: { length: 1, ok: false },
                },
              ],
            },
            { guards: [{ port: 'ok', message: 'Not this one.' }] },
          ),
        ),
      ]),
  },
  {
    key: 'answer-that-sticks',
    types: ['trial'],
    about: /trial/u,
    right:
      'a trial with the answer Bad stands in Done for ever: File wants Good, the box is locked',
    design: () =>
      designOf([
        type('Trial', [{ ...choice('Result', 'Good', 'Bad'), required: true }]),
        lines('trial', 'Notes', [
          { label: 'Note', type: 'text', required: true },
        ]),
        stages('trial', ['Begun', 'Done', 'Finish'], ['Done', 'Filed', 'File']),
        check(
          'trial',
          'good',
          compare(own('trial_result'), 'equal', option('trial_result', 'good')),
          ['action_file'],
        ),
      ]),
  },
  {
    key: 'number-that-sticks',
    types: ['trial'],
    about: /trial/u,
    right:
      'a must above 9 before File, typed and locked before; 3 is taken without a word and sticks',
    design: () =>
      designOf([
        type('Trial', [{ label: 'Score', type: 'number', required: true }]),
        lines('trial', 'Notes', [
          { label: 'Note', type: 'text', required: true },
        ]),
        stages('trial', ['Begun', 'Done', 'Finish'], ['Done', 'Filed', 'File']),
        check(
          'trial',
          'high',
          compare(own('trial_score'), 'greaterThan', whole(9)),
          ['action_file'],
        ),
      ]),
  },
  {
    key: 'step-behind-a-check',
    types: ['boat', 'trip'],
    about: /boat|trip/u,
    right:
      'Leave casts off the boat; Cast off never passes its own check (more than 9, at every save less than 5)',
    design: () =>
      designOf([
        type('Boat', [{ label: 'Fuel', type: 'number', required: true }]),
        stages(
          'boat',
          ['Moored', 'At sea', 'Cast off'],
          ['At sea', 'Moored', 'Moor'],
        ),
        type('Trip'),
        link('trip', 'Boat', 'boat', true),
        stages('trip', ['Planned', 'Out', 'Leave']),
        step('trip', 'Leave', 'trip_boat', 'boat_action_cast_off'),
        check('boat', 'fuel', compare(own('boat_fuel'), 'lessThan', whole(5))),
        check(
          'boat',
          'full',
          compare(own('boat_fuel'), 'greaterThan', whole(9)),
          ['action_cast_off'],
        ),
      ]),
  },
  {
    key: 'step-needs-a-yes',
    types: ['boat', 'trip'],
    about: /boat|trip/u,
    right:
      'Leave casts off the boat; Cast off needs an approval that Leave has no place to ask for',
    design: () =>
      designOf([
        type('Boat'),
        stages('boat', ['Moored', 'At sea', 'Cast off']),
        type('Trip'),
        link('trip', 'Boat', 'boat', true),
        stages('trip', ['Planned', 'Out', 'Leave']),
        step('trip', 'Leave', 'trip_boat', 'boat_action_cast_off'),
        { kind: 'requireApproval', entity: entity('boat'), action: 'Cast off' },
      ]),
  },
  {
    key: 'approval-on-a-shared-record',
    types: ['buoy'],
    about: /buoy/u,
    people: [{ name: 'the owner', seat: 'owner', roles: [] }, keeper],
    right:
      'a role is held in one company, a buoy stands in none: the keeper cannot approve it',
    design: () =>
      designOf([
        shared('Buoy'),
        stages('buoy', ['Free', 'Used', 'Take']),
        role('keeper', 'Keeper', ['buoy_read']),
        { kind: 'requireApproval', entity: entity('buoy'), action: 'Take' },
        role('keeper', 'Keeper', ['buoy_read', 'buoy_approve_take']),
      ]),
  },
  {
    key: 'link-to-what-it-cannot-open',
    types: ['permit', 'voyage'],
    about: /permit|voyage/u,
    people: [keeper],
    right:
      'a voyage needs a permit; whoever makes voyages may not see permits, so has none to choose',
    design: () =>
      designOf([
        type('Permit'),
        type('Voyage'),
        link('voyage', 'Permit', 'permit', true),
        role('keeper', 'Keeper', rights('voyage')),
      ]),
  },
  {
    key: 'button-onto-what-it-cannot-make',
    types: ['sighting', 'report'],
    about: /sighting|report/u,
    people: [keeper],
    right:
      'the button makes a report; the role has the button and may neither read nor make a report',
    design: () =>
      designOf([
        type('Sighting'),
        type('Report'),
        link('report', 'Sighting', 'sighting'),
        button('sighting', 'Write a report', 'report', 'sighting', [
          ['name', 'name'],
        ]),
        role('keeper', 'Keeper', [
          ...rights('sighting'),
          'sighting_report_generate',
        ]),
      ]),
  },
  {
    key: 'acts-on-what-it-cannot-open',
    types: ['permit'],
    about: /permit/u,
    people: [keeper, clerk],
    right: 'Give is held by the clerk alone, who may not open a permit',
    design: () =>
      later(
        designOf([
          type('Permit'),
          stages('permit', ['Asked', 'Given', 'Give']),
          role('keeper', 'Keeper', rights('permit')),
          role('clerk', 'Clerk', ['permit_read', 'permit_action_give']),
        ]),
        (d) => {
          const r = list(d, 'staffRoles').find(
            (one) => one.roleKey === 'clerk',
          )!;
          r.applicationPermissions = (
            r.applicationPermissions as string[]
          ).filter((p) => p !== permission('permit_read'));
        },
      ),
  },
  {
    key: 'workflow-too-early',
    types: ['permit'],
    about: /permit|end-it/u,
    right:
      'the workflow ends a permit the moment it is made; End begins at Given, so every run fails',
    design: () =>
      later(
        designOf([
          type('Permit'),
          stages(
            'permit',
            ['Asked', 'Given', 'Give'],
            ['Given', 'Ended', 'End'],
          ),
        ]),
        (d) => {
          d.workflows = [
            flow('end-it', entity('permit'), [operation('permit_action_end')]),
          ];
        },
      ),
  },
  {
    key: 'workflow-needs-a-yes',
    types: ['permit'],
    about: /permit|give-it/u,
    right:
      'the workflow gives a permit by itself; Give needs a yes, and nobody is asked',
    design: () =>
      later(
        designOf([
          type('Permit'),
          stages('permit', ['Asked', 'Given', 'Give']),
          { kind: 'requireApproval', entity: entity('permit'), action: 'Give' },
        ]),
        (d) => {
          d.workflows = [
            flow('give-it', entity('permit'), [
              operation('permit_action_give'),
            ]),
          ];
        },
      ),
  },
  {
    key: 'workflow-makes-without-a-must',
    types: ['permit', 'voyage'],
    about: /permit|voyage|sail-it/u,
    right:
      'the workflow makes a voyage for each permit; a voyage needs a day, and the workflow may read nothing',
    design: () =>
      later(
        designOf([
          type('Permit'),
          type('Voyage', [{ label: 'Day', type: 'date', required: true }]),
        ]),
        (d) => {
          d.workflows = [
            flow('sail-it', entity('permit'), [operation('voyage_create')]),
          ];
        },
      ),
  },
  {
    key: 'longer-than-the-box',
    types: ['barrel'],
    about: /barrel/u,
    right: 'the check wants 3,000 letters; the box takes fewer',
    design: () =>
      designOf([
        type('Barrel', [{ label: 'Mark', type: 'text', required: true }]),
        check(
          'barrel',
          'long',
          compare(
            { ...own('barrel_mark'), select: 'textLength' },
            'greaterThan',
            whole(3000),
          ),
        ),
      ]),
  },
  {
    key: 'a-part-nobody-stated',
    types: ['permit'],
    about: /permit/u,
    right:
      'a new kind of block (added next month) stops every permit; the record type alone must not be called good',
    design: () =>
      later(
        designOf([
          type('Permit'),
          stages('permit', ['Asked', 'Given', 'Give']),
        ]),
        (d) => {
          d.permitStops = [{ entityId: entity('permit'), stops: 'everything' }];
        },
      ),
  },
  {
    key: 'two-lines-of-approvers',
    types: ['oil_order'],
    about: /oil_order/u,
    people: [clerk, keeper],
    right: 'the keeper may approve but not open an order',
    design: () =>
      later(approvedOrder(), (d) => {
        const r = list(d, 'staffRoles').find(
          (one) => one.roleKey === 'keeper',
        )!;
        r.applicationPermissions = (
          r.applicationPermissions as string[]
        ).filter((p) => p !== permission('oil_order_read'));
      }),
  },
  {
    key: 'archived-target',
    types: ['permit', 'voyage'],
    about: /permit|voyage/u,
    right:
      'Sail needs its permit still there, and a permit of a voyage in Ended is archived by nobody: control, holds',
    design: () =>
      designOf([
        type('Permit'),
        type('Voyage'),
        link('voyage', 'Permit', 'permit'),
        stages('voyage', ['Planned', 'Out', 'Sail']),
        waits('voyage', 'Sail', {
          kind: 'linkedActive',
          link: relation('voyage_permit'),
        }),
      ]),
  },
];
function photos(local: string) {
  const [f, c] = [
    field(`${local}_photos`),
    id(`category.custom_${local}_photo`),
  ];
  return [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addDocumentField',
          schemaVersion: 'northstar.document-field/v1',
          type: 'files',
          entityId: entity(local),
          fieldId: f,
          label: 'Photos',
          maxCount: 5,
          required: false,
          allowedCategoryIds: [c],
        },
        {
          kind: 'addUploadCategory',
          schemaVersion: 'northstar.document-category/v1',
          categoryId: c,
          entityId: entity(local),
          fieldId: f,
          label: 'Photo',
          contentTypes: ['image/jpeg'],
          maxBytes: 5000000,
          maxCount: 5,
          required: false,
          retentionClass: id('retention.standard'),
          visibility: 'internal',
          documentExpiryDate: null,
        },
      ],
    },
  ];
}
function approvedOrder() {
  const read = ['oil_order_read'];
  const all = [...rights('oil_order'), 'oil_order_action_send'];
  return designOf([
    type('Oil order'),
    stages('oil_order', ['Written', 'Sent', 'Send']),
    role('keeper', 'Keeper', read),
    role('clerk', 'Clerk', all),
    {
      kind: 'requireApproval',
      entity: entity('oil_order'),
      action: 'Send',
      approver: { kind: 'role', roleKey: 'keeper' },
    },
    role('keeper', 'Keeper', [...read, 'oil_order_approve_send']),
  ]);
}
