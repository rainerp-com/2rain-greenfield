/**
 * INTERCOMPANY-2: the intercompany step reached from the company page
 * (migration `ledger_intercompany_gateway`). Three confirmation-class
 * operations on the company record, each run by its own ledger capability:
 * designate the due-from/due-to accounts for a partner company, post one step
 * (a balanced entry in each company, both or neither) and reverse a step. The
 * ledger's SQL holds every check: permission in BOTH companies for post and
 * reverse, both companies live, the pinned release and policy epoch, the
 * consumed single-use grant whose invocation is the audit row. The person
 * types codes and a decimal amount, as on the other books Tasks.
 */
export const LEDGER_INTERCOMPANY_DESIGNATE_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_intercompany_designate' as const;
export const LEDGER_INTERCOMPANY_POST_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_intercompany_post' as const;
export const LEDGER_INTERCOMPANY_REVERSE_CAPABILITY_ID =
  'northstar.ledger:capability.ledger_intercompany_reverse' as const;

export function bookkeepingIntercompanyIds(namespace: string) {
  return {
    operationIds: {
      designate: `${namespace}:operation.bookkeeping_intercompany_designate`,
      post: `${namespace}:operation.bookkeeping_intercompany_post`,
      reverse: `${namespace}:operation.bookkeeping_intercompany_reverse`,
    },
    permissionIds: {
      designate: `${namespace}:permission.bookkeeping_intercompany_designate`,
      post: `${namespace}:permission.bookkeeping_intercompany_post`,
      reverse: `${namespace}:permission.bookkeeping_intercompany_reverse`,
    },
  } as const;
}

type Id = (kind: string, name: string) => string;

/** counterpartyCode -> counterparty_code (canonical IDs are lower case). */
const snake = (name: string) =>
  name.replace(/[A-Z]/gu, (c) => '_' + c.toLowerCase());

const bound = (path: readonly string[], value: Record<string, unknown>) => ({
  path,
  value,
});

/** The company page's intercompany Tasks, in the books Tasks' shape. */
export function bookkeepingIntercompanyActions(
  id: Id,
): Record<string, unknown>[] {
  const task = (
    name: 'designate' | 'post' | 'reverse',
    label: string,
    description: string,
    orderKey: number,
    inputs: readonly (readonly [
      argument: string,
      label: string,
      optional?: true,
    ])[],
  ) => ({
    actionId: id('action', `bookkeeping_intercompany_${name}`),
    label,
    description,
    orderKey,
    conditions: [],
    inputs: inputs.map(([argument, inputLabel, optional], index) => ({
      inputId: id(
        'input',
        `bookkeeping_intercompany_${name}_${snake(argument)}`,
      ),
      label: inputLabel,
      orderKey: (index + 1) * 10,
      type: 'text',
      required: optional !== true,
    })),
    steps: [
      {
        stepId: id('step', `bookkeeping_intercompany_${name}`),
        operation: {
          kind: 'operationReference',
          schemaVersion: 'v6',
          targetId: id('operation', `bookkeeping_intercompany_${name}`),
        },
        bindings: [
          bound(['recordId'], { source: 'record', field: 'recordId' }),
          bound(['expectedRevision'], { source: 'record', field: 'revision' }),
          ...inputs.map(([argument]) =>
            bound(['arguments', argument], {
              source: 'input',
              inputId: id(
                'input',
                `bookkeeping_intercompany_${name}_${snake(argument)}`,
              ),
            }),
          ),
        ],
      },
    ],
  });
  return [
    task(
      'designate',
      'Set intercompany accounts',
      'In this company, the account for what the partner company owes us (other current asset) and for what we owe it (other current liability). Set once per partner.',
      70,
      [
        ['counterpartyCode', 'Partner company code'],
        ['dueFromCode', 'Owed to us by the partner: account code'],
        ['dueToCode', 'We owe the partner: account code'],
      ],
    ),
    task(
      'post',
      'Post intercompany step',
      'Books one amount in this company and the partner together, or neither: we debit what the partner owes us and credit our account; the partner debits its account and credits what it owes us. Review fills the preview code.',
      80,
      [
        ['counterpartyCode', 'Partner company code'],
        ['currency', 'Currency (for example CAD)'],
        ['amount', 'Amount (for example 123.45)'],
        ['date', 'Date (YYYY-MM-DD)'],
        ['fromAccountCode', 'This company: account to credit (code)'],
        ['toAccountCode', 'Partner company: account to debit (code)'],
        // ACCOUNTING-WIRING-2: the review step shows the four lines and
        // fills this from the preview read; left empty it is not typed blind.
        [
          'previewDigest',
          'Preview code (leave empty; the review fills it)',
          true,
        ],
      ],
    ),
    task(
      'reverse',
      'Reverse intercompany step',
      'Books the exact opposite of a step in both companies together, or neither, on a day not before the step. A step is reversed once.',
      90,
      [
        ['transactionId', 'Step ID'],
        ['date', 'Reverse on (YYYY-MM-DD)'],
      ],
    ),
  ];
}
