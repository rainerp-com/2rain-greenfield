import { absentInputs } from '../../canonical-model/src/parts-away.js';
import { PROJECTION_FAMILY_IDS } from './protocol.js';

/**
 * BOOKS-PARTS-1: the catalogues of a release without what its design did not
 * place (`placed-things.ts`): operations, queries and pages are there, retired,
 * and no menu leads to them. Every reader refuses what is retired already, an
 * older one too.
 */
type Row = Readonly<Record<string, unknown>>;
interface Plan {
  readonly familyId: string;
  readonly payload: unknown;
}
const LISTS: Readonly<Record<string, readonly [string, string]>> = {
  [PROJECTION_FAMILY_IDS.operationCatalog]: ['operations', 'operationId'],
  [PROJECTION_FAMILY_IDS.queryCatalog]: ['queries', 'queryId'],
  [PROJECTION_FAMILY_IDS.surfaceManifest]: ['surfaces', 'surfaceId'],
};

/** The catalogues that say of each thing whether it is retired. */
export const LISTED_FAMILIES: ReadonlySet<string> = new Set(Object.keys(LISTS));

/** The menu without them; a group that has nothing left goes too. */
const pruned = (entries: readonly Row[], closed: ReadonlySet<string>): Row[] =>
  entries.flatMap((entry) => {
    if (!Array.isArray(entry.children))
      return closed.has(String(entry.surfaceId)) ? [] : [entry];
    const children = pruned(entry.children as readonly Row[], closed);
    return children.length ? [{ ...entry, children }] : [];
  });

/** Whether anything in it is, by its ID, one of these. */
const names = (value: unknown, closed: ReadonlySet<string>): boolean =>
  typeof value === 'string'
    ? closed.has(value)
    : typeof value === 'object' &&
      value !== null &&
      Object.values(value).some((one) => names(one, closed));

const discovered = (payload: Row, closed: ReadonlySet<string>): Row => {
  const open = (id: unknown) => !closed.has(String(id));
  const { reversibility } = payload as {
    readonly reversibility?: { readonly operations: readonly Row[] };
  };
  return {
    ...payload,
    operations: (payload.operations as readonly Row[]).filter(
      ({ operationId }) => open(operationId),
    ),
    queries: (payload.queries as readonly Row[]).filter(({ queryId }) =>
      open(queryId),
    ),
    surfaces: (payload.surfaces as readonly string[]).filter(open),
    ...(payload.listPresets !== undefined && {
      listPresets: (payload.listPresets as readonly Row[]).filter(
        ({ queryId }) => open(queryId),
      ),
    }),
    ...(reversibility && {
      reversibility: {
        ...reversibility,
        operations: reversibility.operations.filter(({ operationId }) =>
          open(operationId),
        ),
      },
    }),
  };
};

export const withoutUnplaced = <P extends Plan>(
  plans: readonly P[],
  closed: ReadonlySet<string>,
  /** The same with the records nobody can open or make (`untriedOf`). */
  untried: ReadonlySet<string>,
): P[] =>
  plans.map((plan) => {
    const payload = plan.payload as Row;
    // The assistant is told of nothing that is not there.
    if (plan.familyId === PROJECTION_FAMILY_IDS.agentDiscovery)
      return { ...plan, payload: discovered(payload, closed) };
    // Nothing is tried out that the release does not have.
    if (plan.familyId === PROJECTION_FAMILY_IDS.verificationPlan)
      return {
        ...plan,
        payload: {
          ...payload,
          scenarios: (payload.scenarios as readonly Row[]).filter(
            (scenario) => !names(scenario, untried),
          ),
        },
      };
    const [list, idOf] = LISTS[plan.familyId] ?? [];
    if (!list || !idOf) return plan;
    const navigation = payload.navigation as Row | undefined;
    return {
      ...plan,
      payload: {
        ...payload,
        [list]: (payload[list] as readonly Row[]).map((one) =>
          closed.has(String(one[idOf]))
            ? { ...one, lifecycle: 'retired' }
            : one,
        ),
        ...(navigation && {
          navigation: {
            ...navigation,
            entries: pruned(navigation.entries as readonly Row[], closed),
          },
        }),
      },
    };
  });

/** The same catalogue as the whole design gives it, for whoever compares a release
 * with its declarations. */
export function asWhole(
  familyId: string,
  payload: Row,
  closed: ReadonlySet<string>,
): Row {
  const [list, idOf] = LISTS[familyId] ?? [];
  return !list || !idOf || !closed.size
    ? payload
    : {
        ...payload,
        [list]: (payload[list] as readonly Row[]).map((one) =>
          closed.has(String(one[idOf])) ? { ...one, lifecycle: 'active' } : one,
        ),
      };
}

/** Whether it has something that its design did not place: asked of a release
 * when it is first stored, by the parts of that day. */
export const hasUnplaced = (
  familyId: string,
  payload: Row,
  closed: ReadonlySet<string>,
): boolean => {
  const [list, idOf] = LISTS[familyId] ?? [];
  return (
    !!list &&
    !!idOf &&
    (payload[list] as readonly Row[]).some(
      (one) => closed.has(String(one[idOf])) && one.lifecycle !== 'retired',
    )
  );
};

const WRITES: ReadonlySet<unknown> = new Set([
  'createRecordEffect',
  'updateRecordEffect',
]);
/** PARTS-1: every write of a record is told what is not there, by name, and what
 * the program fills in for it. */
export const withAbsentInputs = <P extends Plan>(
  plan: P,
  /** The whole design, which still has their names. */
  design: unknown,
): P => {
  const payload = plan.payload as Row;
  const known = new Map<string, ReturnType<typeof absentInputs>>();
  const absentOf = (entityId: string) => {
    const found = known.get(entityId) ?? absentInputs(design, entityId);
    known.set(entityId, found);
    return found;
  };
  return {
    ...plan,
    payload: {
      ...payload,
      operations: (payload.operations as readonly Row[]).map((one) => {
        const effect = one.effect as Row;
        const entity = effect.entity as Row | undefined;
        // What a move asks may offer an answer that is not there; a box that is
        // not there is asked by no move (`stillNamed`).
        const asked = effect.kind === 'transitionStateEffect';
        if (
          !one.inputContract ||
          !entity ||
          !(asked || WRITES.has(effect.kind))
        )
          return one;
        const { writableFieldIds: asks } = one.inputContract as {
          readonly writableFieldIds: readonly string[];
        };
        const absent = absentOf(String(entity.targetId)).filter(
          (missing) =>
            !asked || ('options' in missing && asks.includes(missing.fieldId)),
        );
        return absent.length
          ? {
              ...one,
              inputContract: {
                ...(one.inputContract as Row),
                absentInputs: absent,
              },
            }
          : one;
      }),
    },
  };
};
