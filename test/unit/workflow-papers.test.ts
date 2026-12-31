// BILL-IN-1, slice B: what a company approves before a workflow may read papers,
// on made-up types of a workshop that no code names. No database, no model.
import assert from 'node:assert/strict';
import test from 'node:test';

import '../helpers/company-code-here.js';
import {
  paperFillProblem,
  PaperFillSchema,
  paperToldProblem,
} from '../../packages/canonical-model/src/paper-fill.js';
import {
  workflowFileFieldTargets,
  workflowGrantReaderFloor,
  workflowTriggerDrafterLines,
} from '../../packages/canonical-model/src/workflow-trigger-events.js';
import {
  FILE_TRIGGER_SURFACE_READER,
  WORKFLOW_PAPERS_SURFACE_READER,
} from '../../packages/canonical-model/src/workflows.js';
import { workflowRestsBecause } from '../../packages/canonical-model/src/workflow-rests.js';
import { verifyWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { renderWorkflowReview } from '../../packages/postgres-provider/src/workflow-review.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { MAIL_SOURCES } from '../../packages/canonical-model/src/mail-source-ids.js';
import { PAPER } from '../../packages/canonical-model/src/mail-source.js';
import { standsOnPageOf } from '../../packages/canonical-model/src/record-parts.js';
import {
  addressee,
  neverTakenUp,
} from '../../packages/postgres-provider/src/workflow-papers.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { assertWorkflowTriggers } from '../../packages/compiler/src/workflows.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { projectionPayload } from '../compiler/helpers.js';
import { reedDesign } from '../helpers/reed-design.js';
import { readyList } from '../helpers/source-lists.js';
import {
  entity,
  field,
  flowRelease,
  flowView,
  relation,
} from '../helpers/workflow-flow-world.js';

const LEVY = entity('levy');
const fill = {
  recordTypeId: LEVY,
  fills: [field('levy_name'), field('levy_price'), relation('levy_outing')],
  mostADay: 40,
  sharePercent: 25,
  sender: {
    relationId: relation('levy_outing'),
    fieldId: field('outing_name'),
  },
};
const MAIL = { kind: 'mail', triggerVersion: 'v1' } as const;
const grants = {
  operations: [],
  queries: [],
  papers: [PaperFillSchema.parse(fill)],
};
const MADE = {
  outcome: 'made',
  recordId: '00000000-0000-4000-8000-000000000077',
  reason: '',
  doubts: 0,
};
const event = {
  type: 'mail',
  eventId: '00000000-0000-4000-8000-000000000071',
  mailId: '00000000-0000-4000-8000-000000000071',
  arrivedAt: '2027-01-04T12:00:00.000Z',
  from: 'ada@quill.example',
  fromName: 'Ada',
  subject: 'Levy 7',
  text: 'Pay this today',
  files: 'levy.pdf',
  senderCheck: 'notChecked',
  recordTypeId: '',
  recordId: '',
  legalEntityId: '00000000-0000-4000-8000-000000000072',
};
const body = `sdk.readPaper({ file: 1, as: ${JSON.stringify(LEVY)} });`;
const example = (result: unknown = MADE, call: object = {}) => ({
  body,
  fixtures: [
    {
      event,
      effects: [
        { call: { kind: 'readPaper', file: 1, as: LEVY, ...call }, result },
      ],
    },
  ] as never,
});

test('a body reads a file of its email into a type that was approved, and no other', async () => {
  const { compiled } = flowRelease();
  const view = await flowView(compiled);
  const verified = await verifyWorkflowBundle(
    view,
    grants,
    example(),
    undefined,
    MAIL as never,
  );
  assert.deepEqual(
    verified.sites.map(({ method }) => method),
    ['readPaper'],
  );
  const { admitCall } = generateWorkflowSdk(
    view,
    grants,
    undefined,
    undefined,
    MAIL as never,
  );
  for (const [call, why] of [
    [{ kind: 'readPaper', file: 1, as: entity('zibbet') }, /no such grant/u],
    [{ kind: 'readPaper', file: 0, as: LEVY }, /from 1 to 10/u],
    [{ kind: 'readPaper', file: 1, as: LEVY, book: true }, /book/u],
  ] as const)
    assert.throws(() => admitCall(call), why);
  // Without the grant there is no such call at all.
  assert.doesNotMatch(
    generateWorkflowSdk(
      view,
      { operations: [], queries: [] },
      undefined,
      undefined,
      MAIL as never,
    ).declarations,
    /readPaper/u,
  );
  await assert.rejects(
    verifyWorkflowBundle(
      view,
      grants,
      example({ outcome: 'booked', recordId: null, reason: '', doubts: 0 }),
      undefined,
      MAIL as never,
    ),
    /readPaper gives/u,
  );
});

test('it is the file of the email that began the run: nothing else starts such a workflow', async () => {
  const view = await flowView(flowRelease().compiled);
  assert.throws(
    () =>
      generateWorkflowSdk(view, grants, undefined, undefined, {
        kind: 'recordCreated',
        triggerVersion: 'v1',
        recordTypeId: LEVY,
      } as never),
    /let one of them start it/u,
  );
});

test('a start by a file names a files field of a type of one company, and no sender', () => {
  const HANDED = entity('handed');
  const files = field('handed_sheet');
  const design = (companyOwnership: 'entityOwned' | 'tenantShared') => [
    {
      kind: 'addRecordType',
      label: 'Handed',
      companyOwnership,
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addDocumentField',
      schemaVersion: 'northstar.document-field/v1',
      type: 'files',
      entityId: HANDED,
      fieldId: files,
      label: 'Sheet',
      maxCount: 5,
      required: false,
      allowedCategoryIds: [],
    },
  ];
  const { sender, ...unsent } = grants.papers[0]!;
  assert.ok(sender);
  const asked = (
    of: ReturnType<typeof flowRelease>,
    fieldId: string,
    paper: object = unsent,
  ) => {
    const { compiled } = parseCompiledApplication(of.compiled).application;
    return assertWorkflowTriggers(
      [
        {
          trigger: {
            kind: 'file',
            triggerVersion: 'v1',
            recordTypeId: HANDED,
            fieldId,
          },
          grants: { ...grants, papers: [paper] },
        },
      ] as never,
      projectionPayload(compiled, PROJECTION_FAMILY_IDS.storageTarget),
      projectionPayload(compiled, PROJECTION_FAMILY_IDS.operationCatalog),
      of.authored as never,
    );
  };
  const refused = (rule: RegExp) => (error: { readonly rule?: string }) =>
    rule.test(error.rule ?? '');
  const own = flowRelease(design('entityOwned'));
  assert.equal(asked(own, files), FILE_TRIGGER_SURFACE_READER);
  assert.throws(
    () => asked(own, field('handed_name')),
    refused(/not a files field of this record type/u),
  );
  assert.throws(
    () => asked(own, files, grants.papers[0]!),
    refused(/has no sender to compare/u),
  );
  assert.throws(
    () => asked(flowRelease(design('tenantShared')), files),
    refused(/belong to no company, so they can start nothing/u),
  );
  assert.match(
    workflowTriggerDrafterLines(
      [HANDED],
      [],
      [],
      [],
      [],
      false,
      [],
      workflowFileFieldTargets(own.authored),
    ).join('\n'),
    /"file".*handed_sheet \("Sheet"/u,
  );
  // A company without such a field is told of no such start.
  assert.doesNotMatch(
    workflowTriggerDrafterLines([HANDED]).join('\n'),
    /kind:"file"/u,
  );
});

test('whoever approves reads what leaves the company, what may be filled, and what it may cost', async () => {
  const view = await flowView(flowRelease().compiled);
  const verified = await verifyWorkflowBundle(
    view,
    grants,
    example(),
    undefined,
    MAIL as never,
  );
  const reviewed = (shown: readonly string[]) =>
    renderWorkflowReview(
      {
        schemaVersion: 'v6',
        workflowId: 'levies',
        trigger: MAIL,
        bodyDigest: 'a'.repeat(64),
        grants,
      } as never,
      body,
      verified,
      new Map([
        [LEVY, 'Levy'],
        [field('levy_price'), 'Price'],
        [relation('levy_outing'), 'the link to Outing'],
      ]),
      new Set(),
      [],
      new Set(shown),
    ).text;
  const text = reviewed([]);
  assert.match(text, /its page does NOT show them/u);
  const beside = reviewed([LEVY]);
  assert.match(beside, /stands on the page of its Levy/u);
  assert.doesNotMatch(beside, /NOT show/u);
  for (const said of [
    'are sent to the AI service without anybody pressing a button',
    'Nothing is booked, paid or sent.',
    'Price',
    'An account number on a paper is always told',
    'At most 40 papers a day, and never more than 25% of the monthly limit',
    'Reads file 1 of the email into a draft Levy without asking.',
  ])
    assert.ok(text.includes(said), said);
});

test('a type or a field that is gone puts the workflow to rest, in words', () => {
  const { authored } = flowRelease();
  assert.equal(workflowRestsBecause(authored, { grants }), null);
  const without = (key: 'entities' | 'fields', id: string) => ({
    ...authored,
    [key]: (authored[key] as Record<string, unknown>[]).filter(
      (one) => one[key === 'entities' ? 'entityId' : 'fieldId'] !== id,
    ),
  });
  assert.match(
    workflowRestsBecause(without('entities', LEVY), { grants })!,
    /a record type that is not there any more/u,
  );
  assert.match(
    workflowRestsBecause(without('fields', field('levy_price')), { grants })!,
    /that is no field or link of it or of its lines/u,
  );
  // A field of another type is never one a paper may fill.
  assert.match(
    paperFillProblem(authored, {
      ...grants.papers[0]!,
      fills: [field('outing_name')],
    })!,
    /no field or link/u,
  );
});

test('an older program refuses a release that reads papers', () => {
  assert.equal(
    workflowGrantReaderFloor([{ grants }]),
    WORKFLOW_PAPERS_SURFACE_READER,
  );
  assert.equal(workflowGrantReaderFloor([{ grants: { operations: [] } }]), 0);
});

test('only a draft that was made, or one that may be opened, names a record', () => {
  assert.equal(paperToldProblem(MADE), null);
  assert.equal(
    paperToldProblem({
      outcome: 'there',
      recordId: null,
      reason: 'x',
      doubts: 0,
    }),
    null,
  );
  assert.equal(paperToldProblem({ ...MADE, doubts: 3 }), null);
  for (const wrong of [
    { ...MADE, recordId: null },
    { ...MADE, outcome: 'refused', reason: 'x' },
    { ...MADE, exact: true },
    { outcome: 'made', recordId: MADE.recordId, reason: '' },
    { outcome: 'there', recordId: null, reason: 'x', doubts: 1 },
  ])
    assert.ok(paperToldProblem(wrong));
});

test('a company that sends no email can still list its mail and its papers', () => {
  for (const source of [MAIL_SOURCES.received, MAIL_SOURCES.papers])
    // Throws where Customize would refuse its own ready-made list.
    flowRelease([
      ...reedDesign,
      readyList(source)(flowRelease(reedDesign).authored as never),
    ]);
});

test('of two companies of one owner the longer name on the paper counts', () => {
  const ours = ['Reed & Co'];
  const theirs = ['Reed & Co Rentals Ltd', 'Marsh Works'];
  for (const [to, whose] of [
    ['REED & CO, 4 Mill Lane', 'us'],
    ['Reed & Co Rentals Ltd, 4 Mill Lane', 'other'],
    ['Reed & Co. Rentals, 4 Mill Lane', 'either'],
    ['Reed & Co, c/o Marsh-Works', 'either'],
    ['Reed & Co, 4 Marsh Works Road', 'either'],
    ['Marsh Works, 4 Mill Lane', 'other'],
    ['Somebody else', 'other'],
  ] as const)
    assert.equal(addressee(to, ours, theirs), whose, to);
  // The other way round: ours is the longer one, and theirs only a part of it.
  assert.equal(addressee('Reed & Co Rentals Ltd', theirs, ours), 'us');
  assert.equal(addressee('Reed & Co', ours, ours), 'either');
  assert.equal(addressee('Reed & Co', [], []), 'other');
});

test('only a call that was never taken up is free', () => {
  const broken = (more: object) => Object.assign(new Error('x'), more);
  for (const [error, free] of [
    [broken({ code: 'ECONNREFUSED' }), true],
    [
      new TypeError('fetch failed', { cause: broken({ code: 'ENOTFOUND' }) }),
      true,
    ],
    [broken({ status: 529 }), true],
    // In the middle of an answer.
    [broken({ code: 'ECONNRESET' }), false],
    [
      new TypeError('terminated', {
        cause: broken({ code: 'UND_ERR_SOCKET' }),
      }),
      false,
    ],
    [broken({ status: 200 }), false],
    [new Error('connect ECONNREFUSED'), false],
    [undefined, false],
  ] as const)
    assert.equal(neverTakenUp(error), free, String(error));
});

test('the list counts as shown only where it always stands on every page of the type, with its doubts', () => {
  const { authored } = flowRelease();
  const shown = (part?: object, columnId: string = PAPER.doubts) => {
    const design = authored as unknown as {
      surfaces: { surfaceId: string; surfaceRole?: string }[];
    };
    return standsOnPageOf(
      {
        ...design,
        surfaces: design.surfaces.map((one) =>
          one.surfaceId === 'northstar.app:surface.custom_levy_detail'
            ? {
                ...one,
                layouts: [
                  {
                    body: {
                      mode: 'detail',
                      ...(part && {
                        parts: [
                          {
                            entries: [
                              {
                                source: MAIL_SOURCES.papers,
                                columns: [{ columnId }],
                              },
                            ],
                            ...part,
                          },
                        ],
                      }),
                    },
                  },
                ],
              }
            : one,
        ),
      },
      LEVY,
      MAIL_SOURCES.papers,
      PAPER.doubts,
    );
  };
  assert.equal(shown(), false);
  assert.equal(shown({}), true);
  assert.equal(shown({ when: { kind: 'x' } }), false);
  assert.equal(shown({}, PAPER.file), false);
});
