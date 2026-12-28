/**
 * ROLE-SHARED-2: the ordinary form and the Tasks of a record every company
 * shares, for a person whom only a tick of their role lets press them. What is
 * offered is read from the gateway's answer (`previewTickPress`) and from the
 * definition of the form or the Task itself; this file knows no record type.
 * For everybody else a page stays exactly as it is.
 */
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { recordLabelFields } from '../../../packages/postgres-provider/src/record-labels.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  type TickPressOffer,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  COMPANY_LIST_QUERY,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { refusalWords } from './refusal-words.js';
import { escapeHtml as h } from './html.js';
import { workspaceList } from './workspace-entry.js';
import type {
  CompiledSurfaceDataBinding,
  CompiledSurfaceDefinition,
  TickedForm,
} from './surface-contract.js';

type Action = NonNullable<
  CompiledSurfaceDefinition['composition']
>['actions'][number];
type Asks = Pick<SemanticOperationGateway, 'previewTickPress'>;
type Reads = SemanticQueryGateway;

/** The form's field that names the company, beside `value:` and `relation:`. */
export const PRESS_COMPANY = 'pressCompany';
const ASKED = 'For which company?';
const CHOOSE = 'Choose for which company this is.';

/** What these companies are called, for who may read them. */
async function named(
  view: RequestRuntimeView,
  gateway: Reads,
  companyIds: readonly string[],
): Promise<TickedForm['companies']> {
  // Asked first, so that nothing is written down as denied.
  const { queryId } = COMPANY_LIST_QUERY;
  const readable =
    companyIds.length > 0 &&
    (await gateway
      .previewEligibility(view as never, queryId, null)
      .catch(() => 'ineligible')) === 'eligible';
  const found = readable
    ? await workspaceList(view, gateway, queryId, null).catch(() => [])
    : [];
  const names = new Map(
    found.map((record) => [
      record.recordId.toLowerCase(),
      Object.entries(record.values).find(([id]) => id.endsWith('_name'))?.[1],
    ]),
  );
  return companyIds.flatMap((companyId) => {
    const name = names.get(companyId);
    return typeof name === 'string' && name.trim()
      ? [{ companyId, label: name.trim() }]
      : // The only one needs no name to be told from another.
        companyIds.length === 1
        ? [{ companyId, label: 'your company' }]
        : [];
  });
}

/** The page without what the tick may not write: absent, not only hidden, so
 * nothing of it is looked up, drawn, filled from a file or sent. */
function narrowed(
  surface: CompiledSurfaceDefinition,
  { fields, relationId }: TickPressOffer,
  tickPress: TickedForm,
): CompiledSurfaceDefinition {
  const form = surface.form;
  return Object.freeze({
    ...surface,
    tickPress,
    ...(form?.references && {
      form: {
        ...form,
        references: form.references.filter(({ field }) =>
          fields.has(String(field)),
        ),
      },
    }),
    // A section of the company's own order that has nothing left is not drawn.
    ...(surface.layouts && {
      layouts: surface.layouts.map((layout) => ({
        ...layout,
        body: {
          ...layout.body,
          sections: layout.body.sections.flatMap((section) => {
            const kept = section.fields.filter(
              ({ id }) => fields.has(id) || id === relationId,
            );
            return kept.length ? [{ ...section, fields: kept }] : [];
          }),
        },
      })),
    }),
    ...(surface.fields && {
      fields: surface.fields.map((field) => {
        const may = fields.get(field.fieldId);
        return field.kind === 'enumFieldType' && Array.isArray(may)
          ? {
              ...field,
              options: field.options.filter(({ optionId }) =>
                may.includes(optionId),
              ),
            }
          : field;
      }),
    }),
  });
}

/**
 * The form as this person's tick presses it; null: no tick has a say in it.
 * `owned`: what the writer fills in itself. `labelOf` names a field or a link.
 */
export async function tickedForm(
  view: RequestRuntimeView,
  gateways: { readonly operationGateway: Asks; readonly queryGateway: Reads },
  surface: CompiledSurfaceDefinition,
  binding: CompiledSurfaceDataBinding,
  recordId: string | null,
  owned: ReadonlySet<string>,
  labelOf: (id: string) => string,
): Promise<CompiledSurfaceDefinition | null> {
  if (surface.surfaceRole !== 'form' || surface.documentEditor) return null;
  const operation = binding.operations.find(
    ({ intent }) => intent === (recordId === null ? 'create' : 'update'),
  );
  const offer =
    operation &&
    (await gateways.operationGateway
      .previewTickPress(view as never, operation.operationId, recordId)
      // Not known: the ordinary form stands, and its press is refused.
      .catch(() => null));
  if (!offer) return null;
  const companies = await named(view, gateways.queryGateway, offer.companyIds);
  const links =
    binding.relationInputs.status === 'known'
      ? binding.relationInputs.relationInputs
      : [];
  // What a new record needs and this person may not write. A stored one keeps
  // what it has: an absent field is never sent.
  const missing =
    recordId === null
      ? [
          ...(operation.inputFields ?? []).flatMap((field) =>
            field.required &&
            !offer.fields.has(field.fieldId) &&
            !owned.has(field.fieldId)
              ? [field.fieldId]
              : [],
          ),
          ...links.flatMap((link) =>
            link.required &&
            link.relationId !== offer.relationId &&
            !owned.has(link.relationId)
              ? [link.relationId]
              : [],
          ),
        ].map(labelOf)
      : [];
  const stop = missing.length
    ? `This form needs ${missing.map((one) => `“${one}”`).join(' and ')}, which your role does not fill in. Ask the owner to add this one.`
    : offer.companyIds.length === 0
      ? recordId === null
        ? 'The company of your role is closed, so nothing can be added for it. Ask the owner.'
        : refusalWords(new Error('rolePress.usedElsewhere'))!.sentence
      : companies.length === 0
        ? 'Your role has this in more than one company and does not see what they are called, so it cannot be said here for which one this is. Ask the owner.'
        : null;
  return narrowed(surface, offer, {
    fieldIds: new Set(offer.fields.keys()),
    relationId: offer.relationId,
    companies,
    stop,
    absent: Object.freeze(
      Object.fromEntries(
        [
          ...(operation.inputFields ?? []).map(({ fieldId }) => fieldId),
          ...links.map(({ relationId }) => relationId),
        ].flatMap((id) =>
          offer.fields.has(id) || id === offer.relationId
            ? []
            : [[id, labelOf(id)] as const],
        ),
      ),
    ),
  });
}

/** "For which company?": written out where there is one, chosen where there are
 * several, and nothing chosen before the person does. */
export function pressCompanyPart(
  { companies }: TickedForm,
  chosen = '',
): string {
  const [only, ...more] = companies;
  if (!only) return '';
  if (!more.length)
    return `<p class="form-field form-field--wide" data-press-company>${h(`For ${only.label}`)}<input type="hidden" name="${PRESS_COMPANY}" value="${h(only.companyId)}"></p>`;
  return `<div class="form-field form-field--wide" data-press-company><label><span>${ASKED}<span class="form-field__required" aria-hidden="true"></span></span><select name="${PRESS_COMPANY}" required><option value="">Choose</option>${companies
    .map(
      ({ companyId, label }) =>
        `<option value="${h(companyId)}"${companyId === chosen ? ' selected' : ''}>${h(label)}</option>`,
    )
    .join('')}</select></label></div>`;
}

/** The company the form was sent for; a sentence where it names none of those
 * it offers. */
export function pressCompanyOf(
  { companies, stop }: TickedForm,
  submission: Readonly<Record<string, string | undefined>>,
): { readonly companyId: string } | { readonly problem: string } {
  if (stop) return { problem: stop };
  const chosen = submission[PRESS_COMPANY] ?? '';
  return companies.some(({ companyId }) => companyId === chosen)
    ? { companyId: chosen }
    : { problem: CHOOSE };
}

/** A rule that needs a field only in some cases names one the form has not:
 * then the refusal at the top of the form says which. */
export function absentNamed(
  tickPress: TickedForm | undefined,
  fieldIds: readonly string[],
): string {
  const names = fieldIds.flatMap((id) =>
    tickPress && Object.hasOwn(tickPress.absent, id)
      ? [`“${tickPress.absent[id]!}”`]
      : [],
  );
  return names.length
    ? ` It is about ${names.join(' and ')}, which your role does not fill in. Ask the owner.`
    : '';
}

/** A Task as a tick opens it: the companies it can be pressed for, and its
 * choices only those the tick may write. */
export interface TickedTask {
  readonly companies: TickedForm['companies'];
  readonly action: Action;
}

/** The fields a record of the operation's type is called by. */
function namesARecord(
  view: RequestRuntimeView,
  operationId: string,
): ReadonlySet<string> {
  const effect = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((one) => one.operationId === operationId)?.effect;
  const type =
    effect && 'entity' in effect
      ? recordLabelFields(view as never, effect.entity.targetId)
      : {};
  return new Set(
    Object.values(type).filter((id): id is string => typeof id === 'string'),
  );
}

/** The same before it is known what those companies are called. */
export interface OpenedTask {
  readonly companyIds: readonly string[];
  readonly action: Action;
}

/** Only a company whose name the person may see can be said, so a Task that can
 * be pressed for none of those is not there. */
export async function tasksOfNamed(
  view: RequestRuntimeView,
  gateway: Reads,
  opened: ReadonlyMap<string, OpenedTask>,
): Promise<ReadonlyMap<string, TickedTask>> {
  const names = new Map<string, TickedForm['companies']>();
  const tasks = new Map<string, TickedTask>();
  for (const [actionId, { action, companyIds }] of opened) {
    const key = companyIds.join();
    if (!names.has(key)) names.set(key, await named(view, gateway, companyIds));
    const companies = names.get(key)!;
    if (companies.length) tasks.set(actionId, { action, companies });
  }
  return tasks;
}

/** What one page has asked already, by operation. */
export type TickOffers = Map<string, Promise<TickPressOffer | null>>;

/**
 * Offered only when everything the Task writes, read from its own definition,
 * is what the tick may write: one step, one field or one choice outside it and
 * the Task is not there. Its lookups are read only after this.
 */
export async function tickedTask(
  view: RequestRuntimeView,
  gateway: Asks,
  action: Action,
  /** The company the page is in; null: a page that has none. */
  pageCompany: string | null,
  offers: TickOffers,
): Promise<OpenedTask | null> {
  if (!action.steps.length) return null;
  const byStep: (readonly string[])[] = [];
  const choices = new Map<string, readonly string[]>();
  for (const step of action.steps) {
    const operationId = step.operation.targetId;
    if (!offers.has(operationId))
      offers.set(
        operationId,
        gateway.previewTickPress(view as never, operationId, null),
      );
    const offer = await offers.get(operationId)!;
    if (!offer) return null;
    byStep.push(offer.companyIds);
    const written = new Set<string>();
    for (const { path, value } of step.bindings) {
      const [part, id, ...deeper] = path;
      if (id === undefined) {
        if (part === 'recordId' || part === 'expectedRevision') continue;
        return null;
      }
      if (deeper.length) return null;
      if (part === 'relations') {
        if (id !== offer.relationId) return null;
        continue;
      }
      const may = offer.fields.get(id);
      if ((part !== 'values' && part !== 'patch') || may === undefined)
        return null;
      // Whether the name is there already is asked where the form is saved.
      if (!offer.part && namesARecord(view, operationId).has(id)) return null;
      written.add(id);
      if (may === true) continue;
      if (value.source === 'literal') {
        if (!may.includes(String(value.value))) return null;
      } else if (value.source === 'input')
        choices.set(
          value.inputId,
          may.filter(
            (one) => choices.get(value.inputId)?.includes(one) ?? true,
          ),
        );
      else return null;
    }
    // A choice nobody makes is a choice too: the press refuses it.
    const adds = step.bindings.some(({ path }) => path[0] === 'values');
    if (
      adds &&
      [...offer.fields].some(([id, may]) => may !== true && !written.has(id))
    )
      return null;
  }
  const inputs: Action['inputs'][number][] = [];
  for (const input of action.inputs) {
    const may = choices.get(input.inputId);
    if (!may) {
      inputs.push(input);
      continue;
    }
    if (input.presentation?.kind !== 'choice') return null;
    const { defaultFrom, defaultValue, ...presentation } = input.presentation;
    const options = presentation.options.filter(({ value }) =>
      may.includes(value),
    );
    if (!options.length) return null;
    inputs.push({
      ...input,
      presentation: {
        ...presentation,
        options,
        ...(defaultValue !== undefined &&
          may.includes(defaultValue) && { defaultValue }),
        ...(defaultFrom && { defaultFrom }),
      },
    } as Action['inputs'][number]);
  }
  const companyIds = byStep[0]!.filter(
    (id) =>
      (pageCompany === null || id === pageCompany.toLowerCase()) &&
      byStep.every((ids) => ids.includes(id)),
  );
  return companyIds.length
    ? { companyIds, action: { ...action, inputs } }
    : null;
}

/**
 * The same Task as its form asks it: where it can be pressed for several
 * companies, "For which company?" is a choice of its own like every other one,
 * asked first and read again before the yes. The one company is written out.
 */
export function taskForCompany({ action, companies }: TickedTask): {
  readonly action: Action;
  readonly companyLine?: string;
} {
  const [only, ...more] = companies;
  if (only && !more.length)
    return {
      action,
      companyLine: `<p data-press-company>${h(`For ${only.label}`)}</p>`,
    };
  return {
    action: {
      ...action,
      inputs: [
        {
          inputId: PRESS_COMPANY,
          label: ASKED,
          orderKey: Number.MIN_SAFE_INTEGER,
          type: 'text',
          required: true,
          presentation: {
            kind: 'choice',
            options: companies.map(({ companyId, label }) => ({
              value: companyId,
              label,
            })),
          },
        } as Action['inputs'][number],
        ...action.inputs,
      ],
    },
  };
}

/** The company a Task of this person's tick was confirmed for. */
export const taskCompanyOf = (
  ticked: TickedTask | undefined,
  inputs: Readonly<Record<string, string>>,
): string | null =>
  ticked?.companies.find(
    ({ companyId }, _, all) =>
      all.length === 1 || companyId === inputs[PRESS_COMPANY],
  )?.companyId ?? null;
