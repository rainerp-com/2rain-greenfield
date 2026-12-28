/**
 * CANCELLED-CHARGES-1: record types a company made up, billed by their agreed
 * dates under rules it chose, with stages it named itself. "Struck off" is
 * cancelled only because the action into it is marked so; nothing else in the
 * program knows these names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  draftStageBill,
  stageBillTargets,
} from '../../packages/customization/src/bill-rules-draft.js';
import {
  pricePlan,
  type CustomizationPatch,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { feeWorld } from './fee-with-time.js';
import { publishedEarlier } from './hire-invoices.js';
import { ZONE, type DesignChange, type HireRule } from './hire-design.js';
import { pressFollowed } from './press-followed.js';
import { controls, words, type Hires } from './rate-hires.js';

const NS = 'northstar.app:';
type Plan = ReturnType<typeof pricePlan>;
export interface MadeUp {
  readonly local: string;
  readonly label: string;
  /** Its price rules, each with its prices. */
  readonly rules: readonly {
    readonly plan: Plan;
    readonly prices: readonly string[];
    readonly ahead?: true;
  }[];
  /** The price of each of its lines. */
  readonly places?: Plan;
  /** Striking it off prepares the bill, and taking it up again undoes that. */
  readonly bills?: true;
}
const plan = (choice: Partial<PriceRuleChoice> & { readonly name: string }) =>
  pricePlan({ unit: 'day', schedule: 'days28', currency: 'CAD', ...choice });

/** An amount for every ten days, whole however few of them there were. */
const service = (): Plan => {
  const cadence = { kind: 'fixedDays' as const, days: 10 };
  const once = plan({ name: 'Upkeep', unit: 'atStart', schedule: 'end' });
  return {
    ...once,
    schedule: cadence,
    components: once.components.map((c) => ({
      ...c,
      id: 'upkeep',
      occurrence: { kind: 'recurring', cadence, feeProration: 'none' },
    })),
  } as Plan;
};
/** 100.00 a day and 50.00 for every ten days: two rules on one record. */
export const MOORINGS: MadeUp = {
  local: 'custom_moorings',
  label: 'Moorings',
  rules: [
    { plan: plan({ name: 'Mooring rate' }), prices: ['100'] },
    { plan: service(), prices: ['50'] },
  ],
};
/** The cheapest of a day, a week and 28 days, and 30.00 charged once. */
export const KILNS: MadeUp = {
  local: 'custom_kilns',
  label: 'Kilns',
  bills: true,
  rules: [
    {
      plan: plan({ name: 'Kiln rate', also: ['week', 'fourWeek'] }),
      prices: ['120', '480', '1200'],
    },
    {
      plan: plan({
        name: 'First firing',
        unit: 'atStart',
        schedule: 'withTime',
      }),
      prices: ['30'],
    },
  ],
};
/** 1,000.00 a calendar month. */
export const LOFTS: MadeUp = {
  local: 'custom_lofts',
  label: 'Lofts',
  rules: [
    {
      plan: plan({
        name: 'Loft rent',
        unit: 'month',
        schedule: 'calendarMonth',
      }),
      prices: ['1000'],
    },
  ],
};
/** 28 days billed ahead at 1,000.00 or by the day; what is paid is kept. */
export const VAULTS: MadeUp = {
  local: 'custom_vaults',
  label: 'Vaults',
  rules: [
    {
      plan: plan({ name: 'Vault rate', also: ['fourWeek'] }),
      prices: ['100', '1000'],
      ahead: true,
    },
  ],
};
/** Each place on a rack is a line with dates of its own, billed together with
 * the rack at 100.00 a day. */
export const RACKS: MadeUp = {
  local: 'custom_racks',
  label: 'Racks',
  rules: [],
  places: plan({ name: 'Place rate', schedule: 'end' }),
};
const PLACE = `${RACKS.local}_lines`;

const dated = (entity: string) =>
  ['starts_at', 'ends_at'].map((name) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity },
    fieldId: `${entity.replace(':entity.', ':field.')}_${name}`,
    label: name === 'starts_at' ? 'Starts at' : 'Ends at',
    required: true,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
  }));
export const design = (types: readonly MadeUp[]): DesignChange[] =>
  types.flatMap(({ local, label, rules, places, bills }) => {
    const entity = `${NS}entity.${local}`;
    const of = (kind: string, name: string) => `${NS}${kind}.${local}_${name}`;
    const drafts = {
      documentType: NS + 'entity.custom_hire_invoice',
      wordsField: NS + 'field.custom_hire_invoice_lines_item',
    };
    const main = {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label,
          companyOwnership: 'entityOwned',
          fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
          ],
        },
        {
          kind: 'addLink',
          entity,
          label: 'Customer',
          target: NS + 'entity.party',
          required: true,
        },
        ...dated(entity),
        {
          kind: 'declareLifecycle',
          entity,
          initial: 'Pencilled',
          states: [
            { label: 'Pencilled' },
            { label: 'Taken' },
            { label: 'Struck off' },
          ],
          transitions: [
            { label: 'Take', from: 'Pencilled', to: 'Taken' },
            {
              label: 'Strike off',
              from: 'Taken',
              to: 'Struck off',
              cancels: true,
            },
            { label: 'Take up again', from: 'Struck off', to: 'Taken' },
          ],
        },
        ...rules.flatMap(({ plan, ahead }) => [
          { kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: plan },
          {
            kind: 'bindRatePlan',
            schemaVersion: 'v6',
            binding: plan.id.toLowerCase().replace(/ /gu, '_'),
            plan: { id: plan.id, version: '1' },
            billedType: entity,
            roles: {
              customer: of('relation', 'customer'),
              currency: of('field', 'currency'),
              start: of('field', 'starts_at'),
              end: of('field', 'ends_at'),
              zone: ZONE,
            },
            source: { kind: 'agreedInterval' },
            ...(ahead && {
              timing: {
                [plan.components[0]!.id]: {
                  when: 'advance',
                  earlyEnd: 'keepPaidPeriod',
                },
              },
            }),
            drafts,
          },
        ]),
      ],
    } as unknown as CustomizationPatch;
    const lines = `${entity}_lines`;
    return [
      main,
      ...(places
        ? [
            {
              kind: 'changeSet',
              patches: [
                {
                  kind: 'addLineTable',
                  entity,
                  label: 'Places',
                  fields: [{ label: 'What', type: 'text', required: true }],
                },
                ...dated(lines),
                {
                  kind: 'addRatePlanVersion',
                  schemaVersion: 'v6',
                  ratePlan: places,
                },
                {
                  kind: 'bindRatePlan',
                  schemaVersion: 'v6',
                  plan: { id: places.id, version: '1' },
                  billedType: lines,
                  within: {
                    record: entity,
                    relation: `${NS}relation.${local}_lines_parent`,
                  },
                  roles: {
                    customer: of('relation', 'customer'),
                    currency: of('field', 'currency'),
                    start: of('field', 'lines_starts_at'),
                    end: of('field', 'lines_ends_at'),
                    zone: ZONE,
                  },
                  source: { kind: 'agreedInterval' },
                  drafts,
                },
              ],
            } as unknown as CustomizationPatch,
          ]
        : []),
      ...(bills
        ? [
            (authored: Record<string, unknown>) =>
              draftStageBill(stageBillTargets(authored), {
                entity,
                action: 'Strike off',
                back: 'Take up again',
              }).member as unknown as CustomizationPatch,
          ]
        : []),
    ];
  });

/** Every accepted change is stored at the test's moment: when a record was
 * cancelled is read from there. */
async function changesOnTestClock({ pool }: Pick<Hires, 'pool'>) {
  await pool.query(`CREATE FUNCTION public.changed_on_test_clock() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
      IF to_regclass('public.booking_test_clock') IS NOT NULL THEN
        EXECUTE 'SELECT instant FROM public.booking_test_clock' INTO NEW.recorded_at;
      END IF; RETURN NEW; END $$`);
  await pool.query(`CREATE TRIGGER changed_on_test_clock BEFORE INSERT ON platform.trust_business_change_documents
    FOR EACH ROW EXECUTE FUNCTION public.changed_on_test_clock()`);
}

type Hire = Awaited<ReturnType<Hires['hire']>>;
export async function cancelledWorld(w: Hires, types: readonly MadeUp[]) {
  const as = (type: MadeUp) => ({ ...type, tools: '' }) as unknown as HireRule;
  const f = await feeWorld(
    w,
    types.flatMap((type) =>
      type.rules.map(
        ({ plan, prices }) => [as(type), plan.id, prices] as const,
      ),
    ),
  );
  await changesOnTestClock(w);
  /** One record, taken at its start. */
  const taken = async (
    type: MadeUp,
    starts: string,
    days: number,
    /** Its lines are added before it is taken. */
    before: (recordId: string) => Promise<void> = async () => undefined,
  ) => {
    const on = await w.hire(as(type), starts, days);
    await before(on.recordId);
    const act = (action: string) =>
      (type.bills && action !== 'take' ? reviewed : move)(
        type.local,
        on.recordId,
        action,
      );
    await act('take');
    return Object.assign(on, { act });
  };
  /** An action as its page does it: what follows is read before the yes. */
  const move = async (local: string, recordId: string, action: string) =>
    pressFollowed(w.app.runtime, `${NS}operation.${local}_action_${action}`, {
      recordId,
      expectedRevision: (await w.world.read(local, recordId)).revision,
    });
  /** An action that also prepares a bill: its review first, then that yes. */
  const reviewed = async (local: string, recordId: string, action: string) =>
    w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) => {
        const { operationGateway, operationMediation } = w.app.runtime;
        const operationId = `${NS}operation.${local}_action_${action}`;
        const asked = await operationGateway.prepareMoveReview(
          view,
          operationMediation.issueInvocation(view, 'UI'),
          operationId,
          recordId,
          COMPANY,
        );
        assert.ok(asked.grant, JSON.stringify(asked.review).slice(0, 900));
        const done = await operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: asked.input ?? null,
            idempotencyKey: randomUUID(),
            confirmationGrant: asked.grant,
          },
          operationMediation.issueInvocation(view, 'UI'),
        );
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return (asked.review.actionLines ?? []).flatMap((line) => [
          ...(line.notes ?? []),
          line.figures?.summary ?? '',
          ...(line.figures?.rows.map((row) => row.join(' | ')) ?? []),
        ]);
      },
    );
  let places = 0;
  /** A line of a rack, let from a wall-clock time to another. */
  const place = async (rack: string, from: string, to: string) => {
    const recordId = randomUUID();
    const at = (civil: string) => ({
      schemaVersion: 'northstar.date-time-value/v1',
      civil,
      zone: ZONE,
    });
    const field = (name: string) => `${NS}field.${PLACE}_${name}`;
    const made = await w.world.invoke(`${PLACE}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: {
        [field('line_number')]: String(++places),
        [field('what')]: `Place ${String(places)}`,
        [field('starts_at')]: at(from),
        [field('ends_at')]: at(to),
      },
      relations: { [`${NS}relation.${PLACE}_parent`]: rack },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return { recordId };
  };
  /** The price of a place, published on the page of one. */
  const placePrice = async (recordId: string, amount: string) => {
    const url = new URL('/', w.app.baseUrl);
    url.searchParams.set('surface', `${NS}surface.${PLACE}_detail`);
    url.searchParams.set('record', recordId);
    url.searchParams.set('prices', '1');
    url.searchParams.set(
      `${NS}parameter.${PLACE}_get_legal_entity_scope`,
      COMPANY,
    );
    const headers = { cookie: 'northstar-demo-actor=manager' };
    const post = async (values: Record<string, string>) => {
      const answer = await fetch(url, {
        method: 'POST',
        redirect: 'manual',
        headers: { ...headers, origin: url.origin },
        body: new URLSearchParams(values),
      });
      return { status: answer.status, html: await answer.text() };
    };
    const page = await (await fetch(url, { headers })).text();
    const shown = await post({
      ...controls(page, 'name="priceAmount0"'),
      priceAmount0: amount,
      priceFrom: '2026-01-01',
    });
    const done = await post(controls(shown.html, 'confirmationGrant'));
    assert.equal(done.status, 303, words(done.html));
    await publishedEarlier(w);
  };
  /** What stands on its bills: by charge, the cents of each in its order. */
  const stands = async (on: Pick<Hire, 'recordId'>) => {
    const found: Record<string, number[]> = {};
    for (const { component, cents } of await f.standing(on))
      (found[component] ??= []).push(Number(cents));
    return found;
  };
  /** Pressed until nothing is due. */
  const press = async (on: Hire) => {
    await f.press(on);
    return stands(on);
  };
  return { ...f, taken, stands, press, place, placePrice };
}
/** It brings the type of invoice, and nothing else is asked of it. */
export const LOANS = {
  local: 'custom_loans',
  label: 'Loans',
  tools: 'Saws',
  schedule: 'end',
  rule: 'Loan rates',
  units: ['day'],
  prices: ['100'],
} as const;
