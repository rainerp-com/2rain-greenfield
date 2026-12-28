import {
  billStagesOf,
  chosenBillStages,
  listOr,
  type BillStage,
} from '../../canonical-model/src/bill-stages.js';
import {
  takenAsClosing,
  unmarkedMoves,
} from '../../canonical-model/src/billed-moves.js';

/**
 * BILL-LINES-STAGE-1: the one choice "Billed in these stages" of a button that
 * bills lines or clocked time, for the Customize forms, the assistant, the
 * author's preview and the approver's text. It is stored as the limit such a
 * button could always carry (`gate`).
 */
export const BILL_STAGES_HINT =
  'Tick the stages in which it is billed. A draft made in one of them can be issued only while the record is in one of them. Tick none to bill in every stage except one the record is cancelled in: a stage no action leaves, with the meaning Blocked, or one reached only by actions marked as cancelling.';

/** The stages of the Builder's own record with planned stock. */
const PLANNED = ['Draft', 'Open', 'Closed', 'Cancelled'] as const;
export const PLANNED_STAGES: readonly BillStage[] = PLANNED.map((label) => ({
  id: label,
  label,
  cancelled: label === 'Cancelled',
  blockedEnd: label === 'Cancelled',
  unmarkedEnd: false,
}));
export const PLANNED_STAGE_LABELS = PLANNED;

/** Stages the Builder's forms name by their labels, as the member stores them. */
export const stageIdsOf = (
  stages: readonly BillStage[] | undefined,
  labels: readonly string[] | undefined,
): readonly string[] | undefined =>
  // An unlisted label stays as it is, so `chosenStages` refuses it.
  labels?.map(
    (label) => stages?.find((stage) => stage.label === label)?.id ?? label,
  );
export const stageLabelsOf = (
  stages: readonly BillStage[],
  ids: readonly string[],
): readonly string[] =>
  stages.filter(({ id }) => ids.includes(id)).map(({ label }) => label);

const quoted = (stages: readonly BillStage[]) =>
  listOr(stages.map((stage) => `“${stage.label}”`));

/** The chosen stages in the lifecycle's order, or the sentence that says why not. */
export function chosenStages(
  stages: readonly BillStage[] | undefined,
  chosen: readonly string[] | undefined,
): readonly string[] | undefined {
  if (!chosen?.length) return undefined;
  if (chosen.some((id) => !stages?.some((stage) => stage.id === id)))
    throw new Error(
      stages?.length
        ? `Choose listed stages in which it is billed: ${stages.map((s) => s.label).join(', ')}.`
        : 'This record has no stages: it can always be billed.',
    );
  return stages!.filter(({ id }) => chosen.includes(id)).map(({ id }) => id);
}

/** What the author reads beside the preview; empty for a record without stages. */
export function billStagesSentence(
  stages: readonly BillStage[] | undefined,
  chosen: readonly string[] | undefined,
): string {
  if (!stages?.length) return '';
  if (chosen?.length)
    return `Billed only while the record is ${quoted(stages.filter((s) => chosen.includes(s.id)))}.`;
  const cancelled = stages.filter((s) => s.cancelled);
  const unmarked = stages.filter((s) => s.unmarkedEnd);
  return [
    cancelled.length
      ? `Billed in every stage except ${quoted(cancelled)}.`
      : 'Billed in every stage.',
    ...blockedWords(cancelled),
    ...(unmarked.length ? [unmarkedWords(unmarked)] : []),
  ].join(' ');
}
/** Said plainly: such a stage may be a finish with something still owed. */
const blockedWords = (cancelled: readonly BillStage[]): string[] => {
  const blocked = cancelled.filter((s) => s.blockedEnd);
  return blocked.length
    ? [
        `${quoted(blocked)} counts as cancelled because it is a last stage marked Blocked, also for records already in it: what is still owed there is not billed by a button. To bill it there, choose the stages.`,
      ]
    : [];
};
const unmarkedWords = (stages: readonly BillStage[]) =>
  `No action leaves ${quoted(stages)}, and nothing says whether that is a finish or a cancellation, so it is billed there too.`;

interface Definition {
  readonly documentGenerations?:
    | readonly {
        readonly operationId: string;
        readonly label: string;
        readonly sourceEntityId: string;
        readonly gateStateIds?: readonly string[] | undefined;
        readonly target: { readonly kind: string };
      }[]
    | undefined;
  readonly entities: readonly unknown[];
}

/** BILLED-STANDS-1: which marks decide whether billed work is held or asked
 * about; without them its move only tells what is billed. */
const markWords = (
  definition: Definition,
  entityId: string,
  type: string,
): string[] =>
  unmarkedMoves(definition, entityId).map(({ would, from, to }) =>
    would === 'closes'
      ? `A ${type} billed in part goes from “${from}” to “${to}” after only being told what is not billed, because “${to}” is not marked Success and an action leads on from it. Marked Success, it asks why the rest will never be billed.`
      : `A ${type} with an issued bill goes back from “${from}” to “${to}” after only being told of that bill, because “${from}” is not marked In progress. Marked In progress, that is refused until the bill is taken back.`,
  );

/** The record types that a price rule charges, and those their lines are of. */
function chargedTypes(definition: Definition): readonly string[] {
  type Row = Readonly<Record<string, unknown>>;
  const of = (key: string) =>
    ((definition as unknown as Row)[key] as readonly Row[] | undefined) ?? [];
  const target = (value: unknown) =>
    String((value as Row | undefined)?.targetId ?? value ?? '');
  const billed = of('billingPlans').flatMap((plan) => {
    const query = (plan.bindings as Row | undefined)?.evidenceQueryId;
    const found = of('queries').find((one) => one.queryId === query);
    return found ? [target(found.sourceEntity)] : [];
  });
  return [
    ...new Set([
      ...billed,
      ...of('relations').flatMap((one) =>
        one.ownership === 'parentScopedChild' &&
        billed.includes(target(one.sourceEntity))
          ? [target(one.targetEntity)]
          : [],
      ),
    ]),
  ];
}

/** For the approver: where a change starts or stops the billing of a stage. */
export function billStageChanges(from: Definition, to: Definition): string[] {
  const said: string[] = [];
  const marks = new Set<string>();
  for (const button of to.documentGenerations ?? []) {
    if (button.target.kind !== 'bill') continue;
    const stages = billStagesOf(to, button.sourceEntityId);
    if (!stages.length) continue;
    const type = `“${String(
      (
        to.entities.find(
          (e) =>
            (e as { entityId?: string }).entityId === button.sourceEntityId,
        ) as { label?: string } | undefined
      )?.label ?? button.sourceEntityId,
    )}”`;
    const known = markWords(from, button.sourceEntityId, type);
    for (const words of markWords(to, button.sourceEntityId, type))
      if (!known.includes(words)) marks.add(words);
    const name = `“${button.label}”`;
    const before = from.documentGenerations?.some(
      (g) => g.operationId === button.operationId,
    )
      ? billStagesOf(from, button.sourceEntityId)
      : null;
    if (chosenBillStages(button)) {
      const added = stages.filter(
        ({ id }) =>
          before &&
          button.gateStateIds?.length &&
          !button.gateStateIds.includes(id) &&
          !before.some((s) => s.id === id),
      );
      if (added.length)
        said.push(
          `${name} does not bill a ${type} that is ${quoted(added)}: the stages it bills in were chosen before.`,
        );
      continue;
    }
    const cancelled = stages.filter((s) => s.cancelled);
    if (!before) {
      if (cancelled.length)
        said.push(
          `${name} bills a ${type} in every stage except ${quoted(cancelled)}.`,
          ...blockedWords(cancelled),
        );
      const unmarked = stages.filter((s) => s.unmarkedEnd);
      if (unmarked.length) said.push(`${name}: ${unmarkedWords(unmarked)}`);
      continue;
    }
    const was = (id: string) => before.find((s) => s.id === id);
    const stopped = cancelled.filter(({ id }) => !was(id)?.cancelled);
    if (stopped.length)
      said.push(
        `${name} does not bill a ${type} that is ${quoted(stopped)}: that is a cancelled record. A draft made before stays, but can no longer be issued, and what was issued stays billed.`,
        ...blockedWords(stopped),
      );
    const again = stages.filter((s) => !s.cancelled && was(s.id)?.cancelled);
    if (again.length)
      said.push(`${name} bills a ${type} that is ${quoted(again)} again.`);
  }
  // CANCELLED-CHARGES-1: where the design cannot tell filed from taken up.
  for (const entity of chargedTypes(to)) {
    const known = takenAsClosing(from, entity);
    for (const label of takenAsClosing(to, entity))
      if (!known.includes(label))
        said.push(
          `“${label}” counts as closed: only a cancelled record comes to it, and only a cancelling action leads on. So price rules charge nothing there. Marked In progress, they charge again from the moment a record comes to it.`,
        );
  }
  return [...said, ...marks];
}
