import type { Pool } from 'pg';
import {
  FIXED_ASSET_CAPABILITY_IDS,
  FIXED_ASSET_STEPS,
  type FixedAssetStep,
} from '../../domain/src/bookkeeping/fixed-assets.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { bankStepInputs, type BoundAction } from './bank-completion-review.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type { TaskInputReview } from './stock-setup-review.js';

/**
 * FIXED-ASSETS-WIRING-1: the review step of every fixed-asset Task on the
 * company page. It reads `platform.fixed_asset_review` as the signed-in
 * person (the pinned release, a live company, a fixed-asset permission; each
 * kind then needs its act's own) and shows, before anything is confirmed:
 *   - the register (every asset with its number, cost, depreciation to date,
 *     net book value and status), on every Task;
 *   - for a run, every asset and the amount the month posts, and it binds the
 *     digest of exactly those rows (the apply refuses
 *     `fixedAsset.reviewChanged` if anything changed since);
 *   - for a disposal, the cost, depreciation to date, proceeds and the gain or
 *     loss, which it binds (the engine refuses `fixedAsset.previewChanged`);
 *   - for a reversal (the run Task with an asset number), the posting it
 *     mirrors, under the same bound digest; for the accounts, each account
 *     as it resolves; for putting in service, the cost line.
 * A value the person typed that differs from what the review shows is refused
 * before anything can be confirmed.
 */

interface RegisterRow {
  readonly assetNumber: number | null;
  readonly description: string | null;
  readonly currency: string;
  readonly costShown: string;
  readonly accumulatedShown: string;
  readonly netShown: string;
  readonly status: string;
  readonly inService: string;
  readonly lifeMonths: number;
}

interface RunRow {
  readonly assetNumber: number | null;
  readonly description: string | null;
  readonly currency: string;
  readonly periodIndex: number;
  readonly status: string;
  readonly shown: string | null;
}

const refused = (message: string): TaskInputReview => ({
  kind: 'refused',
  message,
});

const PLAIN: Readonly<Record<string, string>> = Object.freeze({
  'ledger.unavailable':
    'You need a fixed asset permission in this company, and the company must be active.',
  'ledger.staleRelease': 'The application changed. Open the Task again.',
  'fixedAsset.permissionDenied':
    'You do not have the permission this fixed asset step needs.',
  'fixedAsset.accountsNotSet': 'Set the fixed asset accounts first.',
  'fixedAsset.invalidMonth': 'Type the month as YYYY-MM.',
  'fixedAsset.notPosted':
    'That month is not posted for this asset, so there is nothing to reverse.',
  'fixedAsset.disposed': 'That asset is already disposed of.',
  'fixedAsset.costLineRefused':
    'No such line: type the journal entry number and the line number of the asset cost.',
});

/** A ledger refusal of the review, in plain words. */
export function fixedAssetRefusal(message: string): string {
  const named = /\b((?:ledger|fixedAsset)\.[A-Za-z]+)(?::\s*(.*))?/u.exec(
    message,
  );
  if (!named) return 'The review could not be read. Try again.';
  const [, code, detail] = named;
  if (code === 'fixedAsset.assetUnknown')
    return `There is no asset number ${detail ?? ''} in this company.`;
  if (code === 'fixedAsset.accountUnknown')
    return `There is no account with code ${detail ?? ''} in this company.`;
  if (code === 'fixedAsset.amountInvalid')
    return `Not an amount in this currency: ${detail ?? ''}.`;
  return PLAIN[code!] ?? `This step cannot be reviewed (${code!}).`;
}

const number = (row: { assetNumber: number | null }) =>
  row.assetNumber === null ? 'unnumbered' : `#${String(row.assetNumber)}`;

/** The register as the review shows it: one line per asset. */
export function shownRegister(rows: readonly RegisterRow[] | null): string {
  if (rows === null) return 'Register: not shown (no permission to read it).';
  if (rows.length === 0) return 'Register: no assets yet.';
  return (
    'Register: ' +
    rows
      .map(
        (row) =>
          `${number(row)} ${row.description ?? ''} (in service ${row.inService}, ${String(row.lifeMonths)} months): cost ${row.costShown} ${row.currency}, depreciation to date ${row.accumulatedShown}, net ${row.netShown}, ${row.status}`,
      )
      .join('; ')
  );
}

const RUN_STATUS: Readonly<Record<string, string>> = Object.freeze({
  due: 'posts',
  posted: 'already posted',
  behind: 'an earlier month is not posted yet',
  future: 'month not reached yet',
  notInService: 'not in service yet',
  complete: 'fully depreciated',
  disposed: 'disposed',
});

/** Every asset of a run and what the month does to it. */
export function shownRun(month: string, rows: readonly RunRow[]): string {
  if (rows.length === 0) return `Depreciation for ${month}: no assets.`;
  return (
    `Depreciation for ${month}: ` +
    rows
      .map(
        (row) =>
          `${number(row)} ${row.description ?? ''}: ${row.status === 'due' || row.status === 'posted' ? `${row.shown ?? ''} ${row.currency} ` : ''}${RUN_STATUS[row.status] ?? row.status}`,
      )
      .join('; ')
  );
}

const ARGUMENTS: Readonly<Record<FixedAssetStep, readonly string[]>> =
  Object.freeze({
    accounts: [
      'accumulatedAccountCode',
      'expenseAccountCode',
      'disposalAccountCode',
    ],
    register: ['entryNumber', 'lineNumber', 'residual'],
    run: ['month', 'reverseAssetNumber'],
    dispose: ['assetNumber', 'date', 'proceeds'],
  });

const KIND: Readonly<Record<FixedAssetStep, string>> = Object.freeze({
  accounts: 'accounts',
  register: 'put',
  run: 'run',
  dispose: 'dispose',
});

export function fixedAssetTaskInputReview(pool: Pool) {
  const read = <T>(
    view: RequestRuntimeView,
    company: string,
    kind: string,
    args: Readonly<Record<string, string>>,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ r: T }>(
            'SELECT platform.fixed_asset_review($1,$2,$3,$4,$5) AS r',
            [
              company.toLowerCase(),
              view.release.releaseId.toLowerCase(),
              view.pointer.fence,
              kind,
              JSON.stringify(args),
            ],
          )
        ).rows[0]!.r,
    );
  return {
    suggestions: async () => null,
    async review(
      view: RequestRuntimeView,
      action: BoundAction,
      company: string,
      inputs: Readonly<Record<string, string>>,
    ): Promise<TaskInputReview | null> {
      let step: FixedAssetStep | undefined;
      let inputOf: Map<string, string> | null = null;
      for (const candidate of FIXED_ASSET_STEPS) {
        inputOf = bankStepInputs(
          view,
          action,
          FIXED_ASSET_CAPABILITY_IDS[candidate],
        );
        if (inputOf) {
          step = candidate;
          break;
        }
      }
      if (!step || !inputOf) return null;
      const args: Record<string, string> = {};
      for (const argument of ARGUMENTS[step]) {
        const input = inputOf.get(argument);
        const value = input ? inputs[input]?.trim() : undefined;
        if (value) args[argument] = value;
      }
      const at = (argument: string) => inputOf.get(argument);
      try {
        const register = await read<{ register: RegisterRow[] | null }>(
          view,
          company,
          'register',
          {},
        );
        const registerShown = shownRegister(register.register);
        const result = await read<Record<string, unknown>>(
          view,
          company,
          KIND[step],
          args,
        );
        const shown: Record<string, string> = {};
        const bound: Record<string, string> = {};
        const show = (argument: string, text: string) => {
          const input = at(argument);
          if (input) shown[input] = text;
        };
        if (step === 'run') {
          const digestInput = at('digest');
          if (!digestInput)
            return refused(
              'This step cannot carry the review code. Update the application first.',
            );
          const digest = String(result.digest);
          const typed = (inputs[digestInput] ?? '').trim();
          if (typed !== '' && typed !== digest)
            return refused(
              'Something changed since you reviewed this run. Review again: leave the review code empty and the review fills it.',
            );
          const reverse = args.reverseAssetNumber;
          if (Number(result.due) === 0 && !reverse)
            return refused(
              `Nothing is due for ${String(result.month)}. ${shownRun(String(result.month), result.rows as RunRow[])}`,
            );
          if (result.closed === true)
            return refused(
              `${String(result.month)} is closed or before the books start. Reopen the books to post it; nothing is posted into another month.`,
            );
          bound[digestInput] = digest;
          show(
            'digest',
            shownRun(String(result.month), result.rows as RunRow[]),
          );
          show('month', registerShown);
          if (reverse) {
            const undo = await read<Record<string, unknown>>(
              view,
              company,
              'reverse',
              { assetNumber: reverse, month: String(result.month) },
            );
            show(
              'reverseAssetNumber',
              `Instead of the run: reverses asset #${String(undo.assetNumber)} month ${String(undo.periodIndex)} on ${String(undo.periodEnd)}: debit ${String(undo.accumulatedCode)} ${String(undo.amount)}, credit ${String(undo.expenseCode)} ${String(undo.amount)} ${String(undo.currency)}`,
            );
          }
        } else if (step === 'dispose') {
          const gainInput = at('expectedGain');
          if (!gainInput)
            return refused(
              'This step cannot carry the gain or loss. Update the application first.',
            );
          const gain = String(result.gain);
          const typed = (inputs[gainInput] ?? '').trim();
          if (typed !== '' && typed !== gain)
            return refused(
              `The gain or loss is ${gain}, not ${typed}. Leave it empty: the review fills it.`,
            );
          bound[gainInput] = gain;
          show(
            'expectedGain',
            `Cost ${String(result.cost)}, depreciation to date ${String(result.accumulated)}, proceeds ${String(result.proceeds)} ${String(result.currency)}: ${gain.startsWith('-') ? `loss ${gain.slice(1)}` : `gain ${gain}`} to account ${String(result.disposalCode)}`,
          );
          show('assetNumber', registerShown);
        } else if (step === 'accounts') {
          const slots = (result.accounts ?? []) as {
            slot: string;
            code: string;
            label: string;
            kind: string;
          }[];
          const argumentOf: Readonly<Record<string, string>> = {
            accumulated: 'accumulatedAccountCode',
            expense: 'expenseAccountCode',
            disposal: 'disposalAccountCode',
          };
          for (const slot of slots)
            show(
              argumentOf[slot.slot]!,
              `${slot.code} · ${slot.label} · ${slot.kind.split('.').at(-1) ?? slot.kind}`,
            );
        } else {
          show(
            'entryNumber',
            `Cost line dated ${String(result.date)}: account ${String(result.accountCode)} (${String(result.accountKind).split('.').at(-1)}), ${result.side === 'D' ? 'debit' : 'credit'} ${String(result.cost)} ${String(result.currency)}; residual ${String(result.residual)}`,
          );
          show('description', registerShown);
        }
        return { kind: 'reviewed', inputs: bound, shown };
      } catch (error) {
        return refused(
          fixedAssetRefusal(error instanceof Error ? error.message : ''),
        );
      }
    },
  };
}
