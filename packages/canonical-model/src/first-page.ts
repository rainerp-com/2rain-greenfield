import { compareCodeUnits } from './diagnostics.js';
import { z } from 'zod';
import { pagePartKey, pagePartSchemas } from './page-parts.js';

import { formedSources, standsAnywhere } from './engine-sources.js';
import { isLiveForm, type LIVE_FORMS } from './source-forms.js';

/**
 * FIRST-PAGE-1: what each role of the company meets first, in the company's
 * own order. One optional v6 key, `firstPages`, beside `staffRoles`: a list of
 * parts that name lists, reports and forms the design has. It is no grant: each
 * part is asked with the person's own rights when the page is opened, and a
 * part they may not see is not there. A role without an entry opens Today.
 */
export const FIRST_PAGE_SURFACE_READER = 233;
export const MAX_FIRST_PAGE_PARTS = 12;

const part = (id: z.ZodType<string>) => {
  const { card, list, report, create, known, late } = pagePartSchemas(id);
  // A list shows its first rows here.
  return z.discriminatedUnion('kind', [
    card,
    list,
    report,
    create,
    known,
    late,
  ]);
};

export const firstPageSchemas = (id: z.ZodType<string>) => ({
  firstPages: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
        parts: z
          .array(part(id))
          .min(1)
          .max(MAX_FIRST_PAGE_PARTS)
          .refine(
            (all) => new Set(all.map(firstPagePartKey)).size === all.length,
            'A part stands on a page once',
          ),
      }),
    )
    .min(1)
    .max(32)
    .refine(
      (all) => new Set(all.map((one) => one.roleKey)).size === all.length,
      'One page for each role',
    )
    .optional(),
});
export type FirstPagePart = z.infer<ReturnType<typeof part>>;
export interface FirstPage {
  readonly schemaVersion: 'v6';
  readonly roleKey: string;
  readonly parts: readonly FirstPagePart[];
}

/** One spelling of a part: what a form and the assistant choose it by. */
export const firstPagePartKey = (one: FirstPagePart): string =>
  pagePartKey(one);

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';

export const firstPagesOf = (def: unknown) =>
  rows(def, 'firstPages') as unknown as readonly FirstPage[];
export const declaresFirstPages = (def: unknown): boolean =>
  firstPagesOf(def).length > 0;
/** CHAT-BLOCK-1: the sources whose rows a page shows by their form, on a role's
 * first page or on one of the company's own. An older reader refuses such a
 * part. */
export const formSourcesOnPages = (def: unknown): readonly string[] =>
  [...rows(def, 'firstPages'), ...rows(def, 'ownPages')].flatMap((page) =>
    rows(page, 'parts').flatMap((one) =>
      one.kind === 'known' ? [String(one.source)] : [],
    ),
  );
const FORM_NAMES: Readonly<Record<(typeof LIVE_FORMS)[number], string>> = {
  talk: 'Talk',
  standing: 'What runs, and where it stands',
  ticks: 'Tasks to tick off',
};

export interface FirstPageChoice {
  readonly value: string;
  readonly label: string;
  readonly part: FirstPagePart;
  /** The read it asks for: a role without it would not meet the part. */
  readonly permissionId: string | null;
}

/** The operation that makes a record of a type from its own form. */
export function createOperationOf(def: unknown, entityId: string) {
  return rows(def, 'operations').find((operation) => {
    const effect = operation.effect as Row | undefined;
    return (
      active(operation) &&
      effect?.kind === 'createRecordEffect' &&
      ref(effect.entity) === entityId
    );
  });
}

/** What a saved view may say and still have every record in it. */
const SHOWS_ALL = new Set(['viewId', 'label', 'orderKey', 'filters', 'layout']);
/** Whether the view a list opens leaves records out. Such a list is what it is
 * called only through its views: Counter sales reads every sales order. */
function firstViewNarrows(views: readonly Row[]): boolean {
  const first = Math.min(...views.map((view) => Number(view.orderKey)));
  return views.some(
    (view) =>
      Number(view.orderKey) === first &&
      (rows(view, 'filters').length > 0 ||
        Object.keys(view).some(
          (key) => view[key] !== undefined && !SHOWS_ALL.has(key),
        )),
  );
}

/** Everything a first page can be made of, by the names people know. */
export function firstPageChoices(
  def: unknown,
  /** Sources a change takes away: a list over one is no part any more. */
  gone?: ReadonlySet<string>,
): readonly FirstPageChoice[] {
  const queries = new Map(rows(def, 'queries').map((q) => [q.queryId, q]));
  const fields = new Map(
    [
      ...rows(def, 'fields'),
      ...rows(def, 'derivedDecimals'),
      ...rows(def, 'derivedTotals'),
      ...rows(def, 'rollups'),
      ...rows(def, 'calculatedDisplayFields'),
    ].map((f) => [f.fieldId, String(f.label ?? f.fieldId)]),
  );
  const entities = new Map(
    rows(def, 'entities').map((e) => [e.entityId, String(e.label)]),
  );
  const lines = new Set(
    rows(def, 'relations')
      .filter((r) => active(r) && r.ownership === 'parentScopedChild')
      .map((r) => ref(r.sourceEntity)),
  );
  const choices: FirstPageChoice[] = [];
  const add = (
    part: FirstPagePart,
    label: string,
    permissionId: string | null,
  ) =>
    choices.push({ value: firstPagePartKey(part), label, part, permissionId });
  if (rows(def, 'stepDeadlines').length)
    add({ kind: 'late' }, 'Late: what is late and what is due today', null);
  const surfaces = [...rows(def, 'surfaces')]
    .filter(active)
    .sort((a, b) => compareCodeUnits(String(a.label), String(b.label)));
  for (const surface of surfaces) {
    const id = String(surface.surfaceId);
    const label = String(surface.label);
    const query = queries.get(ref(surface.dataSource));
    const list = surface.list as Row | undefined;
    if (surface.report)
      add(
        { kind: 'report', surface: id },
        `Report: ${label}`,
        query ? ref(query.permission) : null,
      );
    if (
      surface.surfaceRole !== 'list' ||
      surface.report ||
      !list ||
      !query ||
      !active(query) ||
      query.queryType !== 'list' ||
      query.tier !== 'q0' ||
      query.readModel
    )
      continue;
    // SMART-LIST-1: rows an engine gives ask for rights of their own, which
    // the page's query does not say; what is not a person's is not shown.
    const source = list.source as { readonly sourceId: string } | undefined;
    if (source && gone?.has(source.sourceId)) continue;
    const read = source ? null : ref(query.permission);
    const views = rows(list, 'views');
    const sums =
      list.progress || list.figures
        ? []
        : ((query.listSumFields ?? []) as readonly string[]);
    for (const view of firstViewNarrows(views)
      ? views
      : [undefined, ...views]) {
      const at = {
        surface: id,
        ...(view && { view: String(view.viewId) }),
      };
      const name = view ? `${label}, ${String(view.label)}` : label;
      add({ kind: 'card', ...at }, `Number of records: ${name}`, read);
      for (const sumField of sums)
        add(
          { kind: 'card', ...at, sumField },
          `Sum of ${fields.get(sumField) ?? sumField}: ${name}`,
          read,
        );
      add({ kind: 'list', ...at }, `List: ${name}`, read);
    }
  }
  for (const surface of surfaces) {
    if (surface.surfaceRole !== 'form') continue;
    const entityId = ref(queries.get(ref(surface.dataSource))?.sourceEntity);
    const operation = createOperationOf(def, entityId);
    const type = entities.get(entityId);
    if (!operation || type === undefined || lines.has(entityId)) continue;
    add(
      { kind: 'create', surface: String(surface.surfaceId) },
      `Button: new ${type.toLowerCase()}`,
      ref(operation.permission),
    );
  }
  for (const source of formedSources(def).values())
    if (standsAnywhere(source) && !gone?.has(source.sourceId)) {
      const { kind } = source.form;
      if (isLiveForm(kind))
        add(
          { kind: 'known', source: source.sourceId, show: kind },
          `${FORM_NAMES[kind]}: ${source.label}`,
          null,
        );
    }
  return choices;
}

/** The sources of the lists that first pages and own pages show. */
export function firstPageSources(def: unknown): readonly string[] {
  const shown = new Set(
    // PAGES-1: a company's own pages show lists as well.
    [...rows(def, 'firstPages'), ...rows(def, 'ownPages')].flatMap((page) =>
      rows(page, 'parts').flatMap((one) =>
        typeof one.surface === 'string' ? [one.surface] : [],
      ),
    ),
  );
  const known = formSourcesOnPages(def);
  return shown.size === 0
    ? known
    : known.concat(
        rows(def, 'surfaces').flatMap(({ surfaceId, list }) => {
          const source = (list as Row | undefined)?.source as
            { readonly sourceId: string } | undefined;
          return source && shown.has(String(surfaceId))
            ? [source.sourceId]
            : [];
        }),
      );
}

/** The role a page of the design is for, and what is wrong with it. */
export function firstPageProblem(
  def: unknown,
  goneSources?: ReadonlySet<string>,
): { readonly rule: string; readonly subject: string } | null {
  const pages = firstPagesOf(def);
  if (pages.length === 0) return null;
  const known = new Set(
    firstPageChoices(def, goneSources).map((one) => one.value),
  );
  const roles = new Map(
    rows(def, 'staffRoles').map((r) => [r.roleKey, String(r.label)]),
  );
  const names = new Map(
    rows(def, 'surfaces').map((s) => [s.surfaceId, String(s.label)]),
  );
  for (const page of pages) {
    const role = roles.get(page.roleKey);
    if (role === undefined)
      return {
        subject: page.roleKey,
        rule: `Nobody has the role “${page.roleKey}” any more. Take its first page off first.`,
      };
    // What an engine gives is idle once it is gone, as in a part of a record
    // page: it is not there, and stops no other change.
    const gone = page.parts.find(
      (one): one is Exclude<FirstPagePart, { kind: 'known' }> =>
        one.kind !== 'known' && !known.has(firstPagePartKey(one)),
    );
    if (gone)
      return {
        subject: page.roleKey,
        rule:
          gone.kind === 'late'
            ? `The first page of “${role}” shows what is late, and no stage would have a day it must be done by. Take Late off that page first.`
            : `The first page of “${role}” shows ${names.get(gone.surface) ? `“${names.get(gone.surface)!}”` : 'a part'} in a way that would no longer be there. Take that part off the page first.`,
      };
  }
  return null;
}

/** What the roles with a page are called, by their keys. */
export function firstPageRoles(def: unknown): Record<string, string> {
  const pages = new Set(firstPagesOf(def).map((page) => page.roleKey));
  return Object.fromEntries(
    rows(def, 'staffRoles')
      .filter((role) => pages.has(String(role.roleKey)))
      .map((role) => [String(role.roleKey), String(role.label)]),
  );
}

/** The pages of a pinned surface payload; empty when undeclared. */
export const boundFirstPages = firstPagesOf;
