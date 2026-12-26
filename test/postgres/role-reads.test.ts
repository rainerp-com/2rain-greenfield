// postgres-suite: postgres-493 (estimate 270 s)
/**
 * READ-SCOPE-1 on PostgreSQL. A field the company hides from a role is gone
 * from every answer, and nothing a person of that role asks or saves tells
 * its value. A role that sees only its own jobs gets lists, counts, sums,
 * lines and totals of these alone; a link to another job tells no name, and
 * nothing can be done with another one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { NOT_VISIBLE_TO_YOU } from '../../packages/canonical-model/src/role-reads.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  field,
  hide,
  clockOnJobs,
  JOB,
  MACHINE,
  MARGIN,
  ownJobs,
  PRICE,
  relation,
  TASK,
  TECHNICIAN,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { SCOPE } from '../helpers/time-clock-world.js';
import { names, roleReadsWorld } from '../helpers/role-reads-world.js';

const WORTH = /worth_of_jobs/u;
const FIGURES = /731\.25|168\.75|"40\.5|"59\.5/u;
let shared: ReturnType<typeof shop> | undefined;
const world = () => (shared ??= shop());
async function shop() {
  const w = await roleReadsWorld(
    'role-reads',
    hide(MACHINE, PRICE),
    ownJobs,
    clockOnJobs,
  );
  const machineOf = (name: string, purchase: string, sell: string) =>
    w.made(MACHINE, {
      name,
      purchase_price: purchase,
      sell_price: sell,
      remark: 'In the yard',
    });
  const loader = await machineOf('Loader', '731.25', '900');
  const pump = await machineOf('Pump', '40.5', '100');
  const abroad = await w.made(
    MACHINE,
    { name: 'Crane', purchase_price: '12', sell_price: '30' },
    {},
    w.ana,
    w.companyB,
  );
  const job = async (name: string, value: string, worker?: string) => {
    const id = await w.made(
      JOB,
      { name, value },
      { machine: loader, ...(worker && { technician: worker }) },
    );
    await w.made(
      TASK,
      { line_number: '1', what: `Task of ${name}`, hours: value },
      { parent: id },
    );
    await w.made(VISIT, { name: `Visit to ${name}` }, { job: id });
    return id;
  };
  const mine = await job('Alpha', '10', w.ben.worker);
  const hers = await job('Bravo', '200', w.ana.worker);
  const nobodys = await job('Charlie', '3000');
  return { ...w, loader, pump, abroad, machine: loader, mine, hers, nobodys };
}

test('the field and what is worked out from it are absent and named, on the record and in every list', async () => {
  const w = await world();
  const seen = (await w.get(w.ana, MACHINE, w.loader))!;
  assert.equal(Number(seen.values[PRICE]), 731.25);
  assert.equal(Number(seen.values[MARGIN]), 168.75);

  const kept = (await w.get(w.ben, MACHINE, w.loader))!;
  assert.equal(kept.values[field(`${MACHINE}_remark`)], 'In the yard');
  assert.equal(Number(kept.values[field(`${MACHINE}_sell_price`)]), 900);
  assert.doesNotMatch(JSON.stringify(kept), FIGURES);
  assert.deepEqual(
    kept.withheldFieldIds!.filter((id) => !WORTH.test(id)).sort(),
    [MARGIN, PRICE],
  );

  const all = await w.list(w.ben, MACHINE);
  assert.deepEqual(names(all, MACHINE), ['Loader', 'Pump']);
  assert.doesNotMatch(JSON.stringify(all.records), FIGURES);
});

test('no search, sort, filter, sum or count on it answers, whatever the value', async () => {
  const w = await world();
  // The same questions work for a person who sees the field.
  assert.equal(
    (await w.list(w.ana, MACHINE, { search: '731.25' })).records.length,
    1,
  );
  assert.equal(
    (await w.list(w.ben, MACHINE, { search: '731.25' })).records.length,
    0,
  );
  const answers = async (more: Record<string, unknown>) => {
    assert.equal(await w.said(w.list(w.ana, MACHINE, more)), 'succeeded');
    return w.said(w.list(w.ben, MACHINE, more));
  };
  for (const fieldId of [PRICE, MARGIN]) {
    assert.match(
      await answers({ sort: [{ fieldId, direction: 'descending' }] }),
      /selected|authorized/u,
    );
    const [right, wrong] = [
      await answers({ fieldFilters: [{ fieldId, value: '731.250000000' }] }),
      await answers({ fieldFilters: [{ fieldId, value: '1' }] }),
    ];
    assert.notEqual(right, 'succeeded');
    assert.equal(right, wrong, 'the refusal told right from wrong');
    assert.notEqual(
      await answers({
        viewCounts: [
          {
            viewId: 'northstar.app:view.dear',
            filters: [{ fieldId, value: '731.25' }],
          },
        ],
      }),
      'succeeded',
    );
  }
});

test('saving tells nothing either, and never clears what the person was not shown', async () => {
  const w = await world();
  const guess = (value: string) =>
    w.said(
      w.act(w.ben, MACHINE, 'update', w.loader, { patch: { [PRICE]: value } }),
    );
  const right = await guess('731.25');
  assert.match(right, /denied/u);
  assert.equal(right, await guess('5'));

  const key = randomUUID();
  const saved = await w.act(
    w.ben,
    MACHINE,
    'update',
    w.loader,
    { patch: { [field(`${MACHINE}_sell_price`)]: '901' } },
    key,
  );
  assert.equal(saved.outcome, 'succeeded');
  assert.doesNotMatch(JSON.stringify(saved), /731\.25|169\.75/u);
  const after = (await w.get(w.ana, MACHINE, w.loader))!;
  assert.equal(Number(after.values[PRICE]), 731.25);
  assert.equal(Number(after.values[MARGIN]), 169.75);

  assert.match(
    await w.said(
      w.made(MACHINE, { name: 'Saw', purchase_price: '3' }, {}, w.ben),
    ),
    /denied/u,
  );
  const saw = await w.made(MACHINE, { name: 'Saw' }, {}, w.ben);
  assert.equal((await w.get(w.ana, MACHINE, saw))!.values[PRICE], null);
});

test('lists, counts and searches cover the person’s own records, and lines follow', async () => {
  const w = await world();
  const all = await w.list(w.ana, JOB);
  assert.deepEqual(names(all, JOB), ['Alpha', 'Bravo', 'Charlie']);
  const mine = await w.list(w.ben, JOB, {
    pageSize: 1,
    viewCounts: [{ viewId: 'northstar.app:view.all', filters: [] }],
  });
  const found = await w.list(w.ben, JOB, { search: 'Bravo' });
  // One answer: a page of one can hold the own record by chance, so what a
  // wrong list shows is read from its counts and the search beside it.
  assert.deepEqual(
    {
      counted: mine.listCoverage!.totalCount,
      inTheView: mine.listCoverage!.viewCounts![0]!.totalCount,
      more: mine.listCoverage!.hasMore,
      page: names(mine, JOB),
      searched: names(found, JOB),
    },
    { counted: 1, inTheView: 1, more: false, page: ['Alpha'], searched: [] },
  );

  const tasks = await w.list(w.ben, TASK);
  assert.deepEqual(
    tasks.records.map((one) => one.values[field(`${TASK}_what`)]),
    ['Task of Alpha'],
  );
  const under = (recordId: string) =>
    w.list(w.ben, TASK, {
      parentScope: { recordId, relationId: relation(`${TASK}_parent`) },
    });
  assert.equal((await under(w.mine)).records.length, 1);
  assert.equal((await under(w.hers)).records.length, 0);
});

test('another person’s record answers as one that does not exist', async () => {
  const w = await world();
  assert.ok(await w.get(w.ben, JOB, w.mine));
  assert.ok(await w.get(w.ana, JOB, w.hers));
  for (const id of [w.hers, w.nobodys, randomUUID()])
    assert.equal(await w.get(w.ben, JOB, id), null);
});

test('a link to it says that it is not visible, and no name can be searched or sorted out', async () => {
  const w = await world();
  const labels = [
    {
      relationId: relation(`${VISIT}_job`),
      queryId: `northstar.app:query.${JOB}_list`,
      fieldId: field(`${JOB}_name`),
    },
  ];
  const visits = await w.list(w.ben, VISIT, { relationLabels: labels });
  assert.equal(visits.records.length, 3);
  const told = new Map(
    visits.records.map((one) => [
      one.values[field(`${VISIT}_name`)],
      one.relationLabels![relation(`${VISIT}_job`)],
    ]),
  );
  assert.deepEqual(told.get('Visit to Alpha'), {
    label: 'Alpha',
    recordId: w.mine,
  });
  assert.deepEqual(told.get('Visit to Bravo'), {
    label: NOT_VISIBLE_TO_YOU,
    recordId: null,
  });
  // The record itself, asked for its link, tells neither name nor ID.
  const stated = async (who: typeof w.ben, name: string) =>
    (
      await w.ask(who, `${VISIT}_get`, {
        recordId: visits.records.find(
          (one) => one.values[field(`${VISIT}_name`)] === name,
        )!.recordId,
        [SCOPE(VISIT)]: COMPANY,
        relationTargets: [relation(`${VISIT}_job`)],
      })
    ).records[0]!.relationLabels![relation(`${VISIT}_job`)];
  assert.equal((await stated(w.ana, 'Visit to Bravo'))!.recordId, w.hers);
  assert.equal((await stated(w.ben, 'Visit to Alpha'))!.recordId, w.mine);
  assert.deepEqual(await stated(w.ben, 'Visit to Bravo'), {
    label: NOT_VISIBLE_TO_YOU,
    recordId: null,
  });
  const found = await w.list(w.ben, VISIT, {
    relationLabels: labels,
    search: 'Bravo',
  });
  // Its own name says Bravo; the job's name is not searched.
  assert.deepEqual(names(found, VISIT), ['Visit to Bravo']);
  const bare = await w.made(VISIT, { name: 'Unnamed' }, { job: w.hers });
  assert.ok(bare);
  assert.deepEqual(
    names(
      await w.list(w.ben, VISIT, { relationLabels: labels, search: 'Bravo' }),
      VISIT,
    ),
    ['Visit to Bravo'],
  );
  assert.deepEqual(
    names(
      await w.list(w.ana, VISIT, { relationLabels: labels, search: 'Bravo' }),
      VISIT,
    ),
    ['Unnamed', 'Visit to Bravo'],
  );
});

test('a total of the own lines is shown; one over everybody’s records is withheld whole', async () => {
  const w = await world();
  const total = (record: Awaited<ReturnType<typeof w.get>>, name: RegExp) =>
    Object.entries(record!.values).find(([id]) => name.test(id))?.[1];
  assert.equal(
    Number(total(await w.get(w.ben, JOB, w.mine), /hours_done/u)),
    10,
  );
  assert.equal(
    Number(total(await w.get(w.ana, MACHINE, w.machine), WORTH)),
    3210,
  );
  const machine = await w.get(w.ben, MACHINE, w.machine);
  assert.equal(total(machine, WORTH), undefined);
  assert.ok(machine!.withheldFieldIds!.some((id) => WORTH.test(id)));
  assert.doesNotMatch(JSON.stringify(machine), /"3210|\b10(?:\.0+)?"/u);
});

test('nothing can be done with another person’s record, by a direct call either', async () => {
  const w = await world();
  const patch = { patch: { [field(`${JOB}_name`)]: 'Taken' } };
  const refused = await w.said(w.act(w.ben, JOB, 'update', w.hers, patch));
  assert.match(refused, /denied/u);
  assert.match(
    await w.said(w.act(w.ben, JOB, 'action_finish', w.hers)),
    /denied/u,
  );
  assert.match(
    await w.said(
      w.made(
        TASK,
        { line_number: '2', what: 'Added', hours: '1' },
        { parent: w.hers },
        w.ben,
      ),
    ),
    /denied/u,
  );
  // One that does not exist is refused with the same words.
  assert.equal(
    await w.said(
      w.invokeAs(w.ben, `${JOB}_update`, {
        recordId: randomUUID(),
        expectedRevision: 1,
        ...patch,
      }),
    ),
    refused,
  );
  assert.equal(
    (
      await w.act(w.ben, JOB, 'update', w.mine, {
        patch: {
          [field(`${JOB}_name`)]: 'Alpha',
          [field(`${JOB}_estimate`)]: '4',
        },
      })
    ).outcome,
    'succeeded',
  );
  await w.made(
    TASK,
    { line_number: '2', what: 'More', hours: '1' },
    { parent: w.mine },
    w.ben,
  );
  assert.equal(
    (await w.act(w.ben, JOB, 'action_finish', w.mine)).outcome,
    'succeeded',
  );
});

test('the time clock works on the own jobs, and on no other', async () => {
  const w = await world();
  const opened = await w.clockIn(w.ben, JOB, w.mine);
  assert.equal(opened.state, 'open', JSON.stringify(opened));
  assert.equal((await w.entries('buyer', JOB, w.mine)).length, 1);
  assert.match(await w.said(w.clockIn(w.ben, JOB, w.hers)), /denied/u);
  await w.clockIn(w.ana, JOB, w.hers);
  assert.equal((await w.entries('manager', JOB, w.hers)).length, 1);
  assert.equal((await w.entries('buyer', JOB, w.hers)).length, 0);
  await w.settle();
});

test('the assistant reads and does no more than the person it works for', async () => {
  const w = await world();
  const assistantOf = (actor: 'manager' | 'buyer') =>
    new OperationsAgentSession({
      immediateEdits: firstPartyImmediateEdits(),
      runtime: w.world.runtime,
      personHeaders: { cookie: `northstar-demo-actor=${actor}` },
      companyId: COMPANY,
      businessCalendar: {
        timeZone: 'America/New_York',
        businessDayBoundary: '00:00',
      },
      autoApproveReversible: true,
      approve: async () => true,
    });
  const says = async (actor: 'manager' | 'buyer') => {
    const assistant = assistantOf(actor);
    const answers = [];
    for (const asked of [
      { queryId: `${NS}:query.${MACHINE}_list` },
      {
        queryId: `${NS}:query.${MACHINE}_get`,
        arguments: { recordId: w.loader },
      },
      { queryId: `${NS}:query.${JOB}_list` },
      { queryId: `${NS}:query.${JOB}_get`, arguments: { recordId: w.hers } },
      { queryId: `${NS}:query.${TASK}_list` },
    ])
      answers.push(JSON.stringify(await assistant.call('erp_query', asked)));
    return answers;
  };
  const owner = await says('manager');
  assert.match(owner[0]!, /731\.25/u);
  assert.match(owner[1]!, /731\.25/u);
  for (const at of [2, 3, 4]) assert.match(owner[at]!, /Bravo/u);
  const technician = await says('buyer');
  assert.match(technician[0]!, /Loader/u);
  assert.match(technician[2]!, /Alpha/u);
  assert.doesNotMatch(technician.join(), /731\.25|Bravo|Charlie/u);
  const planned = await assistantOf('buyer').call('erp_plan', {
    intents: [
      { operationId: `${NS}:operation.${JOB}_action_finish`, target: w.hers },
    ],
  });
  assert.match(JSON.stringify(planned.content), /refused/u);
  assert.doesNotMatch(JSON.stringify(planned.content), /Bravo/u);
});

test('a record made for somebody else is not read back, and a person linked to nobody sees none', async () => {
  const w = await world();
  const recordId = randomUUID();
  const made = await w.invokeAs(w.ben, `${JOB}_create`, {
    recordId,
    legalEntityId: COMPANY,
    values: { [field(`${JOB}_name`)]: 'Delta', [field(`${JOB}_value`)]: '77' },
    relations: { [relation(`${JOB}_technician`)]: w.ana.worker },
  });
  assert.equal(made.outcome, 'succeeded');
  assert.deepEqual(made.readBack!.values, {});
  assert.equal(await w.get(w.ben, JOB, recordId), null);

  await w.admin.query(
    `UPDATE platform.staff_record_links SET unlinked_at = clock_timestamp(), unlinked_by = $4
      WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND unlinked_at IS NULL`,
    [w.tenant, w.environment, w.ben.principal, w.ana.principal],
  );
  assert.equal((await w.list(w.ben, JOB)).records.length, 0);
  assert.equal(await w.get(w.ben, JOB, w.mine), null);
});
test('it follows the role, live; a second role lifts it where both are held, and nowhere else', async () => {
  const w = await world();
  const price = async (company: string = COMPANY) =>
    (await w.get(
      w.ben,
      MACHINE,
      company === COMPANY ? w.pump : w.abroad,
      company,
    ))!.values[PRICE];
  await w.roleKey(w.ben, null);
  assert.equal(Number(await price()), 40.5);
  await w.roleKey(w.ben, TECHNICIAN);
  assert.equal(await price(), undefined);

  // A technician here, and in the other company also something else.
  await w.alsoHolds(w.ben, 'foreman', w.companyB);
  assert.equal(await price(), undefined);
  assert.equal(Number(await price(w.companyB)), 12);
  const abroad = await w.list(w.ben, MACHINE, { search: '12' }, w.companyB);
  assert.equal(abroad.records.length, 1);

  // The same second role in this company as well: rights add up.
  await w.alsoHolds(w.ben, 'foreman', COMPANY);
  assert.equal(Number(await price()), 40.5);
  assert.equal(
    (
      await w.act(w.ben, MACHINE, 'update', w.pump, {
        patch: { [PRICE]: '41' },
      })
    ).outcome,
    'succeeded',
  );
  assert.equal((await w.list(w.ben, JOB)).records.length > 1, true);
});
