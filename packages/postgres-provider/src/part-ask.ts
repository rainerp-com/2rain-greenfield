/**
 * PARTS-2 PRESS: the one place where a press is asked for its part. Whoever
 * writes is asked behind the row of the live version, in the transaction that
 * writes (`write-fence.ts`, `record-state-move.ts`, `record-creation-occurrences
 * .ts`), and every transaction of a request once more before it commits
 * (`request-context.ts`): so a writer that knows nothing of parts is asked too,
 * also one whose function takes a lock of its own and shares nothing.
 *
 * `north_star_internal.part_press` shares that row and only then reads. Whoever begins or
 * ends a part takes it alone and changes it, so he waits for whoever was here
 * first, and whoever comes after him reads what he wrote. At the end it does not
 * wait in a queue: this transaction holds rows that somebody before it in the
 * queue may want.
 */
import type { PoolClient } from 'pg';

import { partsHaveWidth } from '../../canonical-model/src/engine-parts.js';
import {
  PartBusyError,
  partLedgerNow,
  partPressNow,
  partRefusal,
  pressesAround,
  type PartFurther,
  type PartLedger,
  type PartOfAct,
  type PartPress,
} from '../../runtime/src/part-press.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';

interface Ask {
  readonly acts: readonly string[];
  readonly companies: readonly string[] | null;
  /** The acts of the press that made it, for what was made and not pressed. */
  readonly by?: readonly string[];
}

/** The lock could not be had, or the picture is older than the change. */
const MOVED = new Set(['55P03', '40001']);
/** A transaction that looked before somebody changed the row of the live version
 * may not share it any more. It saves nothing, and is done again from the start. */
export function olderPictureOfParts(error: unknown): never {
  const { code } = (error ?? {}) as { readonly code?: unknown };
  if (partsHaveWidth() && error instanceof Error && MOVED.has(String(code)))
    throw new PartBusyError({ cause: error });
  throw error;
}

/** What these acts are of in these companies, once for each set of companies. */
const partsOf = async (
  client: PoolClient,
  acts: readonly string[],
  companies: readonly string[] | null,
  atEnd: boolean,
): Promise<readonly PartOfAct[]> =>
  (
    await client
      .query<PartOfAct>(
        'SELECT act,part,label,finishes,state FROM north_star_internal.part_press($1::text[],$2::uuid[],$3)',
        [acts, companies, atEnd],
      )
      .catch(olderPictureOfParts)
  ).rows;

async function require(
  client: PoolClient,
  asks: readonly Ask[],
  atEnd = false,
): Promise<void> {
  const together = new Map<string, Ask[]>();
  for (const ask of asks) {
    const key = ask.companies ? [...ask.companies].sort().join() : '';
    together.set(key, [...(together.get(key) ?? []), ask]);
  }
  for (const some of together.values()) {
    const acts = new Set(some.flatMap(({ acts, by = [] }) => [...acts, ...by]));
    if (!acts.size) continue;
    const found = await partsOf(
      client,
      [...acts].sort(),
      some[0]!.companies,
      atEnd,
    );
    if (!found.length) continue;
    for (const { acts: asked, by } of some) {
      const refused = partRefusal(found, asked, by);
      if (refused) throw refused;
    }
  }
}

const saidBy = (press: PartPress): Ask[] =>
  press.answered || press.companies === undefined
    ? []
    : [{ acts: press.acts, companies: press.companies, by: press.because }];
const actsAround = (press: PartPress): readonly string[] =>
  pressesAround(press).flatMap(({ acts, because }) => [...acts, ...because]);

/** Behind the fence: the press that writes, and those it stands inside of. */
export async function askPressOfParts(client: PoolClient): Promise<void> {
  const asks = pressesAround().flatMap(saidBy);
  if (asks.length) await require(client, asks);
}

/** One more thing that the press under way does, in the company it does it in.
 * Within one transaction each is asked once; at its end all are asked again. */
async function askFurther(
  client: PoolClient,
  further: Omit<PartFurther, 'by'>,
): Promise<void> {
  const by = partPressNow();
  // Nothing is asked, or it is a try-out of a version that is not live.
  if (!by || by.answered || !further.acts.length) return;
  const ledger = partLedgerNow();
  const key = JSON.stringify([
    further.acts,
    further.company,
    further.made && actsAround(by),
  ]);
  if (ledger?.further.has(key)) return;
  await require(client, [askOf({ ...further, by })]);
  ledger?.further.set(key, { ...further, by });
}
const askOf = ({ acts, company, made, by }: PartFurther): Ask => ({
  acts,
  companies: company === null ? null : [company],
  ...(made && { by: actsAround(by) }),
});

type Catalog = ReturnType<typeof parsePinnedOperationCatalog>;
const live = ({ lifecycle }: RegisteredOperationDefinition) =>
  lifecycle !== 'retired';

/** A record was made, by whatever made it: what makes such a record by hand. */
export async function askMadeOfParts(
  client: PoolClient,
  entityId: string,
  company: string,
): Promise<void> {
  const by = partPressNow();
  if (!by || by.answered) return;
  await askFurther(client, {
    acts: parsePinnedOperationCatalog(by.view.projections.operation.payload)
      .filter(
        (one) =>
          live(one) &&
          one.effect.kind === 'createRecordEffect' &&
          one.effect.entity.targetId === entityId,
      )
      .map(({ operationId }) => operationId),
    company,
    made: true,
  });
}

/** A record is moved: by its own act, by a step of another one's button, or by
 * an engine, which then does what the act of that very move does. */
export async function askMoveOfParts(
  client: PoolClient,
  operationId: string,
  catalog: Catalog,
  move: {
    readonly entityId: string;
    readonly stateFieldId: string;
    readonly fromStateId: string;
    readonly toStateId: string;
    readonly legalEntityId: string | null;
  },
): Promise<void> {
  if (!partPressNow()) return;
  const own = catalog.find((one) => one.operationId === operationId);
  const same =
    own?.effect.kind === 'transitionStateEffect'
      ? []
      : catalog.filter(
          (one) =>
            live(one) &&
            one.effect.kind === 'transitionStateEffect' &&
            one.effect.entity.targetId === move.entityId &&
            one.effect.stateFieldId === move.stateFieldId &&
            one.effect.fromStateId === move.fromStateId &&
            one.effect.toStateId === move.toStateId,
        );
  await askFurther(client, {
    acts: [operationId, ...same.map((one) => one.operationId)],
    company: move.legalEntityId,
    made: false,
  });
}

/** An act that is done inside another press and does not come in by a door. */
export const askActOfParts = (
  client: PoolClient,
  operationId: string,
  company: string | null,
): Promise<void> =>
  askFurther(client, { acts: [operationId], company, made: false });

/** Somebody asks a colleague for a yes to an act: what its part would not let
 * through is not asked for. Behind the fence of whoever files the request. */
export const askBeforeAsking = async (
  client: PoolClient,
  operationId: string,
  company: string | null,
): Promise<void> => {
  if (partsHaveWidth())
    await require(client, [
      { acts: [operationId], companies: company === null ? null : [company] },
    ]);
};

/** Before the transaction commits: all that was done in it. */
export async function settleParts(
  client: PoolClient,
  ledger: PartLedger,
): Promise<void> {
  const presses = new Set([
    ...pressesAround(),
    ...[...ledger.presses].flatMap((one) => pressesAround(one)),
  ]);
  const asks = [
    ...[...presses].flatMap((press) =>
      press.answered
        ? []
        : [
            {
              acts: press.acts,
              companies: press.companies ?? null,
              by: press.because,
            },
          ],
    ),
    ...[...ledger.further.values()].map(askOf),
  ];
  if (asks.length) await require(client, asks, true);
}

/** Whether every one of these acts may be done here now, for a page that draws
 * its buttons. The press asks again. */
export async function partsStand(
  client: PoolClient,
  acts: readonly string[],
  company: string | null,
): Promise<ReadonlySet<string>> {
  const found = await client.query<PartOfAct>(
    'SELECT act,part,label,finishes,state FROM north_star_internal.part_acts($1::text[],$2::uuid[])',
    [acts, company === null ? null : [company]],
  );
  return new Set(acts.filter((act) => partRefusal(found.rows, [act]) === null));
}
