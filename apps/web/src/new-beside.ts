/**
 * NEW-BESIDE-1: "+ New ..." beside any link, in any form. What opens is the
 * form of the linked type itself with fewer fields, on an address of its own:
 * it saves where that form saves, so every rule, number, question and refusal
 * of the type is the same code. With the page's script it stands in a frame
 * over the first form, which is never sent; without one the first form is sent
 * along and drawn again afterwards.
 */
import {
  besideAt,
  pinnedNewBeside,
  type NewBeside,
} from '../../../packages/canonical-model/src/new-beside.js';
import { randomUUID } from 'node:crypto';

import { showWhenAnswers } from '../../../packages/canonical-model/src/layout.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  TURN,
  turnedLink,
  turnOf,
} from '../../../packages/canonical-model/src/button-link.js';
import { openedRecordKey } from '../../../packages/runtime/src/opened-record-run.js';
import { roleHiddenFieldIds } from '../../../packages/runtime/src/role-reads.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { escapeHtml as h } from './html.js';
import { FAR_DATES_READ } from './far-dates.js';
import { SAME_NAME_SEEN } from './same-name.js';
import { SUGGESTION_SEEN } from './starting-value-words.js';
import {
  readCompiledSurfaceDataBinding,
  shownInsteadOf,
  surfaceSourceEntityId,
  type CompiledSurfaceDefinition,
} from './surface-contract.js';

/** On the address of a small form: the link it was opened at, empty where the
 * box is no link of the design. */
export const BESIDE = 'beside';
/** What was typed in the search box; it goes into the name. */
export const BESIDE_NAME = 'besideName';
/** Pressed without a script: which small form opens, and how the first form is
 * drawn again. */
export const BESIDE_NEW = 'besideNew';
/** The first form, carried along by the small one. */
export const BESIDE_KEPT = 'besideKept';
/** Buttons of the small form. */
export const BESIDE_CANCEL = 'besideCancel';
export const BESIDE_USE = 'besideUse';
/** The first form is only drawn again, never saved. */
export const BESIDE_BACK = 'besideBack';
/** In what comes back: where the ID of the chosen record goes. */
export const BESIDE_CHOSEN = '{record}';

type Fields = Readonly<Record<string, string>>;

export interface BesideOffer {
  readonly entry: NewBeside;
  readonly label: string;
  readonly href: string;
  /** Its name is private: what was typed in a search box goes nowhere. */
  readonly quiet: boolean;
}
/** A name that is kept from some role of the company. No words are put into it,
 * and so none stand in the address of the small form. */
const privateName = (
  view: RequestRuntimeView,
  nameFieldId: string | null,
): boolean => nameFieldId !== null && roleHiddenFieldIds(view).has(nameFieldId);
const offered = new WeakMap<
  object,
  {
    readonly offers: ReadonlyMap<string, BesideOffer>;
    /** Links that take only what this person cannot mark so. */
    readonly shut: ReadonlySet<string>;
  }
>();

/** A link that takes only records another record speaks for: a customer box
 * takes who has the role of a customer. What has to stand there, with which
 * values, is what the box itself declares; it is added with the new record. */
export interface BesideMark {
  readonly entityId: string;
  readonly relationId: string;
  readonly values: Fields;
}
/** Which records a link takes, where its box says more than their type. */
export function besideEligibility(
  surfaces: readonly CompiledSurfaceDefinition[],
  linkId: string | null,
) {
  for (const { documentEditor: editor } of linkId ? surfaces : [])
    for (const { fieldId, reference } of [
      ...(editor?.headerFields ?? []),
      ...(editor?.lineFields ?? []),
    ])
      if (fieldId === linkId && reference?.eligibility)
        return reference.eligibility;
  return null;
}
export function besideMark(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  linkId: string | null,
): BesideMark | null {
  const asks = besideEligibility(surfaces, linkId);
  const query =
    asks && registeredSemanticQueryFromPinnedView(view, asks.queryId);
  return query
    ? {
        entityId: query.sourceEntityId,
        relationId: asks.relationId,
        values: Object.fromEntries(
          asks.filters.map(({ fieldId, value }) => [fieldId, value]),
        ),
      }
    : null;
}
/** The operation that adds it; null where more would have to be asked. */
export function besideMarking(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  mark: BesideMark,
) {
  const form = besideForm(view, surfaces, mark.entityId);
  if (!form) return null;
  const { create, binding } = form;
  const relations =
    binding.relationInputs.status === 'known'
      ? binding.relationInputs.relationInputs
      : null;
  return create.confirmation !== 'humanRequired' &&
    relations?.some(({ relationId }) => relationId === mark.relationId) &&
    !relations.some(
      ({ relationId, required }) => required && relationId !== mark.relationId,
    ) &&
    !(create.inputFields ?? []).some(
      ({ fieldId, required }) =>
        required && !Object.hasOwn(mark.values, fieldId),
    )
    ? create
    : null;
}

/** The form of a type on which a record is made. */
const besideForm = (
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  entityId: string,
) => {
  for (const surface of surfaces) {
    if (
      surface.lifecycle !== 'active' ||
      surface.surfaceRole !== 'form' ||
      surfaceSourceEntityId(view, surface) !== entityId
    )
      continue;
    const binding = readCompiledSurfaceDataBinding(view, surface);
    const create = binding.operations.find(({ intent }) => intent === 'create');
    if (create) return { surface, binding, create };
  }
  return null;
};

/** Asked once for a page, before it is drawn: which types this person may add
 * in the company of the page. Who may not reads the page as it was. */
export async function loadBeside(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  {
    operationGateway: gateway,
    queryGateway,
  }: {
    readonly operationGateway: Pick<
      SemanticOperationGateway,
      'previewTaskEligibility'
    >;
    readonly queryGateway: Pick<SemanticQueryGateway, 'previewEligibility'>;
  },
  company: string | null,
  /** The field the records of a type are called by. */
  nameFieldOf: (entityId: string) => string | null,
): Promise<void> {
  const said = pinnedNewBeside(view.projections.surface.payload);
  if (!said.length || offered.has(view)) return;
  const found = await Promise.all(
    said.map(async (entry): Promise<readonly [string, BesideOffer][]> => {
      const form = besideForm(view, surfaces, entry.entityId);
      if (!form) return [];
      const { surface, binding, create } = form;
      const scope = binding.query.legalEntityScope;
      const asks = create.systemInputArgumentKey !== undefined;
      if ((asks || scope) && !company) return [];
      const may = await gateway
        .previewTaskEligibility(
          view as never,
          [create.operationId],
          asks ? company : null,
        )
        .catch(() => 'ineligible' as const);
      if (may !== 'eligible') return [];
      // Whoever may not read the type is not shown its form either, and could
      // not choose what they made.
      if (
        (await queryGateway
          .previewEligibility(
            view as never,
            surface.dataSourceQueryId,
            scope ? company : null,
          )
          .catch(() => 'ineligible' as const)) !== 'eligible'
      )
        return [];
      const query = new URLSearchParams({ surface: surface.surfaceId });
      if (scope) query.set(scope.operand.parameterId, company!);
      return [
        [
          entry.entityId,
          {
            entry,
            label: entry.label,
            href: `/?${query.toString()}`,
            quiet: privateName(view, nameFieldOf(entry.entityId)),
          },
        ],
      ];
    }),
  );
  const offers = new Map(found.flat());
  const shut = new Set<string>();
  const marks = new Map<string, BesideMark>();
  for (const { documentEditor: editor } of offers.size ? surfaces : [])
    for (const { fieldId } of [
      ...(editor?.headerFields ?? []),
      ...(editor?.lineFields ?? []),
    ]) {
      const mark = besideMark(view, surfaces, fieldId);
      if (mark) marks.set(fieldId, mark);
    }
  for (const [linkId, mark] of marks) {
    const create = besideMarking(view, surfaces, mark);
    const asks = create?.systemInputArgumentKey !== undefined;
    if (
      !create ||
      (asks && !company) ||
      (await gateway
        .previewTaskEligibility(
          view as never,
          [create.operationId],
          asks ? company : null,
        )
        .catch(() => 'ineligible' as const)) !== 'eligible'
    )
      shut.add(linkId);
  }
  offered.set(view, { offers, shut });
}

/** What is offered at one box, or null. */
export function besideOffer(
  view: RequestRuntimeView,
  entityId: string | null | undefined,
  linkId: string | null,
): BesideOffer | null {
  const known = offered.get(view);
  const offer = entityId ? known?.offers.get(entityId) : undefined;
  return offer &&
    besideAt(offer.entry, linkId) &&
    !(linkId && known!.shut.has(linkId))
    ? {
        ...offer,
        href: `${offer.href}&${new URLSearchParams({ [BESIDE]: linkId ?? '' }).toString()}`,
      }
    : null;
}

/** Whether a form of this page has such a button: then Enter in a box has to
 * find the button it always found first. */
export const besideDefault = (html: string, button: string): string =>
  html.includes(` name="${BESIDE_NEW}"`) ? button : '';

/** How the first form comes back without a script: what is sent with it beside
 * all that was typed. */
export interface BesideReturn {
  readonly chosen: Fields;
  readonly cancelled: Fields;
  /** The search box beside it: what stands there goes into the name. */
  readonly search?: string;
  /** That box is private: its words go nowhere. */
  readonly quiet?: boolean;
  /** Boxes whose answer is not carried along, by what they are called. */
  readonly leaves?: Fields;
}

/** The button beside a box. `control` is the name the box is sent by. */
export function besideButton(
  offer: BesideOffer | null,
  control: string,
  { search: searched, quiet, ...back }: BesideReturn,
  { form, option }: { readonly form?: string; readonly option?: string } = {},
): string {
  if (!offer) return '';
  const search = quiet || offer.quiet ? undefined : searched;
  // The mark of this one opening, for the way without a script; with one the
  // server gives a fresh mark at each press.
  const opens = JSON.stringify({
    href: turnedLink(offer.href, randomUUID()),
    ...back,
    ...(search !== undefined && { search }),
  });
  const mark = option
    ? `class="reference-create" role="option" id="${h(option)}" aria-selected="false" data-reference-create`
    : 'class="link-action beside-new"';
  return `<button type="submit" ${mark}${form ? ` form="${h(form)}"` : ''} name="${BESIDE_NEW}" value="${h(opens)}" formnovalidate data-beside-new="${h(offer.href)}" data-beside-for="${h(control)}"${search ? ` data-beside-search="${h(search)}"` : ''}>+ New ${h(offer.label.toLowerCase())}</button>`;
}
/** Beside a box whose own value names the record. */
export const besideSelect = (
  offer: BesideOffer | null,
  control: string,
  again: Fields,
): string =>
  besideButton(offer, control, {
    chosen: { [control]: BESIDE_CHOSEN, ...again },
    cancelled: again,
  });

/** The first form as it was sent, and how it comes back. */
export interface BesideKept extends BesideReturn {
  readonly url: string;
  readonly fields: Fields;
}
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((one) => typeof one === 'string');
/** An address of our own pages, and nothing else. */
const ownAddress = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('/?');
const parsed = (text: string | undefined): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(text ?? '');
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

/** What a person said yes to, or has read, in the first form. It comes back as
 * it was typed, never as it was agreed: all of this is asked again. */
const GIVEN: ReadonlySet<string> = new Set([
  'confirmed',
  'preparedId',
  'stepDigest',
  'stepProof',
  'stepCarry',
  'creditApplyGrant',
  FAR_DATES_READ,
  // As `surface-runtime.ts` calls what somebody read of records that follow.
  'followsRead',
  SAME_NAME_SEEN,
]);
/** What a page may send (`readFormSubmission`), less what the small form itself
 * may hold: one that is larger would arrive empty. */
const MOST_CARRIED = 256 * 1024 - 48 * 1024;
export const besideTooLong = (kept: string): boolean =>
  Buffer.byteLength(new URLSearchParams({ [BESIDE_KEPT]: kept }).toString()) >
  MOST_CARRIED;

/** Which small form a press without a script opens; null: no such press. */
export function readBesideNew(
  submission: Fields,
  requestUrl: string,
): { readonly href: string; readonly kept: BesideKept } | null {
  const said = parsed(submission[BESIDE_NEW]);
  if (
    !said ||
    !ownAddress(said.href) ||
    !isFields(said.chosen) ||
    !isFields(said.cancelled)
  )
    return null;
  const { pathname, search } = new URL(
    requestUrl,
    'http://surface-runtime.local',
  );
  const leaves = isFields(said.leaves) ? said.leaves : {};
  const fields = Object.fromEntries(
    Object.entries(submission).filter(
      ([name]) =>
        name !== BESIDE_NEW &&
        !Object.hasOwn(leaves, name) &&
        !GIVEN.has(name) &&
        !name.startsWith(SUGGESTION_SEEN) &&
        !name.startsWith('confirmation'),
    ),
  );
  const at = new URL(said.href, 'http://surface-runtime.local');
  if (!isBeside(at)) return null;
  const typed =
    typeof said.search === 'string' ? submission[said.search]?.trim() : '';
  if (typed) at.searchParams.set(BESIDE_NAME, typed.slice(0, 240));
  return {
    href: at.pathname + at.search,
    kept: {
      url: pathname + search,
      fields,
      chosen: said.chosen,
      cancelled: said.cancelled,
      leaves: Object.fromEntries(
        Object.entries(leaves).filter(([name]) => submission[name]),
      ),
    },
  };
}
/** What has to be typed again, because it was not carried along. */
export const besideLeft = ({ leaves = {} }: BesideKept): string =>
  [...new Set(Object.values(leaves))]
    .map((label) => ` “${label}” has to be typed again.`)
    .join('');
export function readBesideKept(submission: Fields): BesideKept | null {
  const said = parsed(submission[BESIDE_KEPT]);
  return said &&
    ownAddress(said.url) &&
    isFields(said.fields) &&
    isFields(said.chosen) &&
    isFields(said.cancelled)
    ? {
        url: said.url,
        fields: said.fields,
        chosen: said.chosen,
        cancelled: said.cancelled,
        ...(isFields(said.leaves) && { leaves: said.leaves }),
      }
    : null;
}
/** Whatever a small form answers leads back to the first form it carries along:
 * a page that has no Cancel of its own gets the way back at its end. */
export function withBesideWay(
  html: string,
  url: URL,
  kept: string | null,
): string {
  if (
    kept === null ||
    !html ||
    html.includes(` name="${BESIDE_CANCEL}"`) ||
    !readBesideKept({ [BESIDE_KEPT]: kept })
  )
    return html;
  const main = html.lastIndexOf('</main>');
  const at = main < 0 ? html.lastIndexOf('</body>') : main;
  return `${html.slice(0, at)}<form method="post" action="${h(url.pathname + url.search)}" data-beside-way><input type="hidden" name="${BESIDE_KEPT}" value="${h(kept)}"><button type="submit" class="secondary-action" name="${BESIDE_CANCEL}" value="yes">Back to your form</button></form>${html.slice(at)}`;
}
/** What was saved, above whatever form comes back. */
export const besideSaid = (html: string, said: string): string =>
  said
    ? html.replace(
        /<main\b[^>]*>/u,
        (main) =>
          `${main}<p class="operation-feedback" role="status" data-beside-said>${h(said)}</p>`,
      )
    : html;
/** What the first form is sent again with; `recordId` null: nothing chosen. */
export function besideSentAgain(
  kept: BesideKept,
  recordId: string | null,
): Fields {
  const back = recordId === null ? kept.cancelled : kept.chosen;
  return {
    ...kept.fields,
    ...Object.fromEntries(
      Object.entries(back).map(([name, value]) => [
        name,
        value.replaceAll(BESIDE_CHOSEN, recordId ?? ''),
      ]),
    ),
    [BESIDE_BACK]: 'yes',
  };
}

/** What a small form is, on the surface it is drawn from. */
export interface BesideForm {
  /** What it asks; every other field stands on the type's own page. */
  readonly fieldIds: ReadonlySet<string>;
  /** The links among them. */
  readonly relationIds: ReadonlySet<string>;
  /** What stands in its boxes when it opens. */
  readonly starts: Fields;
  readonly kept: string | null;
  /** What is added with it because the link takes nothing else. */
  readonly marks: readonly string[];
  /** What its address ends with, so that whatever it answers is one too. */
  readonly address: string;
  /** The type's own form, where a refusal names nothing this one could ask. */
  readonly whole: string | null;
  /** One press on "+ New" is one opening: the record it makes, and the key it
   * is saved under, are the same through a refusal, Back and a reload. */
  readonly recordId: string;
  readonly key: string;
}
/** The address of a small form without its mark: a new opening of it. */
export const besideAnew = (url: URL): string => {
  const bare = new URL(url);
  bare.searchParams.delete(TURN);
  bare.searchParams.delete(BESIDE_NAME);
  return bare.pathname + bare.search;
};
/** The same address with a fresh mark; null where it has one. */
export const besideTurned = (url: URL): string | null =>
  turnOf(url) ? null : turnedLink(url.pathname + url.search, randomUUID());

const markWords = (
  surfaces: readonly CompiledSurfaceDefinition[],
  mark: BesideMark | null,
): readonly string[] => {
  const fields = surfaces.flatMap(({ fields: all }) => all ?? []);
  return Object.entries(mark?.values ?? {}).map(([fieldId, value]) => {
    const field = fields.find((one) => one.fieldId === fieldId);
    return (
      (field && 'options' in field
        ? field.options?.find(({ optionId }) => optionId === value)?.label
        : undefined) ?? value
    );
  });
};

const wholeForm = (url: URL): string => {
  const own = new URL(besideAnew(url), url);
  own.searchParams.delete(BESIDE);
  return own.pathname + own.search;
};

/** The small form of a type. Null: it cannot be added from there (any more). */
export function besideSurface(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  url: URL,
  {
    also,
    kept,
    surfaces,
    nameFieldId,
    whole,
  }: {
    /** Whether the refusal names nothing that could be asked here. */
    readonly whole: boolean;
    /** Asked too: what a refusal named, or was sent. */
    readonly also: ReadonlySet<string>;
    readonly kept: string | null;
    readonly surfaces: readonly CompiledSurfaceDefinition[];
    /** The field its records are called by. */
    readonly nameFieldId: string | null;
  },
): CompiledSurfaceDefinition | null {
  const linkId = url.searchParams.get(BESIDE) || null;
  const entityId = surfaceSourceEntityId(view, surface);
  const entry = pinnedNewBeside(view.projections.surface.payload).find(
    (one) => one.entityId === entityId,
  );
  if (
    !entry ||
    !besideAt(entry, linkId) ||
    surface.surfaceRole !== 'form' ||
    url.searchParams.has('record')
  )
    return null;
  const binding = readCompiledSurfaceDataBinding(view, surface);
  const create = binding.operations.find(({ intent }) => intent === 'create');
  const turn = turnOf(url);
  if (!create || !turn) return null;
  const once = (part: string) =>
    openedRecordKey(
      turn,
      `beside ${part} ${JSON.stringify([view.tenantId, view.environmentId, view.principalId, besideAnew(url)])}`,
    );
  const asks = new Set([...entry.asks, ...also]);
  const required = (create.inputFields ?? []).flatMap((field) =>
    field.required ? [field.fieldId] : [],
  );
  const relations =
    binding.relationInputs.status === 'known'
      ? binding.relationInputs.relationInputs
      : [];
  const typed = url.searchParams.get(BESIDE_NAME)?.trim();
  const named = (create.inputFields ?? []).find(
    ({ fieldId, kind }) =>
      fieldId === nameFieldId &&
      kind === 'textFieldType' &&
      (asks.has(fieldId) || required.includes(fieldId)),
  );
  const starts = !privateName(view, nameFieldId);
  const { documentEditor: _lines, layouts, ...rest } = surface;
  void _lines;
  const fieldIds = new Set([...required, ...asks]);
  const relationIds = new Set(
    relations.flatMap(({ relationId, required: must }) =>
      must || asks.has(relationId) ? [relationId] : [],
    ),
  );
  const asked = (id: string) => fieldIds.has(id) || relationIds.has(id);
  return shownInsteadOf(surface, {
    ...rest,
    ...(layouts && {
      layouts: layouts.map((layout) => {
        const { showWhen, ...body } = layout.body;
        // A field stands where its company put it; one that waits for a field
        // that is not asked here is shown at once.
        const waits = showWhen?.filter(
          (rule) => asked(rule.field) && asked(showWhenAnswers(rule)?.on ?? ''),
        );
        return {
          ...layout,
          body: {
            ...body,
            ...(waits?.length && { showWhen: waits }),
            sections: body.sections
              .map((section) => ({
                ...section,
                fields: section.fields
                  .filter(({ id }) => asked(id))
                  .map((field) => ({ ...field, tier: 'always' as const })),
              }))
              .filter(({ fields }) => fields.length > 0),
          },
        };
      }),
    }),
    ...(rest.form?.fields && {
      form: {
        ...rest.form,
        fields: rest.form.fields.map(({ disclosure: _more, ...field }) => {
          void _more;
          return field;
        }),
      },
    }),
    beside: {
      fieldIds,
      relationIds,
      starts: named && typed && starts ? { [named.fieldId]: typed } : {},
      kept,
      marks: markWords(surfaces, besideMark(view, surfaces, linkId)),
      address: turnedLink(
        `&${new URLSearchParams({ [BESIDE]: linkId ?? '' }).toString()}`,
        turn,
      ),
      whole: whole ? wholeForm(url) : null,
      recordId: once('record'),
      key: once('key'),
    },
  });
}

/** What stands at the end of the small form, inside it. */
export const besideFormPart = ({ kept, marks, whole }: BesideForm): string =>
  `${whole === null ? '' : `<p data-beside-whole>If it needs something that is not asked here: <a href="${h(whole)}" target="_blank" rel="noopener">open the whole form</a> in a new window.</p>`}${marks.length ? `<p class="form-field__hint" data-beside-marks>This link takes only what is noted as ${h(marks.map((one) => `“${one}”`).join(', '))}, so that is added with it.</p>` : ''}<p class="form-field__hint" data-beside-note>It is saved as a record of its own when you press Save, also if you leave the other form without saving.</p>${kept === null ? '' : `<input type="hidden" name="${BESIDE_KEPT}" value="${h(kept)}">`}`;
/** The way out of it. In a frame the page around it closes it. */
export const besideCancel = (
  { kept }: Pick<BesideForm, 'kept'>,
  list: string,
  form = ' form="surface-record-form"',
): string =>
  kept === null
    ? `<a class="secondary-action" data-form-cancel data-beside-cancel href="${h(list)}">Cancel</a>`
    : `<button type="submit"${form} class="secondary-action" name="${BESIDE_CANCEL}" value="yes" formnovalidate data-beside-cancel>Cancel</button>`;

/** The page after the small form: the one around its frame reads what was
 * chosen; whoever opened the address by itself reads it. */
export function besideMade(made: {
  readonly recordId: string | null;
  readonly label: string;
  readonly said: string;
  readonly href: string | null;
}): string {
  return `<main class="standalone__card" role="status" data-beside-made data-record="${h(made.recordId ?? '')}" data-label="${h(made.label)}"><p data-beside-says>${h(made.said)}</p>${made.href ? `<p><a class="secondary-action" href="${h(made.href)}">Open the record</a></p>` : ''}</main>`;
}

/** The same opening was saved before, and what it says now is another thing. */
export const besideSavedAlready = (
  made: { readonly recordId: string; readonly label: string },
  url: URL,
  kept: string | null,
): string =>
  `<main class="standalone__card" role="alert" data-beside-already><p>${h(`“${made.label}” was saved already. Nothing was saved again.`)}</p><form method="post" action="${h(url.pathname + url.search)}">${kept === null ? '' : `<input type="hidden" name="${BESIDE_KEPT}" value="${h(kept)}">`}<button type="submit" class="primary-action" name="${BESIDE_USE}" value="${h(made.recordId)}">Use this one</button> <button type="submit" class="secondary-action" name="${BESIDE_CANCEL}" value="yes" data-beside-cancel>Cancel</button></form>${kept === null ? `<p><a href="${h(besideAnew(url))}">Add another one</a></p>` : ''}</main>`;

/** A page asked for as a small form has no menu around it, and may stand in a
 * frame of our own site. */
export const isBeside = (url: URL): boolean => url.searchParams.has(BESIDE);
export const besidePage = (html: string): string =>
  html.replace(/<body(?=[\s>])(?! data-beside)/u, '<body data-beside');
