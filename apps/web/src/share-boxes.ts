import {
  BILL_SHARES,
  nextShare,
  percentText,
  shareMoney,
  shareRefusal,
  typedPercent,
  type BilledShares,
} from '../../../packages/canonical-model/src/bill-share.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import type { LineShares } from '../../../packages/postgres-provider/src/billed-shares-read.js';
import { billButtonsOf } from '../../../packages/runtime/src/bill-stages.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { UnbilledLinesGateway } from './bill-stage-words.js';

/**
 * EVERY-LINKED-1: a button that bills lines in shares asks, for each line that
 * has something left, up to which percent it is billed now. The boxes are the
 * page's own, as those of Take are (`take-quantities.ts`): the percent is a
 * figure of the bill, never of the line it bills. The press checks each one
 * again under its lock.
 */
type Action = SurfaceComposition['actions'][number];
type Page = { readonly entityId: string; readonly recordId: string };
/** Not a canonical ID, so no declared input can carry it. */
const BOX = 'bill-share.';
const lineOf = (inputId: string) =>
  inputId.startsWith(BOX) ? inputId.slice(BOX.length) : null;
const boxesOf = (action: Action) =>
  action.inputs.flatMap(({ inputId }) =>
    lineOf(inputId) === null ? [] : [inputId as string],
  );

const sum = (line: LineShares, drafts: boolean): BilledShares =>
  line.bills
    .filter((bill) => drafts || bill.number !== null)
    .reduce(
      (all, bill) => ({
        percent: all.percent + bill.percent,
        minor: all.minor + bill.minor,
        depositMinor: all.depositMinor + bill.depositMinor,
      }),
      { percent: 0n, minor: 0n, depositMinor: 0n },
    );

async function linesOf(
  view: RequestRuntimeView,
  gateway: UnbilledLinesGateway | undefined,
  action: Action,
  company: string | null,
  record: Page,
) {
  const [step] = action.steps;
  const button =
    step && action.steps.length === 1 && !action.rows
      ? billButtonsOf(view, record.entityId).find(
          ({ operationId, target }) =>
            operationId === step.operation.targetId &&
            target.kind === 'bill' &&
            target.lines.kind === 'relation' &&
            target.lines.share !== undefined,
        )
      : undefined;
  if (!button) return null;
  return {
    lines: company
      ? ((await gateway
          ?.shares?.(view, company, button, record.recordId)
          .catch(() => null)) ?? null)
      : null,
  };
}

/** The step's action with a box per line; null for every other step. */
export async function offerShareBoxes(
  view: RequestRuntimeView,
  gateway: UnbilledLinesGateway | undefined,
  action: Action,
  company: string | null,
  record: Page,
): Promise<{ action: Action; inputs: Record<string, string> } | null> {
  if (action.inputs.length) return null;
  const found = await linesOf(view, gateway, action, company, record);
  if (!found) return null;
  if (!found.lines)
    return {
      action: {
        ...action,
        description: `${action.description} What is billed so far is not shown to you, so you cannot say how much to bill now. Ask somebody who may read these lines and their bills.`,
      },
      inputs: {},
    };
  const open = found.lines.filter(
    (line) =>
      line.agreedMinor > 0n && sum(line, false).minor < line.agreedMinor,
  );
  if (!open.length) return null;
  const boxes = open.map((line) => {
    const issued = sum(line, false);
    const all = sum(line, true);
    const money = (minor: bigint) =>
      `${line.currency ? `${line.currency} ` : ''}${shareMoney(minor)}`;
    return {
      inputId: `${BOX}${line.lineId}`,
      label: `${line.name} · bill up to how many percent of ${money(line.agreedMinor)}? · ${percentText(issued.percent)} % billed, ${money(issued.minor)} · at most ${percentText(1_000_000n - issued.percent)} % more, ${money(line.agreedMinor - issued.minor)}`,
      value: all.minor > issued.minor ? percentText(all.percent) : '',
    };
  });
  return {
    action: {
      ...action,
      description: `${action.description} An empty box bills nothing more of its line.`,
      inputs: boxes.map((box, index) => ({
        inputId: box.inputId as Action['inputs'][number]['inputId'],
        label: box.label,
        type: 'quantity' as const,
        required: false,
        orderKey: (index + 1) * 10,
      })),
    },
    inputs: Object.fromEntries(
      boxes.filter((box) => box.value).map((box) => [box.inputId, box.value]),
    ),
  };
}

/** What is wrong with the typed percents, by box, on figures read now. */
export async function shareProblems(
  view: RequestRuntimeView,
  gateway: UnbilledLinesGateway | undefined,
  action: Action,
  company: string | null,
  record: Page,
  typed: Readonly<Record<string, string>>,
): Promise<ReadonlyMap<string, string>> {
  const problems = new Map<string, string>();
  const boxes = boxesOf(action);
  if (!boxes.length) return problems;
  if (boxes.every((box) => !typed[box])) {
    problems.set(boxes[0]!, 'Type a percent for at least one line.');
    return problems;
  }
  const found = await linesOf(view, gateway, action, company, record);
  for (const box of boxes) {
    if (!typed[box]) continue;
    const percent = typedPercent(typed[box]);
    if ('problem' in percent) {
      problems.set(box, percent.problem);
      continue;
    }
    const line = found?.lines?.find((one) => one.lineId === lineOf(box));
    // Unreadable now: the press still checks every percent.
    if (!line) continue;
    const billed = sum(line, false);
    const next = nextShare({ ...line, upTo: percent.upTo }, billed);
    if (next.kind === 'refused')
      problems.set(box, `It ${shareRefusal(next.why, billed)}`);
  }
  return problems;
}

/** The press's `shares` input: every filled box, exactly as reviewed. */
export function typedShares(
  action: Action,
  typed: Readonly<Record<string, string>>,
): Record<string, { lineId: string; upTo: string }[]> {
  const boxes = boxesOf(action);
  return boxes.length
    ? {
        [BILL_SHARES]: boxes.flatMap((box) =>
          typed[box] ? [{ lineId: lineOf(box)!, upTo: typed[box] }] : [],
        ),
      }
    : {};
}
