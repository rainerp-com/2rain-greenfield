/**
 * READ-PARTS-2-PRESS, 4: what ends something goes on by every way in, what it makes may
 * be made, and the other own company and what no company owns are not shut.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { inspect } from 'node:util';

import { COMPANY as A, NS } from '../../test/agent/agent-world.js';
import { lendingPart } from '../../test/helpers/part-press-world.js';
import {
  act,
  button,
  entity,
  followsRelease,
  generate,
  id,
  life,
  link,
  type,
} from '../../test/helpers/record-follows-fixture.js';
import { followsWorld } from '../../test/helpers/record-follows-world.js';

const B = 'd0000000-0000-4000-8000-00000000000b';
const CREATE = id('operation', 'kite_loan_create');
const BACK = act('kite_loan', 'take_back');
const CHECK = id('operation', 'kite_check_create');
const WIND = id('operation', 'wind_create');
/** What else is of the part: the check that follows by itself when a loan comes back. */
const OF: Readonly<Record<string, readonly string[]>> = {
  'the check and its button': [CHECK, generate('kite_loan', 'kite_check')],
  'the check': [CHECK],
  'nothing else': [],
};
const design = [
  { ...type('Wind', []), companyOwnership: 'tenantShared' },
  type('Kite loan', []),
  life(
    'kite_loan',
    [{ label: 'Out' }, { label: 'Back' }],
    [{ label: 'Take back', from: 'Out', to: 'Back' }],
  ),
  // What is brought back is looked at: a check follows by itself.
  type('Kite check', []),
  life(
    'kite_check',
    [{ label: 'To do' }, { label: 'Dropped' }],
    [{ label: 'Tick', from: 'To do', to: 'Dropped', cancels: true }],
  ),
  link('kite_check', 'Kite loan', 'kite_loan'),
  button('Look at it', 'kite_loan', 'kite_check'),
  {
    kind: 'declareFollower',
    entity: entity('kite_loan'),
    madeBy: generate('kite_loan', 'kite_check'),
    stages: [id('state', 'kite_loan_back')],
    callOff: [act('kite_check', 'tick')],
  },
  // Another record whose button takes a loan back along the way.
  type('Kite job', []),
  link('kite_job', 'Loan', 'kite_loan'),
  life(
    'kite_job',
    [{ label: 'Open' }, { label: 'Done' }],
    [{ label: 'Finish', from: 'Open', to: 'Done' }],
  ),
  {
    kind: 'addLinkedStep',
    entity: entity('kite_job'),
    action: 'Finish',
    link: id('relation', 'kite_job_loan'),
    operation: BACK,
  },
];
test('what ends goes on, and nobody else is shut', { timeout: 600_000 }, () =>
  followsWorld(
    async (w) => {
      const said = (done: Promise<unknown>) =>
        done.then(
          () => 'saved',
          (error: Error) =>
            (
              /“Lending”[^"\\]*?\./u.exec(inspect(error, { depth: 6 }))?.[0] ??
              error.message
            ).slice(0, 200),
        );
      await w.press(`${NS}:operation.legal_entity_create`, {
        recordId: B,
        relations: {},
        values: {
          [`${NS}:field.legal_entity_name`]: 'Harbour Kites',
          [`${NS}:field.legal_entity_code`]: 'HARBOUR',
          [`${NS}:field.legal_entity_is_default`]: false,
          [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
        },
      });
      const lend = async (company: string) => {
        const recordId = randomUUID();
        const answer = await said(
          w.press(
            CREATE,
            {
              recordId,
              legalEntityId: company,
              relations: {},
              values: { [id('field', 'kite_loan_name')]: 'Kite' },
            },
            { company },
          ),
        );
        return { recordId, answer };
      };
      const shared = () =>
        said(
          w.press(WIND, {
            recordId: randomUUID(),
            relations: {},
            values: { [id('field', 'wind_name')]: 'West' },
          }),
        );
      const parts = await lendingPart(w.admin, w.app.runtime.identity, {
        acts: [
          CREATE,
          BACK,
          WIND,
          ...OF[process.env['OF'] ?? 'the check and its button']!,
        ],
        finishes: [BACK],
      });
      assert.match(await shared(), /does not have/u, 'no company has it');
      await parts.row(A, 'begun');
      await parts.row(B, 'begun');
      const out: string[] = [];
      for (let n = 0; n < 6; n += 1) out.push((await lend(A)).recordId);
      const jobs = [];
      for (const loan of out.slice(4))
        jobs.push((await w.add('kite_job', { name: 'J' }, { loan })).recordId);
      const harbour = (await lend(B)).recordId;
      await parts.row(A, 'ending');
      const seen: Record<string, string> = {};
      seen['a new one'] = (await lend(A)).answer;
      seen['the other company'] = (await lend(B)).answer;
      for (const [k, channel] of (
        ['UI', 'AGENT', 'API', 'IMPORT'] as const
      ).entries())
        seen[`take back, ${channel}`] = await said(
          w.press(
            BACK,
            { recordId: out[k]!, expectedRevision: 1 },
            { channel },
          ),
        );
      seen['take back by the button of a job'] = await said(
        w.pressSteps('kite_job', jobs[0]!, 'finish'),
      );
      seen['of no company, one of two has it'] = await shared();
      seen['take back in the other company'] = await said(
        w.press(
          BACK,
          { recordId: harbour, expectedRevision: 1 },
          { company: B },
        ),
      );
      await parts.row(B, 'ending');
      seen['of no company, both are ending'] = await shared();
      const { rows } = await w.admin.query<{ n: string }>(
        `SELECT count(*)::text n FROM north_star_module."${w.tableOf('kite_check')}" WHERE archived_at IS NULL`,
      );
      seen['checks that followed'] = rows[0]!.n;
      console.log(`# ${JSON.stringify(seen, null, 1)}`);
      seen['a check by hand'] = await said(
        w.press(CHECK, {
          recordId: randomUUID(),
          legalEntityId: A,
          relations: {},
          values: { [id('field', 'kite_check_name')]: 'Another' },
        }),
      );
      console.log(`# a check by hand: ${seen['a check by hand']}`);
      if (process.env['OF'] !== 'nothing else')
        assert.match(seen['a check by hand']!, /is ending/u);
      assert.match(seen['a new one']!, /is ending/u);
      assert.match(seen['of no company, both are ending']!, /is ending/u);
      for (const name of [
        'the other company',
        'take back, UI',
        'take back by the button of a job',
        'of no company, one of two has it',
        'take back in the other company',
      ])
        assert.equal(seen[name], 'saved', name);
    },
    'goes-on',
    followsRelease(design as never),
  ),
);
