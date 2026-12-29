// postgres-suite: postgres-862 (estimate 90 s)
/**
 * BOOKS-ASK-1: 30 questions to the assistant, each with an answer written before
 * the program ran, to the cent. The company, its jobs ("units"), shops and
 * kettles are types the test makes. The model is scripted: it asks what a model
 * would ask and repeats figures out of the answer; it never adds anything up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  OperationsAgentSession,
  runOperationsAgent,
  scriptedModel,
  SpendMeter,
} from '../../packages/operations-agent/src/index.js';
import { UNIT_LINK } from '../helpers/ledger-cost-object-fixture.js';
import {
  KETTLES,
  kettle,
  withKettles,
  withReports,
} from '../helpers/books-ask-design.js';
import {
  BILL_SHOP,
  JOURNAL_LINE_SHOP,
  LINE_SHOP,
  withResultMarks,
  type MarksWorld,
} from '../helpers/result-marks-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';

type Bag = Record<string, any>;
const LINES = 'northstar.ledger:source.posted_lines';
const BALANCES = 'northstar.ledger:source.account_balances';
const NS = 'northstar.app';

/** A session as the person of the page, and its one way to read. */
function person(w: MarksWorld, company: string, actor = 'manager') {
  const session = new OperationsAgentSession({
    runtime: w.app,
    personHeaders: { cookie: `northstar-demo-actor=${actor}` },
    companyId: company,
    approve: () => Promise.resolve(false),
    immediateEdits: [],
  });
  const query = async (
    queryId: string,
    asked: Bag = {},
    more: Bag = {},
  ): Promise<Bag> => {
    const { content, isError } = await session.call('erp_query', {
      queryId,
      arguments: asked,
      ...more,
    });
    assert.equal(isError, false, JSON.stringify(content));
    return content as Bag;
  };
  return { session, query };
}

/** The months of a small company, written into its books. */
async function fill(w: MarksWorld) {
  const company = await w.company();
  for (const [code, kind, label] of [
    ['1010', 'cash', 'Bank'],
    ['4000', 'revenue', 'Sales'],
    ['5000', 'cost_of_sales', 'Steel'],
    ['5100', 'cost_of_sales', 'Paint'],
  ])
    await w.pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$6)',
      [...w.scope, company, code, `northstar.ledger:role.${kind!}`, label],
    );
  const [weir, moss, cairn] = [
    await w.job(company, 'Weir'),
    await w.job(company, 'Moss'),
    await w.job(company, 'Cairn'),
  ];
  const [north, south] = [
    await w.shop(company, 'North'),
    await w.shop(company, 'South'),
  ];
  const of = (job?: string, shop?: string) => ({
    ...(job && { [UNIT_LINK]: job }),
    ...(shop && { [JOURNAL_LINE_SHOP]: shop }),
  });
  const book = async (
    day: string,
    lines: Parameters<MarksWorld['journal']>[1],
  ) =>
    (
      await w.journal(
        company,
        lines,
        {},
        {
          date: day
        },
      )
    ).post();
  await book('2025-04-10', [
    ['5000', 'debit', '1200', of(weir, north)],
    ['5000', 'debit', '300', of(moss, south)],
    ['1010', 'credit', '1500'],
  ]);
  await book('2025-04-20', [
    ['1010', 'debit', '5000'],
    ['4000', 'credit', '5000', of(undefined, north)],
  ]);
  await book('2025-05-06', [
    ['5000', 'debit', '2950.5', of(weir, north)],
    ['1010', 'credit', '2950.5'],
  ]);
  await book('2025-05-14', [
    ['5000', 'debit', '410.25', of(moss, south)],
    ['1010', 'credit', '410.25'],
  ]);
  await book('2025-05-21', [
    ['5000', 'debit', '99.99'],
    ['1010', 'credit', '99.99'],
  ]);
  await book('2025-05-28', [
    ['1010', 'debit', '7250'],
    ['4000', 'credit', '4250', of(undefined, north)],
    ['4000', 'credit', '3000', of(undefined, south)],
  ]);
  await book('2025-05-30', [
    ['5100', 'debit', '75.1', of(cairn)],
    ['1010', 'credit', '75.1'],
  ]);
  const bill = await w.document(
    'fee_note',
    company,
    '2025-05-15',
    [{ amount: '640', job: weir, links: { [LINE_SHOP]: north } }],
    undefined,
    undefined,
    { [BILL_SHOP]: north },
  );
  await bill.issue('640');
  for (const [name, metal, day, price] of [
    ['Kettle 1', 'copper', '2025-04-03', '120.1'],
    ['Kettle 2', 'copper', '2025-05-09', '210.2'],
    ['Kettle 3', 'tin', '2025-05-19', '80.05'],
    ['Kettle 4', 'tin', '2025-05-20', null],
  ] as const) {
    const made = await w.world.invoke('custom_kettle_create', {
      recordId: randomUUID(),
      legalEntityId: company,
      values: {
        [kettle('name')]: name,
        [kettle('metal')]: `${NS}:option.custom_kettle_metal_${metal}`,
        [kettle('sold_on')]: day,
        ...(price && { [kettle('price')]: price }),
      },
      relations: {},
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  }
  return { company, weir, moss, north, bill: bill.recordId };
}

const MAY = { from: '2025-05', through: '2025-05' };
const APRIL = { from: '2025-04', through: '2025-04' };
const STEEL = [{ fieldId: 'account', is: 'holds', value: 'steel' }];
const row = (answer: Bag, name: string): Bag => {
  const found = (answer.rows as Bag[]).find((one) =>
    typeof one.row === 'string'
      ? one.row === name
      : Object.values(one.row as Bag).join(' / ') === name,
  );
  assert.ok(found, `no row ${name} in ${JSON.stringify(answer)}`);
  return found;
};
const shown = (figure: unknown): string =>
  typeof figure === 'string' ? figure : (figure as Bag).value;

interface Question {
  readonly ask: string;
  /** What the model asks the tool: each may read the answers before it. */
  readonly calls: readonly (
    | readonly [string, Bag, Bag?]
    | ((before: readonly Bag[]) => readonly [string, Bag, Bag?])
  )[];
  readonly says: (answers: readonly Bag[]) => string;
  readonly answer: string;
}

function questions(report: string, kettles: string): readonly Question[] {
  return [
    {
      ask: 'What did steel cost in May?',
      calls: [[LINES, { ...MAY, conditions: STEEL, figures: ['net'] }]],
      says: ([a]) => shown(a!.rows[0].figures['Debit less credit']),
      answer: '3460.74 CAD',
    },
    {
      ask: 'And in April?',
      calls: [[LINES, { ...APRIL, conditions: STEEL, figures: ['net'] }]],
      says: ([a]) => shown(a!.rows[0].figures['Debit less credit']),
      answer: '1500.00 CAD',
    },
    {
      ask: 'How much more was that?',
      calls: [
        [
          LINES,
          { ...MAY, compare: 'before', conditions: STEEL, figures: ['net'] },
        ],
      ],
      says: ([a]) => a!.rows[0].figures['Debit less credit'].change,
      answer: '1960.74 CAD',
    },
    {
      ask: 'Why was steel higher in May?',
      calls: [
        [report, { ...MAY, compare: 'before' }],
        [report, { ...MAY, compare: 'before', line: 'Steel', by: ['job'] }],
      ],
      says: ([whole, parts]) =>
        [
          `Steel ${row(whole!, 'Steel').figures.Amount.before} to ${row(whole!, 'Steel').figures.Amount.value}`,
          ...(parts!.rows as Bag[]).map(
            (one) =>
              `${one.row} ${one.figures.Amount.change} (${one.figures.Amount.share})`,
          ),
          `together ${parts!.whole.figures.Amount.change}, as the report: ${String(parts!.partsMakeTheLineOfTheReport)}`,
        ].join('; '),
      answer:
        'Steel 1500.00 CAD to 3460.74 CAD; Weir 1750.50 CAD (89.3 %); Moss 110.25 CAD (5.6 %); Not given 99.99 CAD (5.1 %); together 1960.74 CAD, as the report: true',
    },
    {
      ask: 'Which entries are behind the largest of them?',
      calls: [
        [report, { ...MAY, compare: 'before', line: 'Steel', by: ['job'] }],
        ([parts]) => [
          parts!.behindARow.queryId,
          {
            ...parts!.behindARow.arguments,
            conditions: parts!.rows[0].is.conditions,
          },
        ],
      ],
      says: ([, a]) =>
        (a!.rows as Bag[])
          .map(
            (one) =>
              `entry of ${one.Day}: ${one['Debit less credit']}, ${one.Job}`,
          )
          .join('; ') + `; ${String(a!.whole.rows)} row`,
      answer: 'entry of 2025-05-06: 2950.50 CAD, Weir; 1 row',
    },
    {
      ask: 'What were our sales in May?',
      calls: [[report, MAY]],
      says: ([a]) => shown(row(a!, 'Sales').figures.Amount),
      answer: '7250.00 CAD',
    },
    {
      ask: 'What did we earn in May, after costs?',
      calls: [[report, MAY]],
      says: ([a]) => shown(row(a!, 'Result').figures.Amount),
      // 7,250.00 less steel 3,460.74 and other costs 640.00; paint is on no line.
      answer: '3149.26 CAD',
    },
    {
      ask: 'What is not on any line of that report?',
      calls: [[report, MAY]],
      says: ([a]) => shown(row(a!, 'Not on a line').figures.Amount),
      answer: '75.10 CAD',
    },
    {
      ask: 'And what is that made of?',
      calls: [
        [report, MAY],
        ([a]) => [
          report,
          { ...MAY, ...row(a!, 'Not on a line').is, by: ['account', 'job'] },
        ],
      ],
      says: ([, a]) =>
        `${Object.values(a!.rows[0].row as Bag).join(', ')}: ${shown(a!.rows[0].figures.Amount)}`,
      answer: '5100 Paint, Cairn: 75.10 CAD',
    },
    {
      ask: 'Sales by shop in May?',
      calls: [
        [
          LINES,
          {
            ...MAY,
            by: ['Shop'],
            figures: ['credit'],
            conditions: [
              { fieldId: 'account', is: 'equal', value: '4000 Sales' },
            ],
          },
        ],
      ],
      says: ([a]) =>
        (a!.rows as Bag[])
          .map(
            (one) =>
              `${one.row} ${shown(one.figures.Credit)} ${one.figures.Credit.share}`,
          )
          .join('; '),
      answer: 'North 4250.00 CAD 58.6 %; South 3000.00 CAD 41.4 %',
    },
    {
      ask: 'What did the job Weir cost up to the end of May?',
      calls: [
        [
          LINES,
          {
            from: '2025-01',
            through: '2025-05',
            figures: ['net'],
            conditions: [{ fieldId: 'job', is: 'equal', value: 'Weir' }],
          },
        ],
      ],
      says: ([a]) => shown(a!.rows[0].figures['Debit less credit']),
      answer: '4790.50 CAD',
    },
    {
      ask: 'On which accounts?',
      calls: [
        [
          LINES,
          {
            from: '2025-01',
            through: '2025-05',
            by: ['account'],
            figures: ['net'],
            conditions: [{ fieldId: 'job', is: 'equal', value: 'Weir' }],
          },
        ],
      ],
      says: ([a]) =>
        (a!.rows as Bag[])
          .map((one) => `${one.row} ${shown(one.figures['Debit less credit'])}`)
          .join('; '),
      answer: '5000 Steel 4150.50 CAD; 6000 expense 640.00 CAD',
    },
    {
      ask: 'What stood on the bank at the end of May?',
      calls: [
        [
          BALANCES,
          {
            through: '2025-05-31',
            figures: ['net'],
            conditions: [
              { fieldId: 'account_number', is: 'equal', value: '1010' },
            ],
          },
        ],
      ],
      says: ([a]) => shown(a!.rows[0].figures['Debit less credit']),
      // 5,000.00 - 1,500.00 + 7,250.00 - 2,950.50 - 410.25 - 99.99 - 75.10
      answer: '7214.16 CAD',
    },
    {
      ask: 'And at the end of April?',
      calls: [
        [
          BALANCES,
          {
            through: '2025-04-30',
            figures: ['net'],
            conditions: [
              { fieldId: 'account_number', is: 'equal', value: '1010' },
            ],
          },
        ],
      ],
      says: ([a]) => shown(a!.rows[0].figures['Debit less credit']),
      answer: '3500.00 CAD',
    },
    {
      ask: 'How much money came into the bank in May, and how much went out?',
      calls: [
        [
          LINES,
          {
            ...MAY,
            figures: [
              { column: 'net', show: 'in' },
              { column: 'net', show: 'out' },
            ],
            conditions: [
              { fieldId: 'account_kind', is: 'equal', value: 'Cash and bank' },
            ],
          },
        ],
      ],
      says: ([a]) =>
        Object.values(a!.rows[0].figures as Bag)
          .map(shown)
          .join(' in, ') + ' out',
      answer: '7250.00 CAD in, 3535.84 CAD out',
    },
    {
      ask: 'What do we owe suppliers?',
      calls: [
        [
          BALANCES,
          {
            through: '2025-05-31',
            figures: ['credit'],
            conditions: [
              { fieldId: 'account_kind', is: 'equal', value: 'payable' },
            ],
          },
        ],
      ],
      says: ([a]) => shown(a!.rows[0].figures.Credit),
      answer: '640.00 CAD',
    },
    {
      ask: 'From which paper does that come?',
      calls: [
        [
          LINES,
          {
            ...MAY,
            rows: true,
            conditions: [
              { fieldId: 'account_kind', is: 'equal', value: 'payable' },
            ],
          },
        ],
      ],
      says: ([a]) =>
        `${a!.rows[0]['What it came from']} ${a!.rows[0].Record}, ${a!.rows[0].opens.type}`,
      answer: 'Fee note Paper, custom_fee_note',
    },
    {
      ask: 'Which month had the higher steel cost this spring?',
      calls: [
        [
          LINES,
          {
            from: '2025-04',
            through: '2025-05',
            by: [{ column: 'day', per: 'month' }],
            figures: ['net'],
            conditions: STEEL,
          },
        ],
      ],
      says: ([a]) =>
        (a!.rows as Bag[])
          .map(
            (one) => `${one.row}: ${shown(one.figures['Debit less credit'])}`,
          )
          .join('; '),
      answer: '2025-04: 1500.00 CAD; 2025-05: 3460.74 CAD',
    },
    {
      ask: 'How many lines did we book in May?',
      calls: [[LINES, { ...MAY, figures: ['rows'] }]],
      says: ([a]) => shown(a!.rows[0].figures['How many']),
      answer: '13',
    },
    {
      ask: 'What is the largest single cost of steel this year?',
      calls: [
        [
          LINES,
          {
            from: '2025',
            through: '2025',
            rows: true,
            figures: ['debit'],
            conditions: STEEL,
          },
          { limit: 1 },
        ],
      ],
      says: ([a]) =>
        `${a!.rows[0].Debit} on ${a!.rows[0].Day}; ${String(a!.others.rows)} others ${a!.others.figures.Debit}`,
      answer: '2950.50 CAD on 2025-05-06; 4 others 2010.24 CAD',
    },
    {
      ask: 'Steel above 400 dollars in one line?',
      calls: [
        [
          LINES,
          {
            from: '2025',
            through: '2025',
            figures: ['debit', 'rows'],
            conditions: [
              ...STEEL,
              {
                fieldId: 'debit',
                is: 'moreThan',
                value: { value: '400', currency: 'CAD' },
              },
            ],
          },
        ],
      ],
      says: ([a]) =>
        `${shown(a!.rows[0].figures['How many'])} lines, ${shown(a!.rows[0].figures.Debit)}`,
      answer: '3 lines, 4560.75 CAD',
    },
    {
      ask: 'Compare May with April by shop: what did each shop cost?',
      calls: [
        [
          LINES,
          {
            ...MAY,
            compare: { from: '2025-04-01', through: '2025-04-30' },
            by: ['mark_shop'],
            figures: ['debit'],
            conditions: [
              {
                fieldId: 'account_kind',
                is: 'equal',
                value: ['cost_of_sales', 'expense'],
              },
            ],
          },
        ],
      ],
      says: ([a]) =>
        (a!.rows as Bag[])
          .map(
            (one) =>
              `${one.row} ${one.figures.Debit.before} to ${one.figures.Debit.value}`,
          )
          .join('; '),
      answer:
        'North 1200.00 CAD to 3590.50 CAD; Not given 0.00 CAD to 175.09 CAD; South 300.00 CAD to 410.25 CAD',
    },
    {
      ask: 'What did we sell to nobody in particular, without a shop?',
      calls: [
        [
          LINES,
          {
            from: '2025',
            through: '2025',
            figures: ['rows'],
            conditions: [
              { fieldId: 'account', is: 'equal', value: '4000 Sales' },
              { fieldId: 'mark_shop', is: 'empty' },
            ],
          },
        ],
      ],
      says: ([a]) => a!.outcome,
      answer: 'nothing-there',
    },
    {
      ask: 'Do debit and credit agree in May?',
      calls: [[LINES, { ...MAY, figures: ['debit', 'credit', 'net'] }]],
      says: ([a]) =>
        Object.values(a!.rows[0].figures as Bag)
          .map(shown)
          .join(' / '),
      answer: '11425.84 CAD / 11425.84 CAD / 0.00 CAD',
    },
    {
      ask: 'How much did we take for kettles in May?',
      calls: [
        [
          KETTLES,
          { ...MAY, day: 'Sold on', by: ['Metal'], figures: ['Price'] },
        ],
      ],
      says: ([a]) =>
        `${(a!.rows as Bag[]).map((one) => `${one.row} ${shown(one.figures.Price)}`).join('; ')}; together ${shown(a!.whole.figures.Price)}, without a price ${String(a!.whole.rowsWithoutFigure.Price)}`,
      answer:
        'Copper 210.20 CAD; Tin 80.05 CAD; together 290.25 CAD, without a price 1',
    },
    {
      ask: 'And against April?',
      calls: [
        [
          KETTLES,
          { ...MAY, day: 'Sold on', compare: 'before', figures: ['Price'] },
        ],
      ],
      says: ([a]) =>
        `${a!.rows[0].figures.Price.before} to ${a!.rows[0].figures.Price.value}, ${a!.rows[0].figures.Price.change}`,
      answer: '120.10 CAD to 290.25 CAD, 170.15 CAD',
    },
    {
      ask: 'What does the report "Kettles by metal" say?',
      calls: [[kettles, {}]],
      says: ([a]) =>
        (a!.rows as Bag[])
          .map(
            (one) =>
              `${one.row}: ${shown([one.figures.Kettles].flat().at(-1))}, ${shown([one.figures.Price].flat().at(-1))}`,
          )
          .join('; '),
      answer: 'Copper: 2, 330.30 CAD; Tin: 2, 80.05 CAD',
    },
    {
      ask: 'The same for May, beside April?',
      calls: [[kettles, { ...MAY, compare: 'before' }]],
      says: ([a]) => {
        const { Price } = row(a!, 'Copper').figures as Bag;
        return `Copper ${Price.before} to ${Price.value}`;
      },
      answer: 'Copper 120.10 CAD to 210.20 CAD',
    },
    {
      ask: 'Which kettles have no price?',
      calls: [
        [
          KETTLES,
          { rows: true, conditions: [{ fieldId: 'Price', is: 'empty' }] },
        ],
      ],
      says: ([a]) =>
        `${a!.rows[0].Name}, ${String(a!.whole.rows)} in all, opens ${a!.rows[0].opens.type}`,
      answer: 'Kettle 4, 1 in all, opens custom_kettle',
    },
    {
      ask: 'What was the average price? (no figure gives one)',
      calls: [[KETTLES, { figures: ['Price'], average: true }]],
      says: ([a]) => `not said: ${String(a!.notUsed)}`,
      answer: 'not said: average',
    },
  ];
}

test(
  'BOOKS-ASK-1: the assistant answers about the books and about any list',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'books-ask',
      'bill',
      async (w) => {
        const { company } = await fill(w);
        const { session, query } = person(w, company);
        const map = await session.businessMap();
        const id = (label: string) =>
          new RegExp(`^- (\\S+) "${label}" \\[report\\]`, 'mu').exec(map)?.[1];
        const [report, kettles] = [id('How we did'), id('Kettles by metal')];
        assert.ok(report && kettles, map.slice(-6000));
        assert.match(
          map,
          /posted_lines "Posted lines of the books" \[source\]/u,
        );
        const all = questions(report, kettles);
        assert.equal(all.length, 30);
        for (const one of all)
          await t.test(one.ask, async () => {
            const answers: Bag[] = [];
            const result = await runOperationsAgent({
              session,
              request: one.ask,
              meter: new SpendMeter(null, 10),
              model: scriptedModel([
                ...one.calls.map((call) => (talk: readonly Bag[]) => {
                  const last = talk.at(-1)!;
                  if (last.role === 'tool')
                    answers.push(JSON.parse(last.results[0].content) as Bag);
                  const [queryId, asked, more] =
                    typeof call === 'function' ? call(answers) : call;
                  return {
                    toolCalls: [
                      {
                        name: 'erp_query',
                        input: { queryId, arguments: asked, ...more },
                      },
                    ],
                  };
                }),
                (talk: readonly Bag[]) => {
                  answers.push(
                    JSON.parse(talk.at(-1)!.results[0].content) as Bag,
                  );
                  return { text: one.says(answers) };
                },
              ] as never),
            });
            assert.equal(
              result.answer,
              one.answer,
              JSON.stringify(answers, null, 1).slice(0, 6000),
            );
          });
        void query;
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      (authored) => withReports(withKettles(authored)),
    );
  },
);
