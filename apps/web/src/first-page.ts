import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import {
  boundFirstPages,
  firstPagePartKey,
  type FirstPage,
  type FirstPagePart,
} from '../../../packages/canonical-model/src/first-page.js';
import type { LateAnswer } from '../../../packages/canonical-model/src/step-deadline.js';
import { reportQueryId } from '../../../packages/canonical-model/src/declared-report.js';
import type { SemanticOperationGateway } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  entityLabel,
  findRelatedSurface,
  surfaceHref,
  surfaceSupportsRuntimeIntent,
} from './component-registry.js';
import {
  readCompiledSurfaceDataBinding,
  type CompiledSurfaceDefinition,
} from './surface-contract.js';
import {
  launcherMetrics,
  launcherTiles,
  type LauncherTile,
} from './surface-launcher.js';
import { lateHref, type LatePageGateway } from './step-late.js';

/**
 * FIRST-PAGE-1: the page a role meets first, put together from the parts the
 * company chose, each asked with this person's own rights. A part they may not
 * see is not there, not even by its name; nothing here is a permission.
 */
export const FIRST_PAGE_PARAMETER = 'home';

export interface HeldRolesPageGateway {
  read(view: never, company: string | null): Promise<readonly string[]>;
}

type View = RuntimeViewContract.RequestRuntimeView;
export type FirstPageShown =
  | {
      readonly kind: 'card';
      readonly key: string;
      readonly label: string;
      readonly href: string;
      /** Null: it could not be read just now. */
      readonly value: string | null;
    }
  | { readonly kind: 'list'; readonly key: string; readonly tile: LauncherTile }
  | {
      readonly kind: 'report' | 'create';
      readonly key: string;
      readonly label: string;
      readonly href: string;
    }
  | {
      readonly kind: 'late';
      readonly key: string;
      readonly href: string;
      readonly answer: LateAnswer;
    };

/** The pages of the release for these roles, in the order of the names. */
export function firstPagesFor(
  view: View,
  held: readonly string[],
): readonly (FirstPage & { readonly label: string })[] {
  const payload = view.projections.surface.payload as {
    readonly firstPageRoles?: Readonly<Record<string, string>>;
  };
  return boundFirstPages(payload)
    .filter((page) => held.includes(page.roleKey))
    .map((page) => ({
      ...page,
      label: payload.firstPageRoles?.[page.roleKey] ?? page.roleKey,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

interface Gateways {
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
  readonly stepLate?: LatePageGateway;
}

/** One part as this person meets it, or null when it is not theirs to see. */
async function shownPart(
  view: View,
  part: FirstPagePart,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  gateways: Gateways,
  now: Date,
): Promise<FirstPageShown | null> {
  const key = firstPagePartKey(part);
  if (part.kind === 'late') {
    if (!company || !gateways.stepLate) return null;
    const answer = await gateways.stepLate.read(view as never, { company });
    return answer.kind === 'unavailable' || answer.kind === 'undeclared'
      ? null
      : { kind: 'late', key, href: lateHref(company), answer };
  }
  const surface = surfaces.find((one) => one.surfaceId === part.surface);
  if (!surface) return null;
  const { queryGateway } = gateways;
  const links = {
    view,
    ...(company && { legalEntitySelection: [company] }),
  };
  if (part.kind === 'report') {
    if (
      !surface.report ||
      !company ||
      !(await queryGateway.previewReport(
        view,
        reportQueryId(surface.report.reportId),
        company,
      ))
    )
      return null;
    return {
      kind: 'report',
      key,
      label: surface.label,
      href: `/?${new URLSearchParams({ surface: surface.surfaceId, collectionCompany: company }).toString()}`,
    };
  }
  const binding = readCompiledSurfaceDataBinding(view, surface);
  if (part.kind === 'create') {
    const operation = binding.operations.find((one) => one.intent === 'create');
    if (
      !operation ||
      !surfaceSupportsRuntimeIntent(view, surface, surfaces, 'create') ||
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operation.operationId],
        company,
      )) !== 'eligible'
    )
      return null;
    return {
      kind: 'create',
      key,
      label: `New ${entityLabel(surface).toLowerCase()}`,
      href: surfaceHref(surface, undefined, false, links),
    };
  }
  const { list } = surface;
  if (!list) return null;
  // A figure or a view that rests on a value this person may not see would say
  // something of it, if only that it is there.
  const withheld = await queryGateway.previewWithheldFields(
    view,
    binding.query.queryId,
    company ? [company] : [],
  );
  const shown = list.views.find((one) => one.viewId === part.view);
  if (
    (part.kind === 'card' &&
      part.sumField !== undefined &&
      withheld.has(part.sumField)) ||
    shown?.filters.some(({ field }) => withheld.has(field)) ||
    (shown?.before && withheld.has(shown.before.field))
  )
    return null;
  const name = shown ? `${surface.label}, ${shown.label}` : surface.label;
  if (part.kind === 'card') {
    const sum =
      part.sumField === undefined
        ? null
        : (list.columns.find((column) => column.field === part.sumField)
            ?.label ?? 'Sum');
    const [card] = await launcherMetrics(
      view,
      [
        {
          metricId: key,
          label: sum === null ? name : `${sum}: ${name}`,
          surface: part.surface,
          ...(part.view && { view: part.view }),
          ...(part.sumField && { sumField: part.sumField }),
        },
      ] as never,
      surfaces,
      company,
      queryGateway,
      now,
    );
    return card
      ? {
          kind: 'card',
          key,
          label: card.label,
          href: card.href,
          value: card.value,
        }
      : null;
  }
  const page = findRelatedSurface(view, surface, surfaces, 'record');
  const [tile] = await launcherTiles(
    view,
    {
      kind: 'surfaceLauncher',
      schemaVersion: 'v6',
      tiles: [
        {
          tileId: key,
          label: name,
          description: '',
          orderKey: 0,
          surface: part.surface,
          ...(part.view && { view: part.view }),
          ...(page && { preview: { recordSurface: page.surfaceId } }),
        },
      ],
    } as never,
    surfaces,
    company,
    queryGateway,
    now,
    null,
    true,
    true,
  );
  if (!tile) return null;
  const { preview } = tile;
  return {
    kind: 'list',
    key,
    tile: preview
      ? {
          ...tile,
          preview: {
            ...preview,
            list: {
              ...preview.list,
              columns: preview.list.columns.filter(
                (column) => !withheld.has(column.field),
              ),
            },
          },
        }
      : tile,
  };
}

/** The parts of a page, in the company's order, without those that are not
 * this person's to see. One at a time: each read takes a connection. */
export async function firstPageParts(
  view: View,
  page: FirstPage,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  gateways: Gateways,
  now: Date,
): Promise<readonly FirstPageShown[]> {
  const found: FirstPageShown[] = [];
  for (const part of page.parts) {
    // A part that fails is left out; it never takes the page with it.
    const shown = await shownPart(
      view,
      part,
      surfaces,
      company,
      gateways,
      now,
    ).catch(() => null);
    if (shown) found.push(shown);
  }
  return found;
}

/** The page each person chose last, until the program starts again: with two
 * roles, the one that opens first. It decides nothing else. */
const chosen = new Map<string, string>();
export const rememberFirstPage = (person: string, roleKey: string): void => {
  chosen.set(person, roleKey);
};
export const rememberedFirstPage = (person: string): string | undefined =>
  chosen.get(person);
