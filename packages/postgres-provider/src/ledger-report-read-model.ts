import { performance } from 'node:perf_hooks';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  JOURNAL_INQUIRY_BINDING,
  JOURNAL_INQUIRY_CAPABILITY,
} from '../../canonical-model/src/ledger-report.js';
import {
  REPORT_READER_POLICY,
  reportHash,
  sealReportCursor,
  unsealReportCursor,
} from '../../runtime/src/declared-report.js';
import {
  recordInquiries,
  type RecordInquiry,
} from '../../runtime/src/record-inquiry.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  withTrustedRequestTransaction,
  withTrustedRequestRead,
  withReadSnapshot,
  setTransactionDeadline,
} from './request-context.js';
import { LEDGER_JOURNAL_READ_GRANT } from './ledger-capability-executor.js';
import {
  ReadinessCheckSchema,
  ReadinessItemSchema,
  readinessStatusWords,
} from '../../canonical-model/src/readiness-checklist.js';
import { prepareClose } from '../../canonical-model/src/ledger-close-prepare.js';
import { CLOSE_ACCOUNTANT_SETTINGS } from '../../canonical-model/src/ledger-close-settings.js';

const inquiryArgs = z.strictObject({
  asOf: z.iso.date().optional(),
  from: z.iso.date().optional(),
  account: z.uuid().optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/u)
    .optional(),
  showZero: z.literal('yes').optional(),
  basis: z.enum(['ordinary', 'fiscal', 'earnings']).optional(),
  cursor: z.string().max(32768).optional(),
  pageSize: z.int().min(1).max(50).optional(),
});
const amount = z.string().regex(/^-?\d+$/u);
const unit = z.object({
  currency_code: z.string(),
  minor_unit: z.int().min(0).max(4),
});
const account = unit.extend({
  account_id: z.uuid().nullable(),
  code: z.string(),
  label: z.string(),
});
const balance = account.extend({ class: z.string(), dr: amount, cr: amount });
const line = account.extend({
  account_id: z.uuid(),
  entry_id: z.uuid(),
  entry_number: amount,
  line_number: z.int(),
  day: z.iso.date(),
  role_id: z.string(),
  qualifier: z.string().nullable(),
  has_source: z.boolean(),
  entry_kind: z.string(),
  source_type_id: z.string().nullable(),
  record_id: z.uuid().nullable(),
  source_header_revision: amount.nullable(),
  dr: amount,
  cr: amount,
  running: amount,
});
const period = account.extend({
  class: z.string(),
  opening: amount,
  debits: amount,
  credits: amount,
  closing: amount,
});
const tie = unit.extend({ dr: amount, cr: amount });
const page = z.object({
  kind: z.literal('page'),
  meta: z.object({
    company: z.uuid(),
    asOf: z.iso.date(),
    from: z.iso.date().nullable(),
    fiscal: z.iso.date(),
    openingFiscal: z.iso.date().nullable(),
    booksStart: z.iso.date(),
    closedThrough: z.iso.date().nullable(),
    calendar: z.uuid(),
    calendarVersion: z.int(),
    zone: z.string(),
    boundary: z.string(),
    entryCounter: amount,
    readInstant: z.string(),
  }),
  rows: z.array(z.unknown()).max(51),
  summary: z.array(z.unknown()).max(500),
  chartVersion: z.string().nullable(),
});

export function trialBalanceFigures(rows: unknown, summary: unknown) {
  const accounts = balance.array().safeParse(rows),
    totals = tie.array().safeParse(summary);
  return accounts.success && totals.success
    ? { accounts: accounts.data, totals: totals.data }
    : null;
}

export function formatJournalAmount(value: string, exponent: number): string {
  const n = BigInt(amount.parse(value));
  const digits = (n < 0n ? -n : n).toString().padStart(exponent + 1, '0');
  return (
    (n < 0n ? '-' : '') +
    (exponent
      ? digits.slice(0, -exponent) + '.' + digits.slice(-exponent)
      : digits)
  );
}

type Read = Parameters<SemanticQueryReadModelExecutor>[0];

function periodBoundaryLabel(
  manifest: ImmutableJsonValue,
  queryId?: string,
  fieldId?: string,
) {
  if (
    queryId &&
    fieldId &&
    manifest &&
    typeof manifest === 'object' &&
    'surfaces' in manifest &&
    Array.isArray(manifest.surfaces)
  ) {
    const record = manifest.surfaces.find(
      (s) =>
        s?.dataSourceQueryId === queryId &&
        s.archetype === 'record' &&
        s.lifecycle === 'active',
    );
    const fields = record?.composition?.fields;
    const field =
      Array.isArray(fields) && fields.find((f) => f?.field === fieldId);
    if (typeof record?.label === 'string' && typeof field?.label === 'string')
      return record.label + ' · ' + field.label;
  }
  return 'Related period closed through';
}
async function sourceReference(
  req: Read,
  company: string,
  row: z.infer<typeof line>,
): Promise<string> {
  if (
    !row.source_type_id ||
    !row.record_id ||
    row.source_header_revision === null
  )
    return row.has_source ? 'Withheld' : '—';
  const payload = req.view.projections.query.payload;
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('queries' in payload) ||
    !Array.isArray(payload.queries)
  )
    return 'Withheld';
  const candidates = payload.queries.filter(
    (q) =>
      q.sourceEntityId === row.source_type_id &&
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      !q.readModel &&
      q.legalEntityScope?.cardinality === 'exactlyOne' &&
      q.lifecycle === 'active',
  );
  if (candidates.length !== 1) return 'Withheld';
  const query = registeredQueryFromPinnedView(req.view, candidates[0].queryId);
  if (!query?.legalEntityScope) return 'Withheld';
  try {
    const answer = await req.gateway.invoke(req.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: row.record_id,
        [query.legalEntityScope.operand.parameterId]: company,
        legalEntityId: company,
      },
    });
    return answer.outcome === 'exact' &&
      answer.records[0]?.recordId === row.record_id
      ? [
          row.source_type_id,
          row.record_id,
          'revision ' + row.source_header_revision,
        ].join(' · ')
      : 'Withheld';
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return 'Withheld';
    throw error;
  }
}

/**
 * The related period lock the inquiry declares (Inventory's "Stock closed
 * through"), read through its own get under the reader's policy: its instant,
 * `open`, or `unavailable`. The books lock stays separate (D12); both show.
 */
async function relatedClosedThrough(req: Read, company: string) {
  const { view } = req;
  const model = req.definition.readModel!;
  const boundaryQuery = model.queries.periodBoundary?.targetId;
  const dependency = boundaryQuery
    ? registeredQueryFromPinnedView(view, boundaryQuery)
    : undefined;
  let relatedBoundary = 'unavailable';
  if (
    dependency?.queryType === 'get' &&
    !dependency.readModel &&
    dependency.selections.length === 1 &&
    dependency.legalEntityScope?.cardinality === 'exactlyOne'
  ) {
    try {
      const peer = await req.gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: dependency.queryId,
        arguments: {
          recordId: company,
          [dependency.legalEntityScope.operand.parameterId]: company,
        },
      });
      const row =
        peer.outcome === 'exact' && peer.records.length === 1
          ? peer.records[0]
          : undefined;
      const fieldId = dependency.selections[0]!.fieldId;
      const value =
        row?.recordId === company &&
        !row.archived &&
        !row.withheldFieldIds?.includes(fieldId)
          ? row.values[fieldId]
          : undefined;
      if (value === null) relatedBoundary = 'open';
      else {
        const instant =
          typeof value === 'string'
            ? value
            : value && typeof value === 'object' && 'instant' in value
              ? value.instant
              : undefined;
        if (typeof instant === 'string' && Number.isFinite(Date.parse(instant)))
          relatedBoundary = instant;
      }
    } catch (error) {
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
    }
  }
  return {
    boundaryQuery,
    dependency,
    relatedBoundary,
    label: periodBoundaryLabel(
      view.projections.surface.payload,
      boundaryQuery,
      dependency?.selections[0]?.fieldId,
    ),
  };
}

const day = z.iso.date();
const closeReview = z.object({
  company: z.uuid(),
  through: day,
  booksStart: day,
  closedThrough: day.nullable(),
  fiscalYearClosedThrough: day.nullable(),
  today: day,
  findings: z
    .object({
      from: day,
      through: day,
      coverage: z.enum(['known', 'tooMany', 'unknown']),
      exceptionCount: z.int().nonnegative().nullable(),
      exceptions: z.array(z.unknown()).max(1000).nullable(),
      digest: z
        .string()
        .regex(/^[0-9a-f]{64}$/u)
        .nullable(),
      projection: z.enum(['ok', 'mismatch', 'tooLarge']),
      reversalsDue: z.int().nonnegative(),
    })
    .nullable(),
  checks: z.array(ReadinessCheckSchema).max(100).nullable(),
  checksDigest: z
    .string()
    .regex(/^[0-9a-f]{64}$/u)
    .nullable(),
  items: z.array(ReadinessItemSchema).max(1000),
  history: z
    .array(
      z.object({
        event: z.int().positive(),
        action: z.enum(['close', 'reopen']),
        span: z.enum(['period', 'year']),
        prior: day.nullable(),
        through: day,
        reason: z.string().nullable(),
        missing: z.int().nonnegative(),
        checksAcknowledged: z.int().nonnegative(),
        principal: z.uuid(),
        recordedAt: z.string(),
      }),
    )
    .max(20),
  historyBefore: z.int().positive().nullable(),
});

type Shown = {
  through: string;
  notes: string[];
  tables: RecordInquiry['tables'];
  next: string | null;
  facts: ImmutableJsonValue;
};

/**
 * CLOSE-2: the close checklist of a company through a day -- CLOSE-1's own
 * checks, the gate's registered checks (the readiness block), the person
 * items of the period, what "Prepare close" proposes, the settings awaiting
 * the accountant and the books lock's audit rows with each reopen reason.
 * One read of the ledger's close review under the journal read grant; the
 * assistant reads the same inquiry under the same grant.
 */
async function closeChecklist(
  pool: Pool,
  ctx: ReturnType<typeof trustedContextForRequestRuntimeView>,
  remaining: () => number,
  ask: {
    access: unknown[];
    asOf: string | null;
    /** The sealed cursor's payload: the history page's `before` number. */
    token: string | null;
    related: () => ReturnType<typeof relatedClosedThrough>;
    seal: (last: string, readInstant: string, binding: string) => string;
    bind: (parts: unknown[]) => string;
    tokenBinding: { binding: string; expires: number } | null;
  },
): Promise<Shown | 'hidden' | 'stale'> {
  const before = ask.token === null ? null : (JSON.parse(ask.token) as unknown);
  if (
    before !== null &&
    (typeof before !== 'number' || !Number.isSafeInteger(before) || before < 1)
  )
    return 'stale';
  const read = await withTrustedRequestRead(pool, ctx, async (client) => {
    await setTransactionDeadline(client, remaining);
    return (
      await client.query<{ review: unknown; instant: Date }>(
        'SELECT platform.ledger_close_review($1,$2,$3,$4,$5,$6) AS review, statement_timestamp() AS instant',
        [...ask.access, ask.asOf, before],
      )
    ).rows[0];
  });
  if (!read?.review) return 'hidden';
  const parsed = closeReview.safeParse(read.review);
  if (!parsed.success) return 'hidden';
  const review = parsed.data;
  const readInstant = read.instant.toISOString();
  const related = await ask.related();
  const binding = ask.bind([
    review.through,
    review.closedThrough,
    review.findings,
    review.checks,
    review.items,
    related.relatedBoundary,
  ]);
  if (
    ask.tokenBinding &&
    (binding !== ask.tokenBinding.binding ||
      Date.parse(readInstant) >= ask.tokenBinding.expires)
  )
    return 'stale';
  const findings = review.findings;
  const checks = review.checks ?? [];
  const prepared = prepareClose({
    through: review.through,
    closedThrough: review.closedThrough,
    today: review.today,
    findings,
    checks,
    checksDigest: review.checksDigest,
    items: review.items,
  });
  const yes = (value: boolean) => (value ? 'yes' : 'no');
  const builtIn: string[][] = findings
    ? [
        [
          'No issued document without a journal entry',
          findings.coverage === 'unknown'
            ? 'Could not be read: blocks until it can'
            : findings.coverage === 'tooMany'
              ? `${findings.exceptionCount} found: over 1000, blocks`
              : findings.exceptionCount
                ? `${findings.exceptionCount} found: blocks unless acknowledged`
                : 'Passed',
          'Books',
        ],
        [
          'Account balances equal their journal lines',
          findings.projection === 'ok' ? 'Passed' : 'Differs: blocks',
          'Books',
        ],
        [
          'No scheduled reversal due and not posted',
          findings.reversalsDue
            ? `${findings.reversalsDue} found: blocks`
            : 'Passed',
          'Books',
        ],
      ]
    : [];
  const tables: RecordInquiry['tables'] = [
    {
      label: 'Checks',
      columns: ['Check', 'State', 'Owner'],
      rows: [
        ...builtIn,
        ...checks.map((check) => [
          check.label,
          readinessStatusWords(check),
          check.owner,
        ]),
        [
          related.label,
          related.relatedBoundary + ' (shown only: a separate lock)',
          'Inventory',
        ],
      ].map((cells) => ({ cells })),
    },
    {
      label: 'Prepared for you',
      columns: ['Kind', 'What', 'How'],
      rows: [
        ...prepared.steps.map((step) => ({
          cells: [
            step.kind === 'blocks'
              ? 'Blocks the close'
              : step.kind === 'acknowledge'
                ? 'Blocks unless acknowledged'
                : 'Your item',
            step.what,
            step.how,
          ],
        })),
        ...prepared.proposedItems.map((label) => ({
          cells: [
            'Proposed item',
            label,
            'Add it with "Put close checklist item" for ' + review.through,
          ],
        })),
        ...(prepared.closeInputs
          ? [
              {
                cells: [
                  'Ready to close',
                  'Close books through ' + prepared.closeInputs.date,
                  [
                    'Books closed through now: ' +
                      (prepared.closeInputs.expectedPrior || '(empty)'),
                    'Acknowledged missing documents: ' +
                      (prepared.closeInputs.acknowledged || '(empty)'),
                    'Acknowledged check exceptions: ' +
                      (prepared.closeInputs.acknowledgedChecks || '(empty)'),
                    'A person confirms the close; it is checked again then.',
                  ].join(' · '),
                ],
              },
            ]
          : []),
      ],
    },
    {
      label: 'Your checklist for ' + review.through,
      columns: ['Item', 'Done', 'Note', 'Withdrawn', 'Item ID', 'Version'],
      rows: review.items.map((item) => ({
        cells: [
          item.label,
          yes(item.done),
          item.note ?? '—',
          yes(item.withdrawn),
          item.item,
          String(item.version),
        ],
      })),
    },
    {
      label: 'Awaiting your accountant',
      columns: ['Decision', 'Question', 'In force (Recommended)'],
      rows: CLOSE_ACCOUNTANT_SETTINGS.map((setting) => ({
        cells: [
          setting.decision,
          setting.question,
          setting.options.find((o) => o.id === setting.recommended)!.label,
        ],
      })),
    },
    {
      label: 'Books closed through: history',
      columns: [
        'Recorded',
        'Move',
        'From',
        'To',
        'Reason',
        'Missing documents acknowledged',
        'Checks acknowledged',
        'By',
      ],
      rows: review.history.map((row) => ({
        cells: [
          row.recordedAt,
          row.action === 'close'
            ? row.span === 'year'
              ? 'Close year'
              : 'Close'
            : 'Reopen',
          row.prior ?? 'never closed',
          row.through,
          row.reason ?? '—',
          String(row.missing),
          String(row.checksAcknowledged),
          row.principal,
        ],
      })),
    },
  ];
  const notes = [
    'Company ' + review.company,
    'Books start ' + review.booksStart,
    'Books closed through ' + (review.closedThrough ?? 'open'),
    'Fiscal year closed through ' + (review.fiscalYearClosedThrough ?? 'none'),
    'Today ' + review.today,
    ...(findings?.digest
      ? ['Missing documents digest ' + findings.digest]
      : []),
    ...(review.checksDigest ? ['Checks digest ' + review.checksDigest] : []),
    'The assistant prepares; only a person confirms a close.',
    'Read ' + readInstant,
  ];
  return {
    through: review.through,
    notes,
    tables,
    next:
      review.historyBefore === null
        ? null
        : ask.seal(JSON.stringify(review.historyBefore), readInstant, binding),
    facts: JSON.parse(
      JSON.stringify({ review, prepared, related: related.relatedBoundary }),
    ) as ImmutableJsonValue,
  };
}

function reportReadModel(pool: Pool): SemanticQueryReadModelExecutor {
  return async (req) => {
    const { view, definition, arguments: args, result } = req;
    const model = definition.readModel;
    const scope = definition.legalEntityScope;
    const hidden = {
      ...result,
      outcome: 'not-found' as const,
      records: [],
      unsupportedReason: null,
    };
    if (
      model?.binding !== JOURNAL_INQUIRY_BINDING ||
      !scope ||
      scope.cardinality !== 'exactlyOne' ||
      !args ||
      typeof args !== 'object' ||
      Array.isArray(args) ||
      !('recordId' in args)
    )
      return hidden;
    const company = args.recordId;
    if (
      typeof company !== 'string' ||
      args[scope.operand.parameterId] !== company ||
      result.outcome !== 'exact' ||
      result.records.length !== 1 ||
      result.records[0]?.recordId !== company ||
      result.records[0].archived
    )
      return hidden;
    const owner = model.queries.inquiryOwner?.targetId;
    const detail = !!model.resultFields.generalLedger;
    // CLOSE-2: the close checklist, the third inquiry of the same binding.
    const checklist = !!model.resultFields.closeChecklist;
    const field = checklist
      ? model.resultFields.closeChecklist
      : detail
        ? model.resultFields.generalLedger
        : model.resultFields.trialBalance;
    if (!field || !owner || Object.keys(model.resultFields).length !== 1)
      return hidden;
    const parsedAsk = inquiryArgs.safeParse(args.inquiry ?? {});
    if (!parsedAsk.success) return hidden;
    const ask = parsedAsk.data;
    if (
      (ask.from && ask.asOf && ask.from > ask.asOf) ||
      (detail ? ask.showZero : ask.account || ask.from || ask.basis) ||
      (ask.showZero && !ask.currency) ||
      (checklist &&
        (ask.currency || ask.showZero || ask.pageSize !== undefined))
    )
      return hidden;
    const token = ask.cursor ? unsealReportCursor(ask.cursor) : null;
    const seek = token ? (JSON.parse(token.last) as unknown) : null;
    const input = { ...ask };
    delete input.cursor;
    const ctx = trustedContextForRequestRuntimeView(view);
    const access = [
      company,
      view.release.releaseId,
      view.pointer.fence,
      view.entryPolicyVersion,
    ];
    const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
    const ingress = requestDeadline.getStore();
    const remaining = () => {
      const ms = Math.ceil(
        Math.min(end - performance.now(), ingress?.() ?? Infinity),
      );
      if (ms <= 0) throw new Error('Report deadline exceeded');
      return Math.min(REPORT_READER_POLICY.statementMs, ms);
    };
    const output: RecordInquiry = {
      title: checklist
        ? 'Close checklist'
        : detail
          ? 'General ledger detail'
          : 'Trial balance',
      inputs: [],
      tables: [],
      notes: [],
      next: null,
    };
    let facts: ImmutableJsonValue | undefined;
    const emit = () => ({
      ...result,
      records: [
        {
          ...result.records[0]!,
          values: {
            [field]: { ...output, ...(facts === undefined ? {} : { facts }) },
          },
        },
      ],
    });
    const form = (
      name: string,
      label: string,
      type: 'date' | 'text' | 'checkbox',
      value: string,
    ) => output.inputs.push({ name, label, type, value });
    const narrow = () => {
      facts = undefined;
      output.notes = ['Narrow the filter'];
      output.tables = [];
      output.next = null;
      return emit();
    };
    if (checklist) form('asOf', 'Close books through', 'date', ask.asOf ?? '');
    else {
      form('asOf', detail ? 'Through' : 'As of', 'date', ask.asOf ?? '');
      if (detail) form('from', 'From', 'date', ask.from ?? '');
      form('currency', 'Currency', 'text', ask.currency ?? '');
      if (detail) form('account', 'Account ID', 'text', ask.account ?? '');
      else
        form(
          'showZero',
          'Show zero balances in selected currency',
          'checkbox',
          ask.showZero ?? '',
        );
    }
    // A nested reader may release its transaction to record a denial. Verify the
    // identity of the snapshot before disclosing any composed result.
    const heldSnapshot = () =>
      withTrustedRequestRead(pool, ctx, async (_client, held) => held);
    const build = async () => {
      const anchor = registeredQueryFromPinnedView(view, owner);
      if (
        !anchor ||
        anchor.queryType !== 'get' ||
        anchor.readModel ||
        anchor.legalEntityScope ||
        anchor.sourceEntityId !== definition.sourceEntityId
      )
        return hidden;
      try {
        const base = await req.gateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: anchor.queryId,
          arguments: { recordId: company, legalEntityId: company },
        });
        if (
          base.outcome !== 'exact' ||
          base.records.length !== 1 ||
          base.records[0]?.recordId !== company ||
          base.records[0].archived
        )
          return hidden;
      } catch (error) {
        if (error instanceof SemanticQueryPolicyDeniedError) return hidden;
        throw error;
      }
      if (args.describe === true) return emit();
      const stale = () => {
        output.notes.push('The report changed. Run it again.');
        return emit();
      };
      if (checklist) {
        const shown = await closeChecklist(pool, ctx, remaining, {
          access,
          asOf: ask.asOf ?? null,
          token: token ? token.last : null,
          related: () => relatedClosedThrough(req, company),
          seal: (last, readInstant, binding) =>
            sealReportCursor({
              binding,
              last,
              expires: Date.parse(readInstant) + 900000,
            }),
          bind: (parts) =>
            reportHash([
              view.principalId,
              view.tenantId,
              view.environmentId,
              ...access,
              definition.queryId,
              model.binding,
              input,
              ...parts,
            ]),
          tokenBinding: token
            ? { binding: token.binding, expires: token.expires }
            : null,
        });
        if (shown === 'hidden') return hidden;
        if (shown === 'stale') return stale();
        output.inputs[0]!.value = shown.through;
        output.notes.push(...shown.notes);
        output.tables.push(...shown.tables);
        output.next = shown.next;
        facts = shown.facts;
        if (
          Buffer.byteLength(JSON.stringify({ output, facts })) >
          REPORT_READER_POLICY.bytes
        )
          return narrow();
        return emit();
      }
      if (
        ask.cursor &&
        (!token ||
          !(
            detail
              ? z.tuple([z.string(), amount, z.int()])
              : z.tuple([z.string(), z.boolean(), z.string(), z.string()])
          ).safeParse(seek).success)
      )
        return stale();
      const pageSize = ask.pageSize ?? REPORT_READER_POLICY.page;
      const raw = await withTrustedRequestRead(pool, ctx, async (client) => {
        await setTransactionDeadline(client, remaining);
        return (
          await client.query<{ answer: unknown }>(
            'SELECT platform.ledger_report_page($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) AS answer',
            [
              ...access,
              detail,
              ask.asOf ?? null,
              ask.from ?? null,
              ask.account ?? null,
              ask.currency ?? null,
              !!ask.showZero,
              ask.basis ?? 'ordinary',
              seek ? JSON.stringify(seek) : null,
              pageSize,
            ],
          )
        ).rows[0]?.answer;
      });
      if (!raw) return hidden;
      if (z.object({ kind: z.literal('narrow') }).safeParse(raw).success)
        return narrow();
      const parsed = page.safeParse(raw);
      if (!parsed.success) return hidden;
      const { meta, summary, rows, chartVersion } = parsed.data;
      const { readInstant, ...version } = meta;
      output.inputs[0]!.value = meta.asOf;
      if (detail) output.inputs[1]!.value = meta.from!;
      const { boundaryQuery, dependency, relatedBoundary } =
        await relatedClosedThrough(req, company);
      const binding = reportHash([
        view.principalId,
        view.tenantId,
        view.environmentId,
        ...access,
        definition.queryId,
        model.binding,
        input,
        version,
        chartVersion,
        summary,
        relatedBoundary,
      ]);
      if (
        token &&
        (binding !== token.binding || Date.parse(readInstant) >= token.expires)
      )
        return stale();
      const next = (key: unknown[]) =>
        sealReportCursor({
          binding,
          last: JSON.stringify(key),
          expires: Date.parse(readInstant) + 900000,
        });
      output.notes.push(
        'Company ' + company,
        'Books start ' + meta.booksStart,
        'Books closed through ' + (meta.closedThrough ?? 'open'),
        periodBoundaryLabel(
          view.projections.surface.payload,
          boundaryQuery,
          dependency?.selections[0]?.fieldId,
        ) +
          ' ' +
          relatedBoundary,
        'Posting coverage unavailable',
        'Read ' +
          readInstant +
          ' · ' +
          meta.zone +
          ' · day starts ' +
          meta.boundary,
      );
      const coverage = {
        ...meta,
        postingCoverage: 'unavailable',
        relatedClosedThrough: relatedBoundary,
      };
      if (detail) {
        const lines = line.array().safeParse(rows),
          periods = period.array().safeParse(summary);
        if (!lines.success || !periods.success) return hidden;
        const displayed = lines.data.slice(0, pageSize);
        const body: RecordInquiry['tables'][number]['rows'] = [];
        const sourceCache = new Map<string, string>();
        const visibleLines: ImmutableJsonValue[] = [];
        for (const r of displayed) {
          remaining();
          const sourceKey = JSON.stringify([
            r.has_source,
            r.source_type_id,
            r.record_id,
            r.source_header_revision,
          ]);
          const source =
            sourceCache.get(sourceKey) ??
            (await sourceReference(req, company, r));
          sourceCache.set(sourceKey, source);
          visibleLines.push(
            source === 'Withheld'
              ? {
                  ...r,
                  source_type_id: null,
                  record_id: null,
                  source_header_revision: null,
                }
              : r,
          );
          const money = (v: string) => formatJournalAmount(v, r.minor_unit);
          body.push({
            cells: [
              r.currency_code,
              r.day,
              r.entry_number,
              String(r.line_number),
              r.code,
              r.label,
              r.role_id,
              r.qualifier ?? '—',
              r.entry_kind,
              source,
              money(r.dr),
              money(r.cr),
              money(r.running),
              r.entry_id,
              r.account_id,
            ],
          });
        }
        facts = { coverage, rows: visibleLines, totals: periods.data };
        output.tables.push(
          {
            label: 'Account totals',
            columns: [
              'Currency',
              'Account',
              'Name',
              'Opening basis before ' + meta.from,
              'Opening balance',
              'Period debits',
              'Period credits',
              'Closing balance',
            ],
            rows: periods.data.map((r) => ({
              cells: [
                r.currency_code,
                r.code,
                r.label,
                ask.basis !== 'earnings' &&
                ['income', 'expense'].includes(r.class)
                  ? 'Fiscal year to date'
                  : 'All prior activity',
                ...[r.opening, r.debits, r.credits, r.closing].map((v) =>
                  formatJournalAmount(v, r.minor_unit),
                ),
              ],
            })),
          },
          {
            label: 'Journal lines',
            columns: [
              'Currency',
              'Accounting date',
              'Entry number',
              'Line number',
              'Account code',
              'Account name',
              'Role',
              'Qualifier',
              'Kind',
              'Source reference',
              'Debit',
              'Credit',
              'Running balance (entry order)',
              'Entry ID',
              'Account ID',
            ],
            rows: body,
          },
        );
        const last = displayed.at(-1);
        if (last && lines.data.length > pageSize)
          output.next = next([
            last.currency_code,
            last.entry_number,
            last.line_number,
          ]);
      } else {
        const figures = trialBalanceFigures(rows, summary);
        if (!figures) return hidden;
        const target = recordInquiries(view, owner).find(
          (q) =>
            q.readModel?.binding === model.binding &&
            q.readModel.resultFields.generalLedger,
        );
        const displayed = figures.accounts.slice(0, pageSize);
        facts = {
          coverage,
          rows: displayed,
          totals: figures.totals.map((r) => ({
            ...r,
            difference: (BigInt(r.dr) - BigInt(r.cr)).toString(),
          })),
        };
        output.tables.push(
          {
            label: 'Account balances',
            columns: [
              'Currency',
              'Account code',
              'Account name',
              'Class',
              'Debit balance',
              'Credit balance',
            ],
            rows: displayed.map((r) => {
              const flow = ['income', 'expense'].includes(r.class);
              const priorEnd = new Date(meta.fiscal + 'T00:00:00Z');
              priorEnd.setUTCDate(priorEnd.getUTCDate() - 1);
              const parameters: Record<string, string> = {
                currency: r.currency_code,
                asOf: r.account_id
                  ? meta.asOf
                  : priorEnd.toISOString().slice(0, 10),
                from: flow
                  ? meta.fiscal
                  : r.account_id && meta.booksStart <= meta.asOf
                    ? meta.booksStart
                    : '0001-01-01',
                basis: !r.account_id
                  ? 'earnings'
                  : flow
                    ? 'fiscal'
                    : 'ordinary',
              };
              if (r.account_id) parameters.account = r.account_id;
              return {
                cells: [
                  r.currency_code,
                  r.code,
                  r.label,
                  r.class,
                  formatJournalAmount(r.dr, r.minor_unit),
                  formatJournalAmount(r.cr, r.minor_unit),
                ],
                ...(target
                  ? {
                      drill: { column: 2, queryId: target.queryId, parameters },
                    }
                  : {}),
              };
            }),
          },
          {
            label: 'Whole trial balance',
            columns: ['Currency', 'Debit', 'Credit', 'Difference', 'Check'],
            rows: figures.totals.map((r) => {
              const diff = BigInt(r.dr) - BigInt(r.cr);
              return {
                cells: [
                  r.currency_code,
                  ...[r.dr, r.cr, diff.toString()].map((v) =>
                    formatJournalAmount(v, r.minor_unit),
                  ),
                  diff === 0n ? 'Balanced' : 'Out of balance',
                ],
              };
            }),
          },
        );
        const last = displayed.at(-1);
        if (last && figures.accounts.length > pageSize)
          output.next = next([
            last.currency_code,
            last.account_id === null,
            last.code,
            last.account_id ?? '',
          ]);
      }
      if (
        Buffer.byteLength(JSON.stringify({ output, facts })) >
        REPORT_READER_POLICY.bytes
      )
        return narrow();
      return emit();
    };
    try {
      return await requestDeadline.run(remaining, async () => {
        const answer = await withReadSnapshot(
          pool,
          async () => {
            const first = await heldSnapshot();
            const response = await build();
            return first && (await heldSnapshot()) === first
              ? response
              : hidden;
          },
          {
            retry: false,
            joinExisting: true,
            deadline: {
              signal: AbortSignal.timeout(
                Math.max(1, Math.ceil(end - performance.now())),
              ),
              remainingMilliseconds: remaining,
            },
          },
        );
        if (answer.outcome !== 'exact') return hidden;
        const live = await withTrustedRequestTransaction(
          pool,
          ctx,
          async (client) =>
            (
              await client.query<{ ok: boolean }>(
                'SELECT platform.ledger_report_access($1,$2,$3,$4) AS ok',
                access,
              )
            ).rows[0]?.ok,
          remaining,
        );
        return live ? answer : hidden;
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (('code' in error && error.code === '57014') ||
          error.message === 'Report deadline exceeded' ||
          error.name === 'TimeoutError')
      ) {
        return {
          ...hidden,
          outcome: 'unsupported',
          unsupportedReason: 'query-budget-exceeded',
        };
      }
      throw error;
    }
  };
}
export const reportReadRegistration = {
  binding: JOURNAL_INQUIRY_BINDING,
  capabilityId: JOURNAL_INQUIRY_CAPABILITY,
  engineGrants: [LEDGER_JOURNAL_READ_GRANT],
  create: reportReadModel,
};
