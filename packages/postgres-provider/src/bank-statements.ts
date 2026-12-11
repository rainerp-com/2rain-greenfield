import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import type { TrustedRequestContext } from '@north-star/runtime';

import {
  BankStatementFileError,
  detectBankFileFormat,
  parseBankCsv,
  parseBankOfx,
  readBankCsvHeaders,
  suggestBankCsvMapping,
  type BankCsvMapping,
  type ParsedBankStatement,
} from './bank-statement-file.js';
import { suggestMatches, type MatchCandidate } from './bank-statement-match.js';
import type { DocumentScanner } from './document-content.js';
import { withTrustedRequestTransaction } from './request-context.js';

/**
 * ACCT-BANK-1 slice 1: import a bank statement for a company's bank account and
 * match its lines to journal lines. Nothing here writes the journal. Every
 * database step is a definer of migration bank_statements that scopes by the
 * trusted tenant and the caller's company grant; this class adds the file
 * reading (by code), the scan and the suggestion ranking.
 */
export class BankStatementRefusal extends Error {
  override readonly name = 'BankStatementRefusal';
  constructor(
    readonly code: string,
    message = code,
    readonly detail?: string,
  ) {
    super(message);
  }
}

export interface BankFilePreview {
  readonly format: 'csv' | 'ofx';
  readonly sha256: string;
  readonly headers: readonly string[];
  readonly sample: readonly (readonly string[])[];
  readonly rowCount: number;
  readonly suggestedMapping: Partial<BankCsvMapping>;
}

export interface BankImportResult {
  readonly statementId: string;
  readonly lineCount: number;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly repeatedLines: number;
  readonly overlappingStatements: readonly string[];
}

const SCAN_TIMEOUT_MS = 30_000;

function refusal(error: unknown): never {
  if (error instanceof BankStatementFileError)
    throw new BankStatementRefusal(error.code, error.message);
  const { code, message, detail } = (error ?? {}) as {
    code?: string;
    message?: string;
    detail?: string;
  };
  if (
    code === 'P0001' &&
    typeof message === 'string' &&
    message.startsWith('bank.')
  )
    throw new BankStatementRefusal(message, message, detail);
  throw error;
}

export class PostgresBankStatementGateway {
  constructor(
    private readonly pool: Pool,
    private readonly scannerPool: Pool,
    private readonly scanner: DocumentScanner,
  ) {}

  private async run<T>(
    context: TrustedRequestContext,
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await withTrustedRequestTransaction(
        this.pool,
        context,
        work,
        'read committed',
      );
    } catch (error) {
      return refusal(error);
    }
  }

  /** Bind a bank account to an active cash account of the company. */
  async putAccount(
    context: TrustedRequestContext,
    input: {
      company: string;
      bankAccountId: string;
      accountCode: string;
      currency: string;
      label: string;
    },
  ): Promise<string> {
    return this.run(
      context,
      async (c) =>
        (
          await c.query<{ id: string }>(
            'SELECT platform.ledger_bank_account_put($1,$2,$3,$4,$5) AS id',
            [
              input.company,
              input.bankAccountId,
              input.accountCode,
              input.currency,
              input.label,
            ],
          )
        ).rows[0]!.id,
    );
  }

  /** The column-mapping step: headers, five sample records and a suggestion. */
  async preview(bytes: Buffer): Promise<BankFilePreview> {
    try {
      if (detectBankFileFormat(bytes) === 'ofx') {
        const ofx = parseBankOfx(bytes);
        return {
          format: 'ofx',
          sha256: ofx.sha256,
          headers: [],
          sample: ofx.lines
            .slice(0, 5)
            .map((l) => [
              l.postedOn,
              l.amount,
              l.description,
              l.reference ?? '',
            ]),
          rowCount: ofx.lines.length,
          suggestedMapping: {},
        };
      }
      const csv = await readBankCsvHeaders(bytes);
      return {
        format: 'csv',
        sha256: csv.sha256,
        headers: csv.headers,
        sample: csv.sample,
        rowCount: csv.rowCount,
        suggestedMapping: suggestBankCsvMapping(csv.headers, csv.sample),
      };
    } catch (error) {
      return refusal(error);
    }
  }

  /**
   * Parse the whole file first (a bad record refuses before anything is
   * stored), reserve its digest, scan the exact bytes, let the scanner login
   * attach them, then store the statement and its lines. The file's currency
   * (an OFX file's CURDEF; for a CSV, `currency` as the person declares it)
   * is checked by the database against the bank account's own currency.
   */
  async import(
    context: TrustedRequestContext,
    input: {
      company: string;
      bankAccountId: string;
      bytes: Buffer;
      mapping?: BankCsvMapping;
      currency: string;
    },
  ): Promise<BankImportResult> {
    let parsed: ParsedBankStatement;
    try {
      parsed =
        detectBankFileFormat(input.bytes) === 'ofx'
          ? parseBankOfx(input.bytes)
          : input.mapping
            ? await parseBankCsv(input.bytes, input.mapping)
            : (() => {
                throw new BankStatementRefusal(
                  'bank.invalidMapping',
                  'Map the columns first.',
                );
              })();
    } catch (error) {
      return refusal(error);
    }
    const file = randomUUID();
    await this.run(context, (c) =>
      c.query('SELECT platform.ledger_bank_reserve($1,$2,$3,$4,$5,$6)', [
        input.company,
        input.bankAccountId,
        file,
        parsed.sha256,
        parsed.format,
        parsed.format === 'ofx' ? parsed.currency : input.currency,
      ]),
    );
    const signal = AbortSignal.timeout(SCAN_TIMEOUT_MS);
    const verdict = await this.scanner.scan({
      bytes: Uint8Array.from(parsed.bytes),
      digest: parsed.sha256,
      contentType: parsed.format === 'ofx' ? 'application/x-ofx' : 'text/csv',
      signal,
    });
    signal.throwIfAborted();
    if (!verdict.clean || verdict.digest !== parsed.sha256)
      throw new BankStatementRefusal('bank.scanRefused');
    await this.scannerPool.query(
      'SELECT platform.ledger_bank_store_scanned($1,$2,$3,$4,$5,$6,$7)',
      [
        context.tenantId,
        context.environmentId,
        input.company,
        file,
        parsed.sha256,
        parsed.bytes,
        this.scanner.policyVersion,
      ],
    );
    const statement = randomUUID();
    return this.run(context, async (c) => {
      const answer = (
        await c.query<{ answer: BankImportResult }>(
          'SELECT platform.ledger_bank_import($1,$2,$3,$4,$5,$6,$7) AS answer',
          [
            input.company,
            file,
            statement,
            parsed.parser,
            JSON.stringify(parsed.mapping),
            JSON.stringify(parsed.lines),
            parsed.closing ? JSON.stringify(parsed.closing) : null,
          ],
        )
      ).rows[0]!.answer;
      return answer;
    });
  }

  async statements(
    context: TrustedRequestContext,
    company: string,
    bankAccountId: string | null = null,
  ) {
    return this.run(
      context,
      async (c) =>
        (
          await c.query<{
            statement_id: string;
            bank_account_id: string;
            period_from: string;
            period_to: string;
            line_count: number;
            unmatched_count: string;
            overlapping_statements: string[];
            withdrawn_by: string | null;
            withdrawn_at: Date | null;
          }>(
            "SELECT statement_id,bank_account_id,to_char(period_from,'YYYY-MM-DD') AS period_from," +
              "to_char(period_to,'YYYY-MM-DD') AS period_to,line_count,unmatched_count,overlapping_statements," +
              'withdrawn_by,withdrawn_at ' +
              'FROM platform.ledger_bank_statements_read($1,$2)',
            [company, bankAccountId],
          )
        ).rows,
    );
  }

  /** Statement lines with their match state; `unmatchedOnly` lists what is left. */
  async lines(
    context: TrustedRequestContext,
    company: string,
    filter: {
      bankAccountId?: string;
      statementId?: string;
      unmatchedOnly?: boolean;
    },
  ) {
    return this.run(
      context,
      async (c) =>
        (
          await c.query<{
            statement_id: string;
            line_number: number;
            posted_on: string;
            amount: string;
            description: string;
            reference: string | null;
            repeats_statement_id: string | null;
            repeats_line_number: number | null;
            match_id: string | null;
            match_state:
              'unmatched' | 'matched' | 'sourceChanged' | 'withdrawn';
          }>(
            "SELECT statement_id,line_number,to_char(posted_on,'YYYY-MM-DD') AS posted_on,amount::text AS amount," +
              'description,reference,repeats_statement_id,repeats_line_number,match_id,match_state ' +
              'FROM platform.ledger_bank_lines_read($1,$2,$3,$4)',
            [
              company,
              filter.bankAccountId ?? null,
              filter.statementId ?? null,
              !!filter.unmatchedOnly,
            ],
          )
        ).rows,
    );
  }

  /** Ranked suggestions for one statement line from the database's candidates. */
  async suggest(
    context: TrustedRequestContext,
    company: string,
    statementId: string,
    lineNumber: number,
    windowDays = 7,
  ) {
    return this.run(context, async (c) => {
      const line = (
        await c.query<{
          posted_on: string;
          amount: string;
          reference: string | null;
          description: string;
        }>(
          "SELECT to_char(posted_on,'YYYY-MM-DD') AS posted_on,amount::text AS amount,reference,description " +
            'FROM platform.ledger_bank_lines_read($1,NULL,$2,false) WHERE line_number=$3',
          [company, statementId, lineNumber],
        )
      ).rows[0];
      if (!line) throw new BankStatementRefusal('bank.unavailable');
      const candidates: MatchCandidate[] = (
        await c.query<{
          entry_id: string;
          line_number: number;
          entry_number: string;
          accounting_date: string;
          amount: string;
        }>(
          "SELECT entry_id,line_number,entry_number::text AS entry_number,to_char(accounting_date,'YYYY-MM-DD') AS accounting_date," +
            'amount::text AS amount FROM platform.ledger_bank_candidates($1,$2,$3,$4)',
          [company, statementId, lineNumber, windowDays],
        )
      ).rows.map((r) => ({
        entryId: r.entry_id,
        lineNumber: r.line_number,
        entryNumber: r.entry_number,
        accountingDate: r.accounting_date,
        amount: BigInt(r.amount),
      }));
      return {
        candidates,
        suggestions: suggestMatches(
          {
            amount: BigInt(line.amount),
            postedOn: line.posted_on,
            reference: line.reference,
            description: line.description,
          },
          candidates,
        ),
      };
    });
  }

  /** A person confirms: the journal lines must sum exactly to the statement line. */
  async confirm(
    context: TrustedRequestContext,
    company: string,
    statementId: string,
    lineNumber: number,
    journalLines: readonly { entryId: string; lineNumber: number }[],
  ): Promise<string> {
    return this.run(
      context,
      async (c) =>
        (
          await c.query<{ id: string }>(
            'SELECT platform.ledger_bank_match_confirm($1,$2,$3,$4) AS id',
            [
              company,
              statementId,
              lineNumber,
              JSON.stringify(
                journalLines.map((l) => ({
                  entryId: l.entryId,
                  lineNumber: l.lineNumber,
                })),
              ),
            ],
          )
        ).rows[0]!.id,
    );
  }

  /**
   * A person withdraws a statement with no live match, with a reason: it and
   * its lines are kept, marked withdrawn, and leave matching, the unmatched
   * list and the duplicate checks, so the corrected file can be imported.
   */
  async withdraw(
    context: TrustedRequestContext,
    company: string,
    statementId: string,
    reason: string,
  ) {
    await this.run(context, (c) =>
      c.query('SELECT platform.ledger_bank_statement_withdraw($1,$2,$3)', [
        company,
        statementId,
        reason,
      ]),
    );
  }

  /** A person ends a live match with a reason; both sides become matchable. */
  async unmatch(
    context: TrustedRequestContext,
    company: string,
    matchId: string,
    reason: string,
  ) {
    await this.run(context, (c) =>
      c.query('SELECT platform.ledger_bank_match_end($1,$2,$3)', [
        company,
        matchId,
        reason,
      ]),
    );
  }
}
