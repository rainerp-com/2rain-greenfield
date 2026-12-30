/**
 * BOOKS-PARTS-1: a new version of the application that no longer brings an act of
 * an engine on a page, where the live design has it as a Task of that page. The
 * version is not taken until the company has placed the parts itself: no page
 * loses a button by an upgrade. Nothing here knows a part or a page by name.
 */
import {
  engineParts,
  type EnginePart,
} from '../../canonical-model/src/engine-parts.js';
import { active, rows, target } from '../../canonical-model/src/record-fact.js';
import { buttonEntry } from '../../canonical-model/src/step-catalog.js';
import type { PopupRevision } from '../../canonical-model/src/popup-actions.js';

type Row = Readonly<Record<string, unknown>>;

interface ActsOnPage {
  readonly surfaceId: string;
  readonly label: string;
  /** The engines' own acts it has as Tasks, by their capability. */
  readonly tasks: ReadonlySet<string>;
  /** Those it has a button of. */
  readonly buttons: ReadonlySet<string>;
}
/** Every page that has an act a button of the catalogue asks for. */
function actsOnPages(design: unknown): ActsOnPage[] {
  const capabilityOf = new Map(
    rows(design, 'operations').map((one) => [
      String(one.operationId),
      target((one.effect as Row | undefined)?.capability),
    ]),
  );
  return rows(design, 'surfaces')
    .filter(active)
    .map((surface) => {
      const actions = ((surface.composition as Row | undefined)?.actions ??
        []) as readonly { readonly steps?: readonly Row[] }[];
      return {
        surfaceId: String(surface.surfaceId),
        label: String(surface.label),
        tasks: new Set(
          actions.flatMap(({ steps = [] }) =>
            steps.map((step) =>
              String(capabilityOf.get(target(step.operation))),
            ),
          ),
        ),
        buttons: new Set(
          ((surface.popupActions ?? []) as readonly PopupRevision[]).flatMap(
            ({ status, target: of }) =>
              (status === 'active' &&
                of.kind === 'engineAction' &&
                buttonEntry(of.action)?.button.asksFor) ||
              [],
          ),
        ),
      };
    });
}
const asks = ({ acts = [] }: EnginePart): string[] =>
  acts.flatMap((act) => buttonEntry(act)?.button.asksFor ?? []);

export interface PartKept {
  readonly part: EnginePart;
  readonly page: string;
  readonly pageLabel: string;
}
/** The parts whose acts a page has as Tasks and not yet as buttons. */
export function partsInTasks(design: unknown): PartKept[] {
  return actsOnPages(design).flatMap(({ surfaceId, label, tasks, buttons }) =>
    engineParts().flatMap((part) =>
      asks(part).some((one) => tasks.has(one) && !buttons.has(one))
        ? [{ part, page: surfaceId, pageLabel: label }]
        : [],
    ),
  );
}

/** Why the next version is not taken over the live one, or null. */
export function actsThatGoSentence(
  live: unknown,
  next: unknown,
): string | null {
  const after = new Map(
    actsOnPages(next).map((page) => [page.surfaceId, page]),
  );
  const gone = partsInTasks(live).filter(({ part, page }) => {
    const there = after.get(page);
    const had = actsOnPages(live).find((one) => one.surfaceId === page)!;
    return asks(part).some(
      (one) =>
        had.tasks.has(one) &&
        !there?.tasks.has(one) &&
        !there?.buttons.has(one),
    );
  });
  if (!gone.length) return null;
  const pages = [...new Set(gone.map(({ pageLabel }) => `“${pageLabel}”`))];
  const parts = [...new Set(gone.map(({ part }) => `“${part.label}”`))];
  return `In the new version the buttons of ${parts.join(', ')} on ${pages.join(', ')} are parts that a company adds itself. So that no button is lost, the version you have goes on with every button until you have added them: open Customize, press “Keep these buttons”, and have the change approved. After that the new version can be taken.`;
}

/** Whether a change does this and nothing else: the one change that can be made
 * while a new version waits for it. Taking buttons off such a page is part of it:
 * a full page has no room for the parts before. */
export function onlyKeepsActs(design: unknown, change: unknown): boolean {
  const { kind, patches } = change as Row;
  const members = kind === 'changeSet' ? (patches as readonly Row[]) : [change];
  const waiting = partsInTasks(design);
  return (
    members.length > 0 &&
    (members as readonly Row[]).every(
      (one) =>
        (one.kind === 'declareEnginePart' &&
          one.show === true &&
          waiting.some(
            ({ part, page }) => part.partId === one.part && page === one.page,
          )) ||
        (one.kind === 'addPopupActionRevision' &&
          one.status === 'retired' &&
          waiting.some(({ page }) => page === one.surface)),
    )
  );
}
