/**
 * MOVE-IN-BOOKS-1: "Kept at" on the page of a saved record that is booked and
 * is stock. The panel shows only where the owner lets the place change, to a
 * person who may edit the record; the write asks the bookings and the stock
 * again, and moves nothing by itself.
 */
import { stockPlaceRelations } from '../../../packages/canonical-model/src/link-set.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { escapeHtml } from './html.js';

export interface PlaceChange {
  readonly operationId: string;
  readonly relationId: string;
}

/** The one operation of this record type that changes where it sits. */
export function placeChangeOf(
  view: RequestRuntimeView,
  entityId: string,
): PlaceChange | null {
  const payload = view.projections.operation.payload;
  const places = stockPlaceRelations(payload);
  const found = parsePinnedOperationCatalog(payload).find(
    (op) =>
      op.lifecycle === 'active' &&
      op.effect.kind === 'setRelationEffect' &&
      // LINK-SET-LATER S3: such a link has a page of its own.
      !op.effect.later &&
      op.effect.entity.targetId === entityId &&
      places.has(String(op.effect.relationId)),
  );
  return found && found.effect.kind === 'setRelationEffect'
    ? {
        operationId: found.operationId,
        relationId: String(found.effect.relationId),
      }
    : null;
}

export interface PlaceForm {
  readonly confirm: boolean;
  readonly expectedRevision: number;
  readonly target: string;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export function readPlaceForm(
  submission: Readonly<Record<string, string>>,
): PlaceForm | null {
  const confirm = submission.placeAction === 'confirm';
  const allowed = [
    'placeAction',
    'expectedRevision',
    'newPlace',
    ...(confirm ? ['confirmationGrant'] : []),
  ];
  const revision = submission.expectedRevision ?? '';
  const target = submission.newPlace ?? '';
  return (confirm || submission.placeAction === 'review') &&
    Object.keys(submission).every((key) => allowed.includes(key)) &&
    /^[1-9]\d{0,14}$/u.test(revision) &&
    UUID.test(target)
    ? { confirm, expectedRevision: Number(revision), target }
    : null;
}

export function placePanel(input: {
  readonly label: string;
  readonly now: { readonly id: string; readonly name: string } | null;
  /** Null: the places cannot be listed for this person. */
  readonly places:
    readonly { readonly recordId: string; readonly label: string }[] | null;
  readonly path: string;
  readonly revision: number;
}): string {
  const label = escapeHtml(input.label);
  const others = input.places?.filter((p) => p.recordId !== input.now?.id);
  const form = !others
    ? '<p>The places cannot be listed for you now, so it cannot be changed here.</p>'
    : !others.length
      ? '<p>There is no other place yet.</p>'
      : `<form method="post" action="${escapeHtml(input.path)}"><input type="hidden" name="placeAction" value="review"><input type="hidden" name="expectedRevision" value="${String(input.revision)}"><div class="form-fields"><label><span>New place</span><select name="newPlace" required><option value="">Choose</option>${others
          .map(
            (p) =>
              `<option value="${escapeHtml(p.recordId)}">${escapeHtml(p.label)}</option>`,
          )
          .join(
            '',
          )}</select></label></div><button type="submit">Change ${label}</button></form>`;
  return `<section class="panel" aria-label="${label}" data-place-change><h2>${label}</h2><p>${input.now ? `Now ${escapeHtml(input.now.name)}. ` : ''}This changes what the record says and moves no stock. Move its stock with a stock transfer first.</p>${form}</section>`;
}

/** Why the place cannot change: the fixed sentences of `LINK_SET_REFUSALS`,
 * which name no record. Only this page can meet them. */
export function placeRefusal(error: unknown): string | null {
  const { code, message, name } = (error ?? {}) as Partial<
    Record<'code' | 'message' | 'name', unknown>
  >;
  return name === 'ModuleRuntimeInterpreterError' &&
    typeof code === 'string' &&
    code.startsWith('MODULE_LINK_SET_')
    ? String(message).replace(`${code}: `, '')
    : null;
}
