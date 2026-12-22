import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../../packages/runtime/src/list-behavior/index.js';
import { ACCOUNT_LINK_READ_OUTPUT } from '../../../packages/canonical-model/src/constants.js';
import { escapeHtml } from './html.js';
import { pageHeading, renderPage } from './customize-screen.js';
import {
  pickerEnumerationQuery,
  readCompiledSurfaceManifest,
} from './surface-contract.js';
import {
  pickerListSurfaceFor,
  type SurfaceRuntimeGateways,
} from './surface-runtime.js';

/**
 * STAFF-PICKERS-1. The Staff and Decisions pages may read no contact and no
 * company. This ERP page lists them through the ordinary List query, under the
 * signed-in person's own permissions and field rules, and hands the one chosen
 * back with a name the identity service vouched for (staff-names.ts in the
 * API). It changes nothing: the choice is reviewed and signed over there.
 */
export type StaffNameKind = 'contact' | 'company';
export interface StaffNameRow {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly state: string | null;
}
export interface StaffTransport {
  readonly csrf: string;
  readonly identityOrigin: string;
  readonly sealNames?: (
    names: readonly {
      kind: StaffNameKind;
      id: string;
      name: string;
      detail: string;
    }[],
  ) => Promise<readonly string[]>;
}
const PAGE = 25;

/** The entity a sign-in may be linked to, or the companies' own. */
function sourceEntity(view: RequestRuntimeView, kind: StaffNameKind) {
  const payload = view.projections.query.payload as unknown as {
    queries: { queryId: string }[];
  };
  for (const { queryId } of payload.queries) {
    const query = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      query &&
      query.queryType !== 'aggregate' &&
      (kind === 'contact'
        ? query.readModel?.resultFields[ACCOUNT_LINK_READ_OUTPUT]
        : queryId.endsWith(':query.legal_entity_list'))
    )
      return query.sourceEntityId;
  }
  throw new Error('No list of names in this release.');
}

export async function loadStaffNames(
  view: RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'queryGateway' | 'accountLinkStates'>,
  kind: StaffNameKind,
  search: string,
) {
  const entityId = sourceEntity(view, kind);
  const target = pickerListSurfaceFor(
    view,
    readCompiledSurfaceManifest(view).surfaces.filter(
      (surface) => surface.lifecycle === 'active',
    ),
    entityId,
  );
  const nameField = target?.binding.displayFieldId;
  if (!target || !nameField || target.binding.query.queryType === 'aggregate')
    throw new Error('No list of names in this release.');
  const query = pickerEnumerationQuery(
    view,
    target.surface,
    target.binding.query,
  );
  const text = search.trim().slice(0, 64);
  const { records, listCoverage } = requireSharedListResult(
    await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        includeArchived: false,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          pageSize: Math.min(PAGE, query.maximumResultCount),
          search: text,
          matchMode: 'substring',
          sort: [{ fieldId: nameField, direction: 'ascending' }],
          relationLabels: [],
        },
      },
    }),
  );
  const usable = records.filter(
    (record) =>
      !record.archived &&
      // As the address settings page: a company that is no longer active.
      !Object.entries(record.values).some(
        ([field, value]) =>
          field.endsWith('legal_entity_status') &&
          typeof value === 'string' &&
          !value.endsWith('_active'),
      ),
  );
  const states =
    kind === 'contact' && gateways.accountLinkStates
      ? await gateways.accountLinkStates(
          view,
          entityId,
          usable.map((record) => record.recordId),
        )
      : [];
  const rows = usable.map((record, index): StaffNameRow => {
    const shown = (field: string) => {
      const value = record.displayValues?.[field] ?? record.values[field];
      return typeof value === 'string' &&
        value.trim() &&
        !record.withheldFieldIds?.includes(field)
        ? value.trim()
        : null;
    };
    return {
      id: record.recordId,
      name: shown(nameField) ?? 'Name not shown',
      // Two of the same name: the number or code, then any other short text.
      detail: query.selections
        .map(({ fieldId }) => fieldId)
        .filter((field) => /_(?:number|code|contact_summary)$/u.test(field))
        .flatMap((field) => shown(field) ?? [])
        .join(' · ')
        .slice(0, 120),
      state: states[index] ?? null,
    };
  });
  return { kind, search: text, rows, more: listCoverage.hasMore };
}

export async function renderStaffNames(
  listed: Awaited<ReturnType<typeof loadStaffNames>>,
  identityOrigin: string,
  seal: NonNullable<StaffTransport['sealNames']>,
  stylesheetHref: string,
) {
  const { kind, rows } = listed;
  const h = escapeHtml;
  const sealed = rows.length
    ? await seal(
        rows.map(({ id, name, detail }) => ({ kind, id, name, detail })),
      )
    : [];
  const page = identityOrigin + (kind === 'contact' ? '/staff' : '/decisions');
  const title =
    kind === 'contact'
      ? 'Choose the contact a sign-in belongs to'
      : 'Choose the company for a staff role';
  const items = rows.map((row, index) => {
    const words = `${h(row.name)}${row.detail ? ' · ' + h(row.detail) : ''}`;
    const state =
      row.state === null
        ? ''
        : row.state === 'Not linked'
          ? ' · No sign-in linked'
          : row.state === 'Not eligible'
            ? ' · Cannot be linked: this contact does not have the active role a sign-in needs'
            : ` · Linked to ${h(row.state)}`;
    const id = ` <small>ID ${h(row.id)}</small>`;
    return row.state === 'Not eligible'
      ? `<li data-staff-name="${h(row.id)}">${words}${state}${id}</li>`
      : `<li data-staff-name="${h(row.id)}"><a href="${h(
          page +
            '#' +
            new URLSearchParams({ chosen: sealed[index]! }).toString(),
        )}">${words}</a>${state}${id}</li>`;
  });
  return renderPage(
    stylesheetHref,
    title,
    pageHeading(title) +
      `<form class="panel" method="get"><input type="hidden" name="staff-names" value="${kind}"><label>Search by name<input name="search" maxlength="64" value="${h(listed.search)}"></label><button class="primary-action">Search</button></form>` +
      (items.length
        ? `<ul class="panel">${items.join('')}</ul>`
        : '<p class="panel">Nothing you may read matches.</p>') +
      (listed.more
        ? '<p>More names match. Type part of the name to find the others.</p>'
        : '') +
      `<p><a href="${h(page)}">Back without choosing</a></p>`,
  );
}
