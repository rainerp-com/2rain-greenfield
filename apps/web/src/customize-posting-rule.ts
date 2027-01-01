import {
  POSTING_RULE_ROLES,
  POSTING_RULE_STILL_QUESTION,
  POSTING_RULE_SWITCHES_ON_SENTENCE,
  postingRuleAccountsSentence,
  postingRuleBalances,
  postingRuleKeepsStepsSentence,
  postingRuleSentence,
  type PostingRuleLeg,
} from '@north-star/canonical-model';
import type { PostingRuleFormTarget } from '../../../packages/customization/src/targets.js';
import { escapeHtml } from './html.js';

/**
 * POSTING-RULES-3: the Customize form "When <record> posts to the books".
 *
 * One form per record type (a plain form cannot narrow one select by
 * another), every select listing only what the shared catalog offers
 * (`postingRuleForms`, built from the same choices the drafter reads). The
 * submission becomes the `addPostingRule` member itself, drafted through the
 * same `service.draft` the assistant's change takes, so the screen and the
 * assistant cannot differ. A refusal names the field; the draft's review
 * shows the rule in one sentence (`postingRuleSentence`), as the review card
 * does. A rule is ended from the same place (`endPostingRule`).
 *
 * Legs name account roles only: the company's account designations resolve
 * them (the rule language has no named-account leg).
 */
export const POSTING_RULE_FORM_LINES = 4;

type Submission = Readonly<Record<string, unknown>>;

const text = (value: unknown) => String(value ?? '').trim();
const words = (value: unknown) => text(value).split(' ');

function select(
  name: string,
  choices: readonly { value: string; label: string }[],
  options: { empty?: string; selected?: string } = {},
): string {
  return `<select name="${escapeHtml(name)}">${
    options.empty === undefined
      ? ''
      : `<option value="">${escapeHtml(options.empty)}</option>`
  }${choices
    .map(
      (choice) =>
        `<option value="${escapeHtml(choice.value)}"${choice.value === options.selected ? ' selected' : ''}>${escapeHtml(choice.label)}</option>`,
    )
    .join('')}</select>`;
}

/** The forms: one "When <record> posts to the books" per type, and its end. */
export function postingRuleForms(
  targets: readonly PostingRuleFormTarget[],
): string {
  return targets
    .map((t) => {
      const sides = [
        { value: 'debit', label: 'Debit' },
        { value: 'credit', label: 'Credit' },
      ];
      const lines = Array.from(
        { length: POSTING_RULE_FORM_LINES },
        (_, index) => {
          const n = String(index + 1);
          return `<fieldset data-posting-rule-line="${n}"><legend>Line ${n}</legend><label>Side ${select(
            `side${n}`,
            sides,
            index < 2
              ? { selected: index === 0 ? 'debit' : 'credit' }
              : { empty: 'Not used' },
          )}</label><label>Account role ${select(`role${n}`, t.roles, {
            empty: 'Choose a role',
          })}</label><label>Amount ${select(`amount${n}`, t.amounts, {
            empty: 'Choose an amount',
          })}</label>${
            t.dimensions.length
              ? `<label>Cost dimension ${select(`dimension${n}`, t.dimensions, { empty: 'None' })}</label>`
              : ''
          }</fieldset>`;
        },
      ).join('');
      // BATCH-249C (review R3, L-1): over a rule in force or ended, the
      // form says before anything is sent that the two steps stay, and an
      // ended rule's steps taken meanwhile are never posted.
      const keeps = t.rule
        ? `<p data-posting-rule-keeps-steps>${escapeHtml(keepsStepsSentence(t))}</p>${
            t.rule.ended
              ? `<p data-posting-rule-ended>${escapeHtml(endedSentence(t))}</p>`
              : ''
          }`
        : '';
      const add = `<form method="post"><fieldset class="panel" data-posting-rule-form="${escapeHtml(t.entityId)}"><legend>When ${escapeHtml(t.label)} posts to the books</legend><p>On the step you choose, the books get one journal entry from the lines below; the step that reverses it writes the exact opposite. Each line names an account role. ${escapeHtml(postingRuleAccountsSentence())} Debits and credits must balance for every amount.${t.hasRule ? ` ${escapeHtml(t.label)} already has a posting rule: this one replaces it.` : ''}</p>${keeps}<input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addPostingRule"><input type="hidden" name="entity" value="${escapeHtml(t.entityId)}"><label>The step that posts ${select('postStep', t.steps, { empty: 'Choose a step', ...(t.rule ? { selected: t.rule.postStep } : {}) })}</label><label>The step that reverses it ${select('reverseStep', t.steps, { empty: 'No step reverses it', ...(t.rule?.reverseStep === undefined ? {} : { selected: t.rule.reverseStep }) })}</label><label>Accounting date ${select('dateField', t.dates)}</label><label>Currency ${select('currencyField', t.currencies)}</label>${lines}<button>Review posting rule</button></fieldset></form>`;
      const end = t.hasRule
        ? `<form method="post"><fieldset class="panel" data-posting-rule-end="${escapeHtml(t.entityId)}"><legend>End the posting rule of ${escapeHtml(t.label)}</legend><p>Its step stops posting. Its reverse step still writes the exact opposite of what it posted. Records that take its step from then on are not posted, also not later.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="endPostingRule"><input type="hidden" name="entity" value="${escapeHtml(t.entityId)}"><button>Review ending the posting rule</button></fieldset></form>`
        : '';
      // RULE-ACCOUNT-1: a rule of before books from the day somebody says so here.
      const still = t.rule?.still
        ? `<form method="post"><fieldset class="panel" data-posting-rule-still="${escapeHtml(t.entityId)}"><legend>The posting rule of ${escapeHtml(t.label)}</legend><p><strong>${escapeHtml(POSTING_RULE_STILL_QUESTION)}</strong></p><p>${escapeHtml(switchOnPreview(t))}</p><p>${escapeHtml(postingRuleAccountsSentence())}</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="addPostingRule"><input type="hidden" name="switchOn" value="true"><input type="hidden" name="entity" value="${escapeHtml(t.entityId)}"><button>Review switching it on</button></fieldset></form>`
        : '';
      return still + add + end;
    })
    .join('');
}

/** JOB-RIGHT-1: actions of this app that go past a posting; none, nothing. */
export function unpostedActionsList(actions: readonly string[]): string {
  return actions.length
    ? `<section class="panel" data-unposted-actions><h3>Actions that do not write to the books</h3><p>These were made before such an action was refused. They still work as they did: the record reaches its stage and nothing is posted.</p><ul>${actions.map((one) => `<li>${escapeHtml(one)}</li>`).join('')}</ul></section>`
    : '';
}

/** A refusal of the form, naming the field the person corrects. */
export interface PostingRuleFormRefusal {
  readonly field: string;
  readonly message: string;
}

export interface AddPostingRuleMember {
  readonly kind: 'addPostingRule';
  readonly schemaVersion: 'v6';
  readonly entity: string;
  readonly lineRelation?: string;
  readonly postStep: string;
  readonly reverseStep?: string | undefined;
  readonly dateField: string;
  readonly currencyField: string;
  readonly replace?: true;
  readonly legs: readonly PostingRuleLeg[];
}

/**
 * The `addPostingRule` member the form states, or the first refusal by
 * field. Every value must be one the form offered.
 */
export function postingRuleSubmission(
  t: PostingRuleFormTarget,
  form: Submission,
): AddPostingRuleMember | PostingRuleFormRefusal {
  const offered = (
    choices: readonly { value: string }[],
    value: string,
  ): boolean => choices.some((choice) => choice.value === value);
  const label = (
    choices: readonly { value: string; label: string }[],
    value: string,
  ) => choices.find((choice) => choice.value === value)?.label ?? value;
  const postStep = text(form.postStep);
  if (!offered(t.steps, postStep))
    return { field: 'postStep', message: 'Choose the step that posts.' };
  const reverseStep = text(form.reverseStep);
  if (reverseStep !== '' && !offered(t.steps, reverseStep))
    return {
      field: 'reverseStep',
      message: 'Choose the step that reverses it from the list, or none.',
    };
  if (reverseStep === postStep)
    return {
      field: 'reverseStep',
      message: `The step that reverses it cannot be “${label(t.steps, postStep)}”, the step that posts.`,
    };
  // BATCH-249C (review R3): the apply function refuses the same; the form
  // names the field first.
  if (t.rule && postStep !== t.rule.postStep)
    return { field: 'postStep', message: keepsStepsSentence(t) };
  if (t.rule && reverseStep !== (t.rule.reverseStep ?? ''))
    return { field: 'reverseStep', message: keepsStepsSentence(t) };
  const dateField = text(form.dateField);
  if (!offered(t.dates, dateField))
    return { field: 'dateField', message: 'Choose the accounting date.' };
  const currencyField = text(form.currencyField);
  if (!offered(t.currencies, currencyField))
    return { field: 'currencyField', message: 'Choose the currency.' };
  const legs: PostingRuleLeg[] = [];
  let lineRelation: string | undefined;
  for (let index = 1; index <= POSTING_RULE_FORM_LINES; index += 1) {
    const n = String(index);
    const side = text(form[`side${n}`]);
    if (side === '') continue;
    const at = `Line ${n}`;
    if (side !== 'debit' && side !== 'credit')
      return { field: `side${n}`, message: `${at}: choose Debit or Credit.` };
    const roleId = text(form[`role${n}`]);
    if (!offered(t.roles, roleId))
      return { field: `role${n}`, message: `${at}: choose an account role.` };
    const amountValue = text(form[`amount${n}`]);
    if (!offered(t.amounts, amountValue))
      return { field: `amount${n}`, message: `${at}: choose an amount.` };
    const [kind = '', first = '', second = ''] = words(amountValue);
    const table = kind === 'lineSum' || kind === 'line' ? first : undefined;
    if (table !== undefined) {
      if (lineRelation !== undefined && lineRelation !== table)
        return {
          field: `amount${n}`,
          message: `${at}: every amount read from lines must come from the same line table.`,
        };
      lineRelation = table;
    }
    const leg: {
      legId: string;
      side: 'debit' | 'credit';
      roleId: string;
      scope: 'header' | 'line';
      amount: PostingRuleLeg['amount'];
      dimensionRelationId?: string;
    } = {
      legId: `line_${n}`,
      side,
      roleId,
      scope: kind === 'line' ? 'line' : 'header',
      amount:
        kind === 'balance'
          ? { kind: 'balance' }
          : kind === 'lineSum'
            ? { kind: 'lineSum', fieldId: second }
            : { kind: 'field', fieldId: kind === 'line' ? second : first },
    };
    const dimension = text(form[`dimension${n}`]);
    if (dimension !== '') {
      if (!offered(t.dimensions, dimension))
        return {
          field: `dimension${n}`,
          message: `${at}: choose a cost dimension from the list, or none.`,
        };
      const [scope = '', relationId = ''] = words(dimension);
      if (scope !== (kind === 'line' ? first : 'header'))
        return {
          field: `dimension${n}`,
          message: `${at}: “${label(t.dimensions, dimension)}” is not on the record the amount is read from.`,
        };
      const roleClass = POSTING_RULE_ROLES[roleId]?.roleClass;
      if (roleClass !== 'income' && roleClass !== 'expense')
        return {
          field: `dimension${n}`,
          message: `${at}: a cost dimension goes only on an income or expense role.`,
        };
      leg.dimensionRelationId = relationId;
    }
    legs.push(leg);
  }
  if (legs.length < 2)
    return {
      field: 'side1',
      message: 'Add at least two lines: one debit and one credit.',
    };
  if (!legs.some((leg) => leg.side === 'debit'))
    return { field: 'side1', message: 'Add at least one debit line.' };
  if (!legs.some((leg) => leg.side === 'credit'))
    return { field: 'side1', message: 'Add at least one credit line.' };
  const balances = legs.filter((leg) => leg.amount.kind === 'balance');
  if (balances.length > 1)
    return {
      field: `amount${balances[1]!.legId.slice(5)}`,
      message: 'Only one line may take what the other lines leave.',
    };
  if (!postingRuleBalances(legs))
    return {
      field: 'amount1',
      message:
        'The debits and credits do not balance for every amount: put each amount on both sides, or let one line take what the other lines leave.',
    };
  return {
    kind: 'addPostingRule',
    schemaVersion: 'v6',
    entity: t.entityId,
    ...(lineRelation === undefined ? {} : { lineRelation }),
    postStep,
    ...(reverseStep === '' ? {} : { reverseStep }),
    dateField,
    currencyField,
    ...(t.hasRule ? { replace: true as const } : {}),
    legs,
  };
}

/** The rule in words, before it is saved: the review card's sentence. */
export function postingRulePreview(
  t: PostingRuleFormTarget,
  member: Pick<AddPostingRuleMember, 'postStep' | 'reverseStep' | 'legs'>,
): string {
  const step = (id: string) =>
    t.steps.find((choice) => choice.value === id)?.label ?? id;
  return postingRuleSentence(
    {
      postStep: step(member.postStep),
      reverseStep:
        member.reverseStep === undefined ? undefined : step(member.reverseStep),
      legs: member.legs,
    },
    (id) => t.labels[id] ?? id,
  );
}

/** RULE-ACCOUNT-1: the rule of before as it stands, and what switching it on does. */
export function switchOnPreview(t: PostingRuleFormTarget): string {
  return `${postingRulePreview(t, t.rule!.still!)} ${POSTING_RULE_SWITCHES_ON_SENTENCE}`;
}

function stepLabel(t: PostingRuleFormTarget, id: string): string {
  return t.steps.find((choice) => choice.value === id)?.label ?? id;
}

/** Review R3: a new rule keeps the earlier rule's two steps, in words. */
function keepsStepsSentence(t: PostingRuleFormTarget): string {
  return postingRuleKeepsStepsSentence(
    stepLabel(t, t.rule!.postStep),
    t.rule!.reverseStep === undefined
      ? undefined
      : stepLabel(t, t.rule!.reverseStep),
  );
}

/** Review L-1: what an ended rule's step did meanwhile, in words. */
function endedSentence(t: PostingRuleFormTarget): string {
  return `${t.label}'s posting rule was ended: records that took “${stepLabel(t, t.rule!.postStep)}” since then posted nothing and are not posted later.`;
}

/** The end of a type's rule, in words. */
export function endPostingRulePreview(t: PostingRuleFormTarget): string {
  return `${t.label} stops posting to the books. Its reverse step still writes the exact opposite of what it posted.`;
}
