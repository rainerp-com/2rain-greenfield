/**
 * BUTTON-FORMS-1: a record type and a button that no line of the program names,
 * with every kind of ask there is, over the real gateway, the real pages and the
 * real style sheet and script; and an action over ticked rows with every kind of
 * box. A small server shows them to a browser. Nothing is stored.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { LinkTurn } from '../../apps/web/src/ask-fields.js';
import {
  readStepSubmission,
  stepPage,
} from '../../apps/web/src/step-button.js';
import { SURFACE_CLIENT_SCRIPT } from '../../apps/web/src/surface-client.js';
import { SURFACE_STYLESHEET } from '../../apps/web/src/surface-runtime.js';
import { tickPages } from '../../apps/web/src/tick-actions.js';
import {
  buttonContract,
  PopupRevisionSchema,
  stepAskId,
  flatAsks,
  type PopupRevision,
} from '../../packages/canonical-model/src/popup-actions.js';
import {
  STEP_CATALOG,
  type StepAsk,
  type StepButton,
  type StepButtonEntry,
  type StepCatalogEntry,
} from '../../packages/canonical-model/src/step-catalog.js';
import {
  createStepButtonGateway,
  stepEngines,
  type StepAnswer,
  type StepAnswers,
  type StepAsking,
  type StepButtonGateway,
  type StepEngine,
} from '../../packages/postgres-provider/src/step-engines.js';
import type { SourceRowsOfRecord } from '../../packages/postgres-provider/src/engine-source-list.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

const id = (tail: number) =>
  `00000000-0000-4000-8000-${String(tail).padStart(12, '0')}`;
export const NORTH = id(1);
/** A company of the business that the person does not work in. */
export const SECRET_COMPANY = id(3);
export const SOUTH = id(2);
export const FIRING = id(11);
export const BOWL = id(21);
export const VASE = id(22);
/** A record that is there, and that this person may not see. */
export const HIDDEN_JAR = id(23);
const N = 'northstar.app:';
const ENTITY = `${N}entity.custom_kiln_firings`;
export const PAGE = `${N}surface.custom_kiln_firings_detail`;
export const KILN_FIELD = `${N}field.custom_kiln_firings_kiln`;

const ask = (
  one: Partial<StepAsk> & Pick<StepAsk, 'id' | 'label' | 'type'>,
): StepAsk => ({ required: false, starts: 'empty', ...one });
/** Every kind of ask, and a group of them. */
export const EVERY_ASK: StepButton['asks'] = [
  ask({ id: 'toCompany', label: 'Company', type: 'company', required: true }),
  ask({
    id: 'place',
    label: 'Place',
    type: 'choice',
    required: true,
    after: 'toCompany',
  }),
  ask({ id: 'pot', label: 'Best pot', type: 'record', required: true }),
  ask({ id: 'price', label: 'Price', type: 'amount' }),
  ask({ id: 'weight', label: 'Weight in kg', type: 'quantity' }),
  ask({ id: 'leaves', label: 'Leaves on', type: 'day', required: true }),
  ask({ id: 'lit', label: 'Lit at', type: 'minute' }),
  ask({ id: 'insured', label: 'Insured', type: 'yesNo', starts: 'now' }),
  ask({
    id: 'crate',
    label: 'Code of the crate',
    type: 'text',
    maximumLength: 60,
    takes: 'code',
  }),
  ask({
    id: 'note',
    label: 'What the driver has to know',
    type: 'text',
    maximumLength: 1_000,
  }),
  ask({
    id: 'gate',
    label: 'Word at the gate',
    type: 'text',
    maximumLength: 40,
    private: true,
  }),
  {
    id: 'lines',
    label: 'What goes',
    type: 'lines',
    most: 20,
    asks: [
      ask({ id: 'item', label: 'Item', type: 'record', required: true }),
      ask({
        id: 'count',
        label: 'How many',
        type: 'quantity',
        required: true,
      }),
      ask({ id: 'lot', label: 'Lot', type: 'text', maximumLength: 40 }),
    ],
  },
];
const button = (asks: StepButton['asks']): StepButton => ({
  version: 1,
  on: 'record',
  label: 'Send a firing',
  does: 'It sends a firing to another company.',
  asks,
  offered: {},
  reads: ['what goes and where'],
  refusals: {
    notAllowed: 'Not yours to send.',
    notFound: 'That firing is not here.',
    changed: 'Something changed.',
    unavailable: 'It cannot be sent now.',
  },
  again: 'A second press finds it sent.',
  undo: 'Send it back.',
  compared: 'underLocks',
  keys: 'form',
});
/** What a button over ticked rows names the made-up act by. */
export const TICKED_ACT = `${N}operation.custom_firings_check`;
const entryOf = (asks: StepButton['asks']): StepButtonEntry => ({
  ...STEP_CATALOG.moveLine,
  kind: 'sendFiring' as never,
  button: button(asks),
  ticked: {
    by: 'row',
    together: ['all'],
    says: 'Each ticked row takes this step.',
    named: TICKED_ACT,
  },
});

export interface MadeUp {
  readonly revision: PopupRevision;
  readonly view: RequestRuntimeView;
  readonly gateway: StepButtonGateway;
  /** What the engine was asked to do: only a yes puts something here. */
  readonly did: string[];
  /** Every set of answers it was read with. */
  readonly readWith: StepAnswers[];
  readonly press: {
    readonly surfaceId: string;
    readonly actionId: string;
    readonly company: string;
    readonly recordId: string;
    readonly rowId: null;
  };
}
/** A made-up button, while `run` runs: the catalogue has one entry more. */
export async function withMadeUp<T>(
  options: {
    readonly asks?: StepButton['asks'];
    /** Whether the person has the right. */
    readonly may?: boolean;
    /** Whether a form with this key did its work before. */
    readonly did?: (requestKey: string) => boolean;
    /** The companies this person works in. */
    readonly companies?: readonly string[];
    /** BOOKS-EASE-1: the reader of the sources its questions name. */
    readonly rowsOfRecord?: SourceRowsOfRecord;
    /** What its engine offers, and which of it is only a part. */
    readonly offers?: Pick<
      Partial<StepAsking>,
      'choices' | 'partly' | 'starts'
    >;
    /** The ask whose answer is the company of the form. */
    readonly companyAsk?: string;
    readonly inputs?: (
      askId: string,
    ) => Partial<PopupRevision['inputs'][number]>;
  },
  run: (made: MadeUp) => Promise<T>,
): Promise<T> {
  const { asks = EVERY_ASK, may = true, companies = [NORTH, SOUTH] } = options;
  const plain = entryOf(asks);
  const entry: StepButtonEntry = options.companyAsk
    ? {
        ...plain,
        button: {
          ...(plain.button as StepButton),
          company: { ask: options.companyAsk },
        },
      }
    : plain;
  const catalog = STEP_CATALOG as unknown as Record<string, StepCatalogEntry>;
  const revision = PopupRevisionSchema.parse({
    schemaVersion: 'v6',
    surface: PAGE,
    slot: `${N}slot.custom_kiln_firings_detail`,
    actionId: `${N}action.custom_send_firing`,
    revisionId: id(90),
    predecessor: null,
    status: 'active',
    label: { schemaVersion: 'v6', text: 'Send this firing' },
    target: {
      schemaVersion: 'v6',
      kind: 'engineAction',
      action: 'sendFiring',
      operationIds: [`${N}operation.custom_kiln_firings_update`],
      contractVersion: buttonContract(entry),
    },
    inputs: flatAsks(asks).map(({ path }) => ({
      schemaVersion: 'v6',
      binding: stepAskId(PAGE, ...path),
      contractVersion: 'a'.repeat(64),
      source: { schemaVersion: 'v6', kind: 'userEntry' },
      ...options.inputs?.(path.join('.')),
    })),
  });
  const did: string[] = [];
  const readWith: StepAnswers[] = [];
  const pots = [
    { id: BOWL, label: 'Blue bowl' },
    { id: VASE, label: 'Tall vase' },
  ];
  const engine: StepEngine = {
    kind: 'sendFiring',
    companies: () => Promise.resolve(companies),
    // A company that is not theirs is a right they do not have.
    may: (_view, _thing, { toCompany }) =>
      Promise.resolve(may && (!toCompany || companies.includes(toCompany))),
    read: (_view, _thing, answers, { filled, search }) => {
      readWith.push({ ...answers });
      if (!filled || answers.price === '13')
        return Promise.resolve({
          kind: 'ask' as const,
          parts: [
            {
              kind: 'facts' as const,
              rows: [
                { label: 'Firing', value: 'Autumn bowls' },
                { label: 'Kiln', value: 'North kiln' },
              ],
            },
          ],
          starts: { insured: 'yes', ...options.offers?.starts },
          choices: {
            toCompany: [
              { id: NORTH, label: 'North Pottery' },
              { id: SOUTH, label: 'South Pottery' },
            ].filter((one) => companies.includes(one.id)),
            place:
              answers.toCompany === SOUTH
                ? [
                    { id: 'yard', label: 'Yard' },
                    { id: 'shed', label: 'Shed', detail: 'dry' },
                  ]
                : [],
            pot: pots.filter(({ label }) =>
              label.toLowerCase().includes((search.pot ?? '').toLowerCase()),
            ),
            'lines.item': pots,
            ...options.offers?.choices,
          },
          partly: options.offers?.partly ?? [],
          hints: [
            { ask: 'pot', says: 'Not in the list? Type a part of its name.' },
            { ask: 'leaves', says: 'The carrier comes on working days.' },
            'Nothing leaves the kiln before you say yes.',
          ],
          problem: filled ? 'Thirteen is no price here.' : null,
          // Said each time, as some engines do: it counts with the sentence.
          problemAt: 'price',
        });
      return Promise.resolve({
        kind: 'review' as const,
        parts: [
          {
            kind: 'facts' as const,
            rows: [
              { label: 'Best pot', value: 'Blue bowl' },
              { label: 'Leaves on', value: answers.leaves ?? '' },
              { label: 'To know', value: answers.note ?? '' },
            ],
          },
          {
            kind: 'changes' as const,
            rows: [{ label: 'Stage', now: 'Cold', becomes: 'On its way' }],
          },
          {
            kind: 'table' as const,
            title: 'What goes',
            columns: [
              { label: 'Item' },
              { label: 'How many', figures: true as const },
            ],
            rows: [
              ['Blue bowl', '3.5'],
              ['Tall vase', '12'],
            ],
          },
          {
            kind: 'follows' as const,
            sentences: ['The firing leaves the kiln.'],
          },
        ],
        agreed: { ...answers },
        locks: [],
        run: () => {
          did.push('run');
          return Promise.resolve({ kind: 'done' as const, says: ['Sent.'] });
        },
      });
    },
  };
  const view = {
    release: { releaseId: 'r1' },
    projections: {
      query: {
        payload: {
          queries: [
            {
              queryId: `${N}query.custom_kiln_firings_get`,
              sourceEntityId: ENTITY,
            },
          ],
        },
      },
      surface: {
        payload: {
          surfaces: [
            {
              surfaceId: PAGE,
              dataSourceQueryId: `${N}query.custom_kiln_firings_get`,
              popupActions: [{ revision }],
            },
          ],
        },
      },
    },
  } as unknown as RequestRuntimeView;
  catalog.sendFiring = entry;
  try {
    return await run({
      revision,
      view,
      did,
      readWith,
      gateway: createStepButtonGateway({
        engines: stepEngines([engine]),
        ...(options.rowsOfRecord && { rowsOfRecord: options.rowsOfRecord }),
        receipts: (_view, _operations, key) =>
          Promise.resolve(options.did?.(key) ?? false),
        operationGateway: {
          previewTaskEligibility: () => Promise.resolve('eligible') as never,
        },
        queryGateway: {
          invoke: () =>
            Promise.resolve({
              records: [{ values: { [KILN_FIELD]: 'North kiln' } }],
            }) as never,
        },
      }),
      press: {
        surfaceId: PAGE,
        actionId: revision.actionId,
        company: NORTH,
        recordId: FIRING,
        rowId: null,
      },
    });
  } finally {
    delete catalog.sendFiring;
  }
}

export const drawnPage = (
  answer: StepAnswer,
  sent: Readonly<Record<string, string>> = {},
  url = '/?page',
  turn: LinkTurn | null = null,
): string => {
  const from = readStepSubmission({ ...sent, stepButton: 'x' });
  return stepPage(
    answer,
    {
      rowId: null,
      answers: from?.answers ?? {},
      search: from?.search ?? {},
      linked: from?.linked ?? {},
    },
    {
      url,
      link: () => null,
      changes: () => [],
      requestKey: sent.stepKey ?? id(77),
      turn,
    },
  ).html;
};
const whole = (html: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Send this firing</title><style>${SURFACE_STYLESHEET.css}</style></head><body><main><section class="panel step-page">${html}</section></main><script>${SURFACE_CLIENT_SCRIPT}</script></body></html>`;

// ---- Ticked rows -------------------------------------------------------------

export const TICK_ENTITY = `${N}entity.custom_kiln_firings`;
export const tickField = (name: string) => `${N}field.custom_firings_${name}`;
const own = (one: StepAsk, fieldKind: string, per: 'press' | 'row') => ({
  fieldId: `ask.${one.id}`,
  per,
  label: one.label,
  fieldKind,
  own: one,
  options: [],
});
const plain = (
  name: string,
  label: string,
  fieldKind: string,
  per: 'press' | 'row',
  options: readonly { readonly id: string; readonly label: string }[] = [],
) => ({ fieldId: tickField(name), label, fieldKind, per, options });
/** Every kind of box over ticked rows, once for all of them and in each row. */
export const TICK_ASKS = [
  plain('seen_on', 'Seen on', 'dateFieldType', 'press'),
  plain('glaze', 'Glaze', 'enumFieldType', 'press', [
    { id: 'matt', label: 'Matt' },
    { id: 'gloss', label: 'Gloss' },
  ]),
  plain('cracked', 'Cracked', 'booleanFieldType', 'press'),
  own(
    ask({ id: 'why', label: 'Why', type: 'text', maximumLength: 900 }),
    'textFieldType',
    'press',
  ),
  own(
    ask({ id: 'to', label: 'Shelf', type: 'choice', required: true }),
    'enumFieldType',
    'press',
  ),
  plain('weight', 'Weight in kg', 'exactDecimalFieldType', 'row'),
  plain('mark', 'Mark', 'textFieldType', 'row'),
];
export const TICKED = [id(31), id(32)] as const;
/** What the gateway of ticked rows was asked beyond its looks. */
export const tickDid: string[] = [];
export const tickedPage = (
  submission: Readonly<Record<string, string>>,
  link: Parameters<typeof tickPages>[3] = null,
  {
    asks = TICK_ASKS,
    may = true,
    asksMore = asks.length > 0,
    done,
  }: {
    readonly asks?: readonly object[];
    readonly may?: boolean;
    /** Whether the act asks its own question for all rows. */
    readonly asksMore?: boolean;
    /** The rows that a form with any key did before. */
    readonly done?: readonly string[];
  } = {},
) => {
  const action = {
    surfaceId: `${N}surface.custom_kiln_firings_list`,
    actionId: `${N}action.custom_check`,
    revisionId: id(91),
    button: 'Check them',
    operationId: `${N}operation.custom_kiln_firings_check`,
    contractVersion: 'a'.repeat(64),
    together: 'all',
    on: [{ entityId: TICK_ENTITY, operationId: `${N}operation.check` }],
    most: 50,
    kind: 'setField',
    does: 'It checks each firing',
    says: 'Each ticked row takes this step.',
    effects: [],
    asks,
  };
  const looked = (name: string) => () => {
    tickDid.push(name);
    return Promise.reject(new Error(`the test has no ${name}`));
  };
  return tickPages(
    {
      view: { projections: { operation: { payload: {} } } },
      draw: {
        value: (_record: unknown, _field: string, value: unknown) =>
          String(value),
        unit: () => ({ unit: null, money: false }),
        decimal: (typed: string) =>
          /^\d+(?:\.\d+)?$/u.test(typed) ? typed : null,
        table: () => '<table></table>',
      },
      gateway: {
        questions: () =>
          [
            {
              name: 'how',
              label: 'How they are put away',
              kind: 'choice',
              choices: [
                { value: 'one', label: 'One by one' },
                { value: 'all', label: 'All on one shelf' },
              ],
            },
          ].slice(asksMore ? 0 : 1),
        own: (_at: unknown, rows: readonly { readonly recordId: string }[]) =>
          Promise.resolve(new Set(rows.map(({ recordId }) => recordId))),
        called: () => Promise.resolve(null),
        starts: (
          _view: unknown,
          _company: unknown,
          _action: unknown,
          rows: readonly { readonly recordId: string }[],
        ) =>
          Promise.resolve(
            new Map(
              rows.map(({ recordId }) => [
                recordId,
                {
                  starts: {},
                  choices: {
                    to: [
                      { id: 'top', label: 'Top shelf' },
                      { id: 'low', label: 'Low shelf' },
                    ],
                  },
                },
              ]),
            ),
          ),
        did: done
          ? () => Promise.resolve({ rows: new Set(done), made: [] })
          : looked('did'),
        review: looked('review'),
        press: looked('press'),
        open: looked('open'),
      },
      actions: may ? [action] : [],
      every: [action],
      company: NORTH,
      today: () => Promise.resolve('2026-05-04'),
      read: (_entity: string, recordId: string) =>
        Promise.resolve(
          (TICKED as readonly string[]).includes(recordId)
            ? {
                entityId: TICK_ENTITY,
                recordId,
                revision: 4,
                values: { [tickField('weight')]: '2' },
              }
            : null,
        ),
      titleOf: ({ recordId }: { readonly recordId: string }) =>
        Promise.resolve(recordId === TICKED[0] ? 'Autumn bowls' : 'Vases'),
      nameOf: () => Promise.resolve(null),
      beforeMove: undefined,
      hrefOf: () => null,
      fileHref: () => '',
      here: '/?ticked',
      listLabel: 'Kiln firings',
      shell: (html: string, statusCode = 200) => ({ html, statusCode }),
      refuse: (code: string, statusCode: number) => ({
        html: code,
        statusCode,
      }),
    } as never,
    submission,
    [],
    link,
  );
};
export const ticksSent = {
  tickButton: 'Check them',
  ...Object.fromEntries(TICKED.map((one) => [`tick_${one}`, '4'])),
};

/** `/?page`: the button's own page; `/?ticked`: the ticked rows' form;
 * `/?linked=...`: the same page opened with those answers. */
export async function serveMadeUp(made: MadeUp) {
  const server = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url!, 'http://made.up');
      let body = '';
      for await (const chunk of request) body += String(chunk);
      const sent = Object.fromEntries(new URLSearchParams(body));
      const answers = Object.fromEntries(
        Object.entries(sent).flatMap(([name, value]) =>
          name.startsWith('ask:') ? [[name.slice(4), value]] : [],
        ),
      );
      const search = Object.fromEntries(
        Object.entries(sent).flatMap(([name, value]) =>
          name.startsWith('find:') ? [[name.slice(5), value]] : [],
        ),
      );
      const linked = url.searchParams.get('linked');
      const stage = sent.stepStage ?? 'open';
      const html = url.searchParams.has('ticked')
        ? (
            await tickedPage(
              { ...ticksSent, ...sent },
              linked
                ? {
                    answers: JSON.parse(linked) as StepAnswers,
                    tooLong: false,
                  }
                : null,
            )
          ).html
        : drawnPage(
            (linked
              ? await made.gateway.fill(made.view, made.press, {
                  answers: JSON.parse(linked) as StepAnswers,
                  tooLong: false,
                })
              : stage === 'confirm'
                ? await made.gateway.confirm(made.view, made.press, answers, {
                    digest: sent.stepDigest!,
                    proof: null,
                    requestKey: sent.stepKey!,
                    carry: null,
                  })
                : await made.gateway.read(
                    made.view,
                    made.press,
                    stage === 'open' ? null : { answers, search },
                    stage === 'edit',
                  ))!,
            sent,
          );
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.end(whole(html));
    })().catch((error: unknown) => {
      response.statusCode = 500;
      response.end(String(error));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    baseUrl: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    close: () => new Promise((done) => server.close(done)),
  };
}
