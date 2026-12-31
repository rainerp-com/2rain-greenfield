/**
 * WEAR-1: how equipment wears, behind the catalogue: for one asset, or for what
 * is put in service on an account from now on. The register works out every
 * month and asks the right (`fixed_asset_review`, migration `ways_of_wear`);
 * this half reads its answer to the person and gives it their yes through the
 * operation that puts an asset in service. It names no way of wear.
 */
import type { Pool } from 'pg';

import { FIXED_ASSET_CAPABILITY_IDS } from '../../canonical-model/src/fixed-asset-capabilities.js';
import { finishMoney } from '../../canonical-model/src/stock-finish.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { fixedAssetRefusal } from './fixed-asset-review.js';
import { ledgerOwnerType } from './ledger-owner-type.js';
import { recordChoices } from './record-choices.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type {
  StepAnswers,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';
import {
  WEAR_REFUSALS,
  wearTable,
  wearWords,
  type WearTold,
} from './wear-words.js';

/** The way before the last change of an asset, as the register calls it. */
const BEFORE = '-';
interface Asked {
  readonly ways: readonly { readonly id: string; readonly label: string }[];
  readonly accounts: readonly {
    readonly code: string;
    readonly label: string;
    /** Null where nothing else was chosen for it. */
    readonly now: WearTold | null;
  }[];
  /** Of the asset that the record is. */
  readonly number: string | null;
}
interface Plan {
  readonly revision: number;
  readonly digest: string;
  readonly name: string;
  readonly now: WearTold;
  readonly becomes: WearTold;
  readonly from: string;
  readonly halfMonths: number | null;
  readonly takesBack?: number | null;
  // An account.
  readonly inUse?: number;
  readonly example?: readonly string[];
  // An asset.
  readonly number?: string;
  readonly currency?: string;
  readonly scale?: number;
  readonly opening?: string;
  readonly before?: readonly string[];
  readonly after?: readonly string[];
}
/** What the example costs: 1,000.00 over five years. */
const EXAMPLE = 100_000n;

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const whyNot = (
  error: unknown,
  said?: { readonly wearHalfFirst: string | null },
): StepRefused => {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 4;
    at = at.cause, depth += 1
  ) {
    const code = /^(ledger|fixedAsset|calendar)\.([A-Za-z]+)/u.exec(at.message);
    if (!code) continue;
    if (['unavailable', 'permissionDenied'].includes(code[2]!))
      return refused('notAllowed');
    if (/^(?:reviewChanged|stale)/u.test(code[2]!)) return refused('changed');
    // Empty counts as no: refused so, the asset has half already.
    if (code[2] === 'halfBooked' && said?.wearHalfFirst === null)
      return refused('refused', WEAR_REFUSALS.halfUnsaid);
    return refused('refused', fixedAssetRefusal(at.message));
  }
  throw error;
};

export function wearEngine(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
}): StepEngine {
  const { pool, operationGateway, mediation, queryGateway } = options;
  const operationOf = (view: RequestRuntimeView): string | undefined =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'registeredCapabilityEffect' &&
        effect.capability.targetId === FIXED_ASSET_CAPABILITY_IDS.register,
    )?.operationId;
  const ask = async <T>(
    view: RequestRuntimeView,
    company: string,
    kind: 'wearAsked' | 'wear',
    args: Readonly<Record<string, string | null>>,
  ): Promise<T> =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ told: T }>(
            'SELECT platform.fixed_asset_review($1,$2,$3,$4,$5) AS told',
            [
              company,
              view.release.releaseId,
              view.pointer.fence,
              kind,
              JSON.stringify(args),
            ],
          )
        ).rows[0]!.told,
    );
  const mayIn = async (view: RequestRuntimeView, company: string) => {
    const operationId = operationOf(view);
    return (
      operationId !== undefined &&
      (await operationGateway.previewTaskEligibility(
        view as never,
        [operationId],
        company,
      )) === 'eligible'
    );
  };
  /** The companies this person sees by name, where they may do it. */
  const own = async (view: RequestRuntimeView, chosen: readonly string[]) => {
    const type = ledgerOwnerType(view);
    if (type === null) return [];
    const seen = await recordChoices(queryGateway, view, type, [], chosen);
    const may = await Promise.all(seen.map(({ id }) => mayIn(view, id)));
    return seen.filter((_, at) => may[at]);
  };
  const saidOf = (answers: StepAnswers) => ({
    wearAccountCode: answers.account || null,
    wearAssetNumber: answers.asset?.replace(/^#/u, '') || null,
    wearWay: answers.way || null,
    wearRate: answers.rate || null,
    wearHalfFirst: answers.half || null,
  });

  const asking = async (
    view: RequestRuntimeView,
    thing: StepThing,
    answers: StepAnswers,
  ): ReturnType<StepEngine['read']> => {
    // The company of the page: the record itself where that is one.
    const here =
      thing.entityId === ledgerOwnerType(view) ? thing.recordId : thing.company;
    const companies = await own(view, here ? [here] : []);
    const company =
      answers.company ||
      (companies.length === 1
        ? companies[0]!.id
        : companies.find(({ id }) => id === here)?.id) ||
      '';
    let asked: Asked | null = null;
    try {
      if (companies.some(({ id }) => id === company))
        asked = await ask<Asked>(view, company, 'wearAsked', {
          entityId: thing.entityId,
          recordId: thing.recordId,
        });
    } catch (error) {
      return whyNot(error);
    }
    const chosen = asked?.accounts.filter(({ now }) => now !== null) ?? [];
    return {
      kind: 'ask',
      parts: chosen.length
        ? [
            {
              kind: 'facts',
              rows: chosen.map(({ code, label, now }) => ({
                label: `New equipment on ${code} ${label}`,
                value: wearWords(now!),
              })),
            },
          ]
        : [],
      starts: {
        ...(company && { company }),
        ...(asked?.number && { asset: asked.number }),
      },
      choices: {
        company: companies,
        account: (asked?.accounts ?? []).map(({ code, label }) => ({
          id: code,
          label: `${code} ${label}`,
        })),
        way: asked
          ? [
              ...asked.ways,
              { id: BEFORE, label: 'As before the last change (one asset)' },
            ]
          : [],
      },
      hints: [
        'An asset in use keeps its way until you choose another one for it. What is booked stays as it is.',
        'Half in the first financial year: the year of the company in which it is put in service takes half of a year’s wear, however many months are left of it. If that year ends in December and it is ready in October, half a year’s wear falls on three months. The months are shown before you say yes.',
        'This is the wear in your books. The wear for the tax return is another table.',
      ],
      problem: null,
    };
  };

  const partsOf = (plan: Plan): readonly StepPart[] => {
    const facts = (label: string): StepPart => ({
      kind: 'changes',
      rows: [
        { label, now: wearWords(plan.now), becomes: wearWords(plan.becomes) },
      ],
    });
    const year = plan.halfMonths
      ? [
          `Its first financial year has ${String(plan.halfMonths)} ${plan.halfMonths === 1 ? 'month' : 'months'} for half of a year’s wear.`,
        ]
      : [];
    if (plan.example) {
      const money = (minor: string) =>
        finishMoney(minor, { currency: null, scale: 2 });
      return [
        facts(`New equipment on ${plan.name}`),
        wearTable(
          'An example, no asset of yours: 1000.00 over 60 months, in service today',
          plan.from,
          EXAMPLE,
          [{ label: 'Wear', months: plan.example }],
          money,
        ),
        {
          kind: 'follows',
          sentences: [
            'It counts for what is put in service on this account from now on. Each asset takes its own cost, life and value left over.',
            ...(plan.inUse
              ? [
                  `${plan.inUse === 1 ? 'The one asset' : `The ${String(plan.inUse)} assets`} in use on it ${plan.inUse === 1 ? 'keeps its' : 'keep their'} way. Change one by its number.`,
                ]
              : []),
            'Nothing is booked.',
          ],
        },
      ];
    }
    const { before = [], after = [] } = plan;
    const money = (minor: string) =>
      finishMoney(minor, { currency: null, scale: plan.scale! });
    const apart = after.length - before.length;
    return [
      facts(`Asset ${plan.number!} ${plan.name}`),
      wearTable(
        `Every month that is not booked, in ${plan.currency!}`,
        plan.from,
        BigInt(plan.opening!),
        [
          { label: 'Now', months: before },
          { label: 'Then', months: after },
        ],
        money,
      ),
      {
        kind: 'follows',
        sentences: [
          `It counts from ${plan.from}, the first month that is not booked. What is booked stays.`,
          ...(plan.takesBack
            ? ['The last change is taken back: what was before it holds again.']
            : year),
          ...(apart
            ? [
                `It ends ${String(Math.abs(apart))} ${Math.abs(apart) === 1 ? 'month' : 'months'} ${apart > 0 ? 'later' : 'earlier'} than now.`,
              ]
            : []),
          'Nothing is booked now. You book each month as before.',
        ],
      },
    ];
  };

  return Object.freeze({
    kind: 'chooseWear',
    may: async (
      view: RequestRuntimeView,
      _thing: StepThing,
      { company }: StepAnswers,
    ) => (company ? mayIn(view, company) : (await own(view, [])).length > 0),
    companies: async (view: RequestRuntimeView) =>
      (await own(view, [])).map(({ id }) => id),
    async read(view, thing, answers, { filled }) {
      const operationId = operationOf(view);
      if (!operationId) return refused('unavailable');
      if (!filled) return asking(view, thing, answers);
      const { company = '' } = answers;
      if (!(await mayIn(view, company))) return refused('notAllowed');
      const said = saidOf(answers);
      let plan: Plan;
      try {
        plan = await ask<Plan>(view, company, 'wear', said);
      } catch (error) {
        return whyNot(error, said);
      }
      const input = {
        recordId: company,
        expectedRevision: plan.revision,
        arguments: { ...said, wearSeen: plan.digest },
      };
      return {
        kind: 'review',
        parts: partsOf(plan),
        agreed: input,
        // The asset, or the books of the company: found under its own locks.
        locks: null,
        run: async ({ requestKey }) => {
          try {
            const done = await operationGateway.invoke(
              view as never,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: requestKey,
                // The person's one yes covers what `agreed` holds.
                confirmationGrant: mediation.issueConfirmationGrant(
                  view as never,
                  operationId,
                  input,
                ),
              },
              mediation.issueInvocation(view as never, 'UI', company),
            );
            if (done.outcome !== 'succeeded') return refused('unavailable');
          } catch (error) {
            return whyNot(error, said);
          }
          return {
            kind: 'done',
            says: [
              plan.number
                ? `Asset ${plan.number} ${plan.name} wears from ${plan.from} on: ${wearWords(plan.becomes)}.`
                : `New equipment on ${plan.name} wears: ${wearWords(plan.becomes)}.`,
            ],
          };
        },
      };
    },
  } satisfies StepEngine);
}
