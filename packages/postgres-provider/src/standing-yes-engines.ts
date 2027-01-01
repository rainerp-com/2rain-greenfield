/**
 * STANDING-YES-1: the engine half of the three acts of `step-catalog.ts` with
 * which an owner looks after what programs do by themselves. An owner writes a
 * yes down and signs it in Decisions with their passkey; any owner ends one, or
 * stops all. Who may and what is allowed is the database's, asked at the yes.
 */
import type { Pool } from 'pg';

import {
  YES_STANDS,
  type YesStands,
} from '../../canonical-model/src/program-source.js';
import { isEngineAct } from '../../canonical-model/src/prepared-acts.js';
import { entryOfActId } from '../../canonical-model/src/step-catalog.js';
import type { StandingAct } from '../../canonical-model/src/standing-acts.js';
import type { StepEngineKind } from '../../canonical-model/src/step-catalog.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  lineOfAct,
  standingYesRights,
  type SignableActs,
  type StandingYesTerms,
} from './standing-yes-terms.js';
import { hundredths } from './standing-yes-words.js';
import type {
  ActStands,
  StepAnswers,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const SIGN =
  'Then open Decisions, choose “Let a program do something by itself” and sign it with your passkey. Until then a person is asked, every time.';
const CURRENCIES = ['CAD', 'USD', 'EUR'] as const;

interface Yes {
  readonly authority_id: string;
  readonly program: string;
  readonly may_do: string;
  readonly counts: string;
  readonly holder: string;
  readonly stands: YesStands;
  readonly used: number;
  readonly used_sum: string | null;
  readonly waiting: number;
  readonly changed: string | null;
}
/** One act as the database judges it, in the words that would be signed. */
interface Offer {
  readonly act: string;
  /** Why no program ever does it by itself; null: an owner can sign for it. */
  readonly never: string | null;
  readonly called: string | null;
  readonly on_type: string | null;
  readonly opens: string | null;
  readonly fields:
    | readonly {
        readonly id: string;
        readonly label: string;
        readonly amount: boolean;
        readonly worksWith: string | null;
      }[]
    | null;
}
interface Asker {
  readonly asker: string;
  readonly name: string;
  readonly acts: readonly string[];
}

/** What the database refuses, as a reason of the catalogue and in words. */
const refusalOf = (error: unknown): StepRefused | null => {
  const { detail, message } = error as Error & { readonly detail?: string };
  switch (message) {
    case 'standing.ownerOnly':
      return { kind: 'refused', reason: 'notAllowed' };
    case 'standingYes.never':
      return {
        kind: 'refused',
        reason: 'unavailable',
        sentence: `No program does this by itself: ${detail ?? 'it is a person’s'}. Nothing was written down.`,
      };
    case 'standingYes.crosses':
      return {
        kind: 'refused',
        reason: 'unavailable',
        sentence:
          'Another standing yes counts by this field, or lets a program fill in what this one counts by. End that one first. Nothing was written down.',
      };
    case 'standingYes.tooManyWords':
      return {
        kind: 'refused',
        reason: 'unavailable',
        sentence:
          'What you would sign is longer than the page of a signature holds. Name fewer fields in one yes, or a shorter reason. Nothing was written down.',
      };
    case 'standing.notHeld':
      return {
        kind: 'refused',
        reason: 'unavailable',
        sentence:
          'You may not do this act yourself in this company, so you cannot answer for a program that does it. Nothing was written down.',
      };
    case 'standingYes.closed':
      return {
        kind: 'refused',
        reason: 'unavailable',
        sentence:
          'Letting a program act by itself is not open yet. Nothing was written down.',
      };
    case 'standingYes.notPrepared':
    case 'standing.unavailable':
      return { kind: 'refused', reason: 'changed' };
    default:
      return null;
  }
};

export function standingYesEngines({
  pool,
  signable,
  stands,
}: {
  readonly pool: Pool;
  /** PARTS-2: whether no part keeps this act from being done in this company. */
  readonly stands: ActStands;
  readonly signable: (releaseId: string) => Promise<SignableActs>;
}): readonly StepEngine[] {
  const reading = <T extends object>(
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => (await client.query<T>(text, [...values])).rows,
    );
  const write = async (
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
    says: readonly string[],
  ): Promise<StepDone | StepRefused> => {
    try {
      await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => client.query(text, [...values]),
        'read committed',
      );
      return { kind: 'done', says };
    } catch (error) {
      const refused = refusalOf(error);
      if (!refused) throw error;
      return refused;
    }
  };
  const owns = async (view: RequestRuntimeView, company: string | null) =>
    company !== null &&
    (await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(
          client,
          async () =>
            (
              await client.query<{ owner: boolean }>(
                'SELECT owner FROM north_star_internal.program_app_rights($1)',
                [company],
              )
            ).rows[0]?.owner ?? false,
        ),
    ));
  const yeses = (view: RequestRuntimeView, company: string) =>
    reading<Yes>(
      view,
      'SELECT authority_id::text, program, may_do, counts, holder, stands, used, used_sum, waiting, changed FROM north_star_internal.standing_yes_list($1)',
      [company],
    );
  const facts = (
    rows: readonly (readonly [string, string | null | undefined])[],
  ): StepPart => ({
    kind: 'facts',
    rows: rows.flatMap(([label, value]) => (value ? [{ label, value }] : [])),
  });
  const follows = (...sentences: readonly string[]): StepPart => ({
    kind: 'follows',
    sentences,
  });
  const engine = (
    kind: StepEngineKind,
    half: Pick<StepEngine, 'may' | 'read'>,
  ): StepEngine =>
    Object.freeze({ kind, did: () => Promise.resolve(null), ...half });
  const tableOf = (rows: readonly Yes[]): StepPart => ({
    kind: 'table',
    title: 'What programs may do by themselves now',
    columns: ['Program', 'What it does', 'Up to', 'Done today'].map(
      (label) => ({ label }),
    ),
    rows: rows.map((one) => [
      one.program,
      one.may_do,
      one.counts,
      `${String(one.used)}${one.used_sum ? ` (${one.used_sum})` : ''}`,
    ]),
  });

  const judge = (
    view: RequestRuntimeView,
    company: string,
    acts: readonly string[],
    fills: boolean,
  ) =>
    reading<Offer>(
      view,
      'SELECT * FROM platform.standing_yes_offer($1,$2::jsonb)',
      [company, JSON.stringify(acts.map((act) => ({ act, fills })))],
    );
  /** Everything that an owner could sign: which program, and what of it, as the
   * database judges it; and what stays a person's, with why. */
  const offered = async (view: RequestRuntimeView, company: string) => {
    const [askers, design] = await Promise.all([
      reading<Asker>(view, 'SELECT * FROM platform.standing_yes_askers($1)', [
        company,
      ]),
      signable(view.release.releaseId),
    ]);
    // Of every act that one of them prepares the database is asked, whatever this
    // form could draw: what stays a person's is told, never left out. Only what is
    // of a part that this company does not have, or that is ending, is not named.
    const shapes = new Map(design.acts.map((one) => [one.actId, one] as const));
    const here = new Set<string>();
    for (const actId of new Set(askers.flatMap(({ acts }) => acts)))
      if (await stands(view, entryOfActId(actId)?.kind ?? actId, company))
        here.add(actId);
    const asked = [...here].filter((actId) => !isEngineAct(actId));
    const judged = new Map(
      asked.length
        ? (await judge(view, company, asked, false)).map(
            (one) => [one.act, one] as const,
          )
        : [],
    );
    const all: {
      id: string;
      asker: string;
      name: string;
      act: StandingAct;
      offer: Offer;
      label: string;
    }[] = [];
    const never: string[] = [];
    for (const { acts, asker, name } of askers)
      for (const actId of acts) {
        if (!here.has(actId)) continue;
        const offer = judged.get(actId);
        const act = shapes.get(actId);
        const entry = isEngineAct(actId) ? entryOfActId(actId) : null;
        const label = `${name}: ${
          entry?.button.label ??
          (offer?.called ? `${offer.called}, on ${offer.on_type ?? ''}` : actId)
        }`;
        const why = isEngineAct(actId)
          ? (entry?.neverAlone ??
            'an act of the books, of stock or of sending is a person’s')
          : (offer?.never ??
            // Allowed by the design, and still no form can be drawn for it.
            (offer && act
              ? null
              : 'no page shows its record, so nobody could look at what was done'));
        if (why === null)
          all.push({
            id: `${asker} ${actId}`,
            asker,
            name,
            act: act!,
            offer: offer!,
            label,
          });
        else never.push(`${label}: ${why}.`);
      }
    return { all, never, design };
  };
  /** Whole hundredths of what somebody typed, or null: it is no such amount. */
  const cents = (typed: string | undefined): number | null => {
    const found = /^(\d{1,13})(?:\.(\d{1,2}))?$/u.exec(typed?.trim() ?? '');
    return found
      ? Number(found[1]) * 100 + Number((found[2] ?? '').padEnd(2, '0'))
      : null;
  };

  const withUse = ({
    label,
    worksWith,
  }: NonNullable<Offer['fields']>[number]) =>
    worksWith ? `${label} (${worksWith})` : label;
  /** What was filled in, as terms; or what is wrong with it, and where. */
  const termsOf = (
    act: StandingAct,
    mayFill: NonNullable<Offer['fields']>,
    given: StepAnswers,
  ):
    | {
        readonly terms: StandingYesTerms;
        readonly reads: Readonly<Record<string, string | undefined>>;
      }
    | { readonly says: string; readonly at: string } => {
    const said = (id: string) => given[id]?.trim() ?? '';
    const wrong = (at: string, says: string) => ({ at, says });
    const howMany = said('howMany');
    if (!/^[1-9]\d{0,4}$/u.test(howMany) || Number(howMany) > 10_000)
      return wrong('howMany', 'How many a day is a whole number up to 10,000.');
    const amount = act.amounts.find(
      ({ fieldId }) => fieldId === said('amount'),
    );
    if (said('amount') && !amount)
      return wrong('amount', 'Choose an amount from the list.');
    const [one, day] = [cents(said('mostOne')), cents(said('mostDay'))];
    if (amount && one === null)
      return wrong('mostOne', 'Say the most for one, such as 200.00.');
    if (amount && (day === null || day < one!))
      return wrong(
        'mostDay',
        'Say the most for a day in all. It is no less than the most for one.',
      );
    if (!amount && (said('mostOne') || said('mostDay')))
      return wrong('amount', 'Say by which amount it is counted.');
    const currency =
      amount?.currencyCode ??
      CURRENCIES.find((code) => code === said('currency'));
    if (
      amount &&
      !amount.currencyCode &&
      !amount.currencyFieldId &&
      said('currency')
    )
      return wrong(
        'currency',
        'Nothing says in which currency this amount is, so it is counted as a number. Leave this empty.',
      );
    if (amount?.currencyFieldId && !currency)
      return wrong('currency', 'Each record says its currency. Choose one.');
    const fields = said('fields').split(',').filter(Boolean);
    const known = mayFill.filter(({ id }) => fields.includes(id));
    if (known.length !== fields.length)
      return wrong('fields', 'Choose from the list what it may fill in.');
    if (act.kind === 'set' && !known.length)
      return wrong('fields', 'Choose what it may fill in.');
    const [asked, ...more] = act.asks;
    if (asked && (more.length || asked.kind !== 'textFieldType'))
      return wrong(
        'what',
        'This asks something that only a person answers, so no program does it by itself.',
      );
    if (asked && !said('reason'))
      return wrong(
        'reason',
        `It asks for “${asked.label}”. Write the words that stand there each time.`,
      );
    const leaves = act.keepsAway.find(
      ({ fieldId }) => fieldId === said('leaves'),
    );
    return {
      terms: {
        most_count: Number(howMany),
        measure: amount ? 'field' : 'none',
        ...(amount && {
          measure_field: amount.fieldId,
          most_one: one!,
          most_day: day!,
          ...(currency && { currency }),
          ...(amount.currencyFieldId && {
            currency_field: amount.currencyFieldId,
          }),
        }),
        ...(said('lastDay') && { last_day: said('lastDay') }),
        ...(leaves && { untouched_field: leaves.fieldId }),
        fields,
        full_day: said('nextDay') === 'yes' ? 'nextDay' : 'person',
        waiting: said('waiting') === 'yes' ? 'too' : 'person',
        ...(asked && { fixed: { [asked.fieldId]: said('reason') } }),
      },
      reads: {
        fields: known.map(withUse).join(', '),
        untouched: leaves?.label,
        reason: asked && `${asked.label}: ${said('reason')}`,
      },
    };
  };

  return [
    engine('letProgramAct', {
      may: (view, { company }: StepThing) => owns(view, company),
      read: async (view, { company }, given, { filled }) => {
        if (!company) return { kind: 'refused', reason: 'unavailable' };
        const { all, design, never } = await offered(view, company);
        // What a person is asked for whatever is signed, each with why.
        const stays: StepPart[] = never.length
          ? [
              {
                kind: 'table',
                title: 'These stay a person’s, every time',
                columns: [{ label: 'What, and why' }],
                rows: never.map((one) => [one]),
              },
            ]
          : [];
        if (!all.length && never.length)
          return {
            kind: 'nothing',
            says: `Nothing that a program of your company prepares can be signed for. ${never.join(' ')}`,
          };
        if (!all.length)
          return {
            kind: 'nothing',
            says: 'No program of your company prepares anything that could be signed for. A workflow has to propose it, or an app has to be allowed to ask for it.',
          };
        // The only one stands there already, with what it offers below it.
        const what = given.what || (all.length === 1 ? all[0]!.id : '');
        const picked = all.find(({ id }) => id === what);
        const mayFill =
          (picked?.act.kind === 'set' &&
            (await judge(view, company, [picked.act.actId], true))[0]
              ?.fields) ||
          [];
        // A price or a rate that is billed by is an amount as well, and no currency
        // stands beside it: a program fills it in only where it is what is counted.
        const chosen = picked && {
          ...picked,
          act: {
            ...picked.act,
            amounts: [
              ...picked.act.amounts,
              ...mayFill.flatMap(({ amount, id, label }) =>
                amount &&
                !picked.act.amounts.some(({ fieldId }) => fieldId === id)
                  ? [{ fieldId: id, label }]
                  : [],
              ),
            ],
          },
        };
        const filledIn = chosen
          ? termsOf(chosen.act, mayFill, given)
          : { at: 'what', says: 'Choose the program and what it may do.' };
        if (!filled || !chosen || 'says' in filledIn)
          return {
            kind: 'ask',
            parts: [
              follows(
                'What stands on no yes here is asked of a person, every time. So is what is above your numbers.',
              ),
              ...stays,
            ],
            starts: { what },
            choices: {
              what: all.map(({ id, label }) => ({ id, label })),
              amount: (chosen?.act.amounts ?? []).map(({ fieldId, label }) => ({
                id: fieldId,
                label,
              })),
              currency: CURRENCIES.map((id) => ({ id, label: id })),
              fields: mayFill
                .filter(({ amount, id }) => !amount || id === given.amount)
                .map((one) => ({ id: one.id, label: withUse(one) })),
              leaves: (chosen?.act.keepsAway ?? []).map(
                ({ fieldId, label }) => ({ id: fieldId, label }),
              ),
            },
            hints: ['You choose the numbers. We set none, and we advise none.'],
            problem: filled && 'says' in filledIn ? filledIn.says : null,
            ...(filled && 'says' in filledIn && { problemAt: filledIn.at }),
          };
        const { reads, terms } = filledIn;
        const { act, asker, offer } = chosen;
        const money = (value: number) =>
          `${terms.currency ? `${terms.currency} ` : ''}${hundredths(value)}`;
        const upTo =
          terms.most_one === undefined
            ? `${String(terms.most_count)} a day`
            : `${money(terms.most_one)} each, ${money(terms.most_day!)} and ${String(terms.most_count)} a day`;
        return {
          kind: 'review',
          parts: [
            facts([
              ['Program', chosen.name],
              [
                'What it does by itself',
                `${offer.called}, on ${offer.on_type}`,
              ],
              ['Up to', upTo.trim()],
              ['It fills in only', reads.fields],
              ['What that sets off', offer.opens],
              ['It gives as a reason', reads.reason],
              ['It leaves alone where this says yes', reads.untouched],
              ['Last day', terms.last_day],
              [
                'What does not fit in a day',
                terms.full_day === 'nextDay'
                  ? 'Goes on the next day'
                  : 'Waits for a person',
              ],
              [
                'What waits already',
                terms.waiting === 'too' ? 'Goes as well' : 'Stays a person’s',
              ],
            ]),
            follows(
              ...(terms.measure === 'none' && act.amounts.length
                ? ['No amount is counted here.']
                : []),
              'A limit for one does not stop many small ones; only the sum of the day does.',
              ...(terms.measure === 'field' && act.kind !== 'make'
                ? [
                    'Where the amount itself is changed, the greater of before and after counts.',
                  ]
                : []),
              'Nobody reads one before it is done. You answer for it, with the rights you have at that moment.',
              SIGN,
            ),
          ],
          agreed: { asker, act: act.actId, type: act.typeId, terms } as never,
          locks: null,
          run: () =>
            write(
              view,
              'SELECT platform.standing_yes_prepare($1,$2,$3,$4,$5,$6,$7)',
              [
                company,
                asker,
                act.actId,
                act.typeId,
                JSON.stringify(standingYesRights(view, act, design)),
                JSON.stringify(terms),
                lineOfAct(view, act.actId),
              ],
              ['It is written down.', SIGN],
            ),
        };
      },
    }),
    engine('stopPrograms', {
      may: (view, { company }) => owns(view, company),
      read: async (view, { company }) => {
        if (!company) return { kind: 'refused', reason: 'unavailable' };
        const all = (await yeses(view, company)).filter(
          ({ stands }) => stands !== 'ended' && stands !== 'unsigned',
        );
        if (all.length && all.every(({ stands }) => stands === 'stopped'))
          return {
            kind: 'nothing',
            says: 'All programs are stopped. To let them go on, open Decisions and choose “Let the programs of a company go on”.',
          };
        return {
          kind: 'review',
          parts: [
            ...(all.length ? [tableOf(all)] : []),
            follows(
              'Nothing is done by any program of this company by itself from now on. What is under way ends whole, and what was sent on its way still goes.',
              'Everything waits for people. To let the programs go on takes the passkey of an owner.',
            ),
          ],
          agreed: { company, stop: true },
          locks: null,
          run: () =>
            write(
              view,
              'SELECT platform.standing_yes_stop_all($1)',
              [company],
              ['All programs of this company are stopped.'],
            ),
        };
      },
    }),
    engine('endStandingYes', {
      may: async (view, { company, rowId }) =>
        (await owns(view, company)) &&
        (rowId === null ||
          (await yeses(view, company!)).some(
            ({ authority_id }) => authority_id === rowId,
          )),
      read: async (view, { company, rowId }) => {
        const one =
          company && rowId && UUID.test(rowId)
            ? (await yeses(view, company)).find(
                ({ authority_id }) => authority_id === rowId,
              )
            : undefined;
        if (!one) return { kind: 'refused', reason: 'notFound' };
        if (one.stands === 'ended')
          return { kind: 'nothing', says: 'It is ended already.' };
        return {
          kind: 'review',
          parts: [
            facts([
              ['Program', one.program],
              ['What it does by itself', one.may_do],
              ['Up to', one.counts],
              ['How it stands', YES_STANDS[one.stands]],
              ['What changed', one.changed],
              ['Done today', String(one.used)],
              ['What that came to', one.used_sum],
              ['Who answers for it', one.holder],
            ]),
            follows(
              'This program does this no more by itself. Everything after it waits for people.',
            ),
          ],
          agreed: { yes: one.authority_id, end: true },
          locks: null,
          run: () =>
            write(
              view,
              'SELECT platform.standing_authority_end($1)',
              [one.authority_id],
              [`${one.program} does this no more by itself.`],
            ),
        };
      },
    }),
  ];
}
