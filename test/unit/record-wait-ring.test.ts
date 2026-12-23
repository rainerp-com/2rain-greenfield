/**
 * FACTS-1 (review B1): a rule over many records that waits for itself is
 * refused whatever its shape, and one that can end is not. Small designs, by
 * hand; the same function is asked by Customize and by the compiler.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { mutualWaitProblem } from '../../packages/canonical-model/src/record-hold.js';

type Row = Record<string, unknown>;
type Edge = readonly [label: string, from: string, to: string, more?: Row];
type Link = readonly [id: string, from: string, to: string];

function design(
  types: Readonly<Record<string, readonly Edge[]>>,
  links: readonly Link[],
) {
  const ref = (targetId: string) => ({ targetId });
  return {
    entities: Object.keys(types).map((entityId) => ({
      entityId,
      label: entityId,
      companyOwnership: 'entityOwned',
    })),
    queries: Object.keys(types).map((of) => ({
      queryId: `${of}.get`,
      queryType: 'get',
      tier: 'q0',
      sourceEntity: ref(of),
    })),
    relations: links.map(([relationId, from, to]) => ({
      relationId,
      cardinality: 'manyToOne',
      ownership: 'reference',
      sourceEntity: ref(from),
      targetEntity: ref(to),
    })),
    stateMachines: Object.entries(types).map(([of, edges]) => ({
      machineId: `t.x:machine.${of}`,
      entity: ref(of),
      initialState: ref(edges[0]![1]),
      states: [...new Set(edges.flatMap((e) => [e[1], e[2]]))].map(
        (stateId) => ({ stateId, label: stateId }),
      ),
      transitions: edges.map(([label, from, to, more]) => ({
        transitionId: `${of}.${label}`,
        label,
        fromState: ref(from),
        toState: ref(to),
        ...more,
      })),
    })),
    operations: Object.entries(types).flatMap(([of, edges]) =>
      edges.map(([label]) => ({
        operationId: `${of}.${label}`,
        effect: { transition: ref(`${of}.${label}`) },
      })),
    ),
  };
}
const waits = (
  kind: 'linkedIn' | 'linkedHereIn',
  relationId: string,
  stateIds: readonly string[],
  otherwise = 'refuse',
) => ({ conditions: [{ kind, relationId, stateIds, otherwise }] });
const every = (relationId: string, ...stateIds: string[]) =>
  waits('linkedHereIn', relationId, stateIds);
const linked = (relationId: string, ...stateIds: string[]) =>
  waits('linkedIn', relationId, stateIds);
const does = (relationId: string, operationId: string) => ({
  linkedSteps: [{ operationKind: 'move', relationId, operationId }],
});
const problem = (...of: Parameters<typeof design>) =>
  mutualWaitProblem(design(...of))?.rule ?? null;

const ofJob: Link = ['of', 'Visit', 'Job'];
const job = (more: Row): readonly Edge[] => [['Close', 'Open', 'Closed', more]];

test('the last of many that would do what waits for them all is refused', () => {
  const finish: Edge = [
    'Finish',
    'Planned',
    'Finished',
    does('of', 'Job.Close'),
  ];
  const said =
    '“Finish” on Visit also does “Close” on the linked Job, and “Close” on Job waits until every Visit record that links to it is Finished. With two open Visit records, neither could ever do “Finish”. Leave the linked step off and do “Close” by hand, or let the rule only warn.';
  assert.equal(
    problem({ Visit: [finish], Job: job(every('of', 'Finished')) }, [ofJob]),
    said,
  );
  // One that is cancelled lets the other go, but never both be finished.
  assert.match(
    problem(
      {
        Visit: [
          finish,
          ['Cancel', 'Planned', 'Cancelled', { meaning: 'cancels' }],
        ],
        Job: job(every('of', 'Finished', 'Cancelled')),
      },
      [ofJob],
    ) ?? 'accepted',
    /With two open Visit records, neither could ever do “Finish”/u,
  );
  // Nor does the step help when its own stage is not one that is waited for.
  assert.match(
    problem(
      {
        Visit: [finish, ['File', 'Finished', 'Filed']],
        Job: job(every('of', 'Filed')),
      },
      [ofJob],
    ) ?? 'accepted',
    /neither could ever do/u,
  );
  // A warning, and an action beside it that finishes one without the step.
  assert.equal(
    problem(
      {
        Visit: [finish],
        Job: job(waits('linkedHereIn', 'of', ['Finished'], 'warn')),
      },
      [ofJob],
    ),
    null,
  );
  assert.equal(
    problem(
      {
        Visit: [
          ['Done', 'Planned', 'Finished'],
          ['Finish last', 'Planned', 'Finished', does('of', 'Job.Close')],
        ],
        Job: job(every('of', 'Finished')),
      },
      [ofJob],
    ),
    null,
  );
  // The step does something else on the job.
  assert.equal(
    problem(
      {
        Visit: [['Finish', 'Planned', 'Finished', does('of', 'Job.Begin')]],
        Job: [
          ['Begin', 'New', 'Open'],
          ['Close', 'Open', 'Closed', every('of', 'Finished')],
        ],
      },
      [ofJob],
    ),
    null,
  );
});

test('a whole and its parts that wait for each other are refused; one direction alone is not', () => {
  const partOf: Link = ['partOf', 'Work', 'Work'];
  const work = (more: Row): Readonly<Record<string, readonly Edge[]>> => ({
    Work: [
      ['Start', 'New', 'Open'],
      ['Close', 'Open', 'Closed', more],
    ],
  });
  const both = {
    conditions: [
      ...linked('partOf', 'Closed').conditions,
      ...every('partOf', 'Closed').conditions,
    ],
  };
  assert.equal(
    problem(work(both), [partOf]),
    '“Close” on Work waits until the linked Work is Closed. “Close” on Work waits until every Work record that links to it is Closed. Neither could ever be done. Let one of these rules only warn, or take one of them off.',
  );
  assert.equal(problem(work(linked('partOf', 'Closed')), [partOf]), null);
  assert.equal(problem(work(every('partOf', 'Closed')), [partOf]), null);
  // The part waits only for the whole to be under way.
  assert.equal(
    problem(
      work({
        conditions: [
          ...linked('partOf', 'Open', 'Closed').conditions,
          ...every('partOf', 'Closed').conditions,
        ],
      }),
      [partOf],
    ),
    null,
  );
  // A step to the whole is the first shape, on one type.
  assert.match(
    problem(
      work({ ...every('partOf', 'Closed'), ...does('partOf', 'Work.Close') }),
      [partOf],
    ) ?? 'accepted',
    /With two open Work records, neither could ever do “Close”/u,
  );
});

test('a chain over three types with one link of many is refused by the same walk', () => {
  const links: Link[] = [
    ofJob,
    ['paidBy', 'Visit', 'Bill'],
    ['for', 'Bill', 'Job'],
  ];
  const three = (visit: Row, bill: Row, close: Row = every('of', 'Finished')) =>
    problem(
      {
        Visit: [['Finish', 'Planned', 'Finished', visit]],
        Bill: [['Pay', 'Sent', 'Paid', bill]],
        Job: job(close),
      },
      links,
    );
  assert.equal(
    three(linked('paidBy', 'Paid'), linked('for', 'Closed')),
    '“Finish” on Visit waits until the linked Bill is Paid. “Pay” on Bill waits until the linked Job is Closed. “Close” on Job waits until every Visit record that links to it is Finished. None of them could ever be done. Let one of these rules only warn, or take one of them off.',
    'three records that wait for each other were accepted',
  );
  // The same ring closed by a step.
  assert.match(
    three(linked('paidBy', 'Paid'), does('for', 'Job.Close')) ?? 'accepted',
    /“Pay” on Bill also does “Close” on the linked Job, and “Close” on Job waits until every Visit/u,
  );
  // Without the last rule, or with a warning, it can end.
  assert.equal(three(linked('paidBy', 'Paid'), {}), null);
  assert.equal(three({}, linked('for', 'Closed')), null);
  assert.equal(
    three(
      linked('paidBy', 'Paid'),
      linked('for', 'Closed'),
      waits('linkedHereIn', 'of', ['Finished'], 'warn'),
    ),
    null,
  );
  // Only the older rule, one record each: as before, it is not refused here.
  assert.equal(
    problem(
      {
        Visit: [['Finish', 'Planned', 'Finished', linked('paidBy', 'Paid')]],
        Bill: [['Pay', 'Sent', 'Paid', linked('for', 'Closed')]],
        Job: job(linked('last', 'Finished')),
      },
      [...links.slice(1), ['last', 'Job', 'Visit']],
    ),
    null,
  );
});

test('two links to one type name two records, and a dead end of the owner’s is not a ring', () => {
  // The visit waits for the job BEFORE it, not for its own.
  assert.equal(
    problem(
      {
        Visit: [['Finish', 'Planned', 'Finished', linked('after', 'Closed')]],
        Job: job(every('of', 'Finished')),
      },
      [ofJob, ['after', 'Visit', 'Job']],
    ),
    null,
  );
  // Its own job, by the link the rule looks at.
  assert.match(
    problem(
      {
        Visit: [['Finish', 'Planned', 'Finished', linked('of', 'Closed')]],
        Job: job(every('of', 'Finished')),
      },
      [ofJob],
    ) ?? 'accepted',
    /Neither could ever be done/u,
  );
  // Nothing leads to "Checked".
  assert.equal(
    problem(
      {
        Visit: [
          ['Finish', 'Planned', 'Finished', does('of', 'Job.Close')],
          ['Recheck', 'Checked', 'Finished'],
        ],
        Job: job(every('of', 'Checked')),
      },
      [ofJob],
    ),
    null,
  );
});
