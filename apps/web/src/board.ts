import { RULE_WORTH_SEEN } from '../../../packages/canonical-model/src/currency-words.js';
import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  isViewerBoundView,
  hasCondition,
  readsLinkedRecords,
} from '@north-star/canonical-model';
import { renderViewTabs, surfaceHref } from './component-registry.js';
import { displayFieldValue } from './field-value-format.js';
import type { WordsAsked } from '../../../packages/canonical-model/src/words-agreed.js';
import type { BoardMove, SurfaceBoard } from '@north-star/canonical-model';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import {
  moveDeclaresLinkedStep,
  moveLinkedStepWhere,
  requiresIssueReview,
  evaluateRegisteredOperationPrecondition,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  declaredViewFilters,
  readDeclaredListState,
} from './list-declaration.js';
import { escapeHtml as h } from './html.js';
import type {
  CompiledSurfaceDefinition,
  CompiledSurfaceDataBinding,
  CompiledSurfaceOperationBinding,
} from './surface-contract.js';
import type {
  SurfaceRuntimeGateways,
  SurfaceRuntimeSubmission,
} from './surface-runtime.js';

const key = randomBytes(32);
function seal(binding: string, values: readonly (string | number)[]) {
  const data = Buffer.from(JSON.stringify(values)).toString('base64url');
  return (
    data +
    '.' +
    createHmac('sha256', key)
      .update(binding)
      .update('\0')
      .update(data)
      .digest('base64url')
  );
}
function unseal(binding: string, token: string) {
  const [data, signature, extra] = token.split('.');
  if (!data || !signature || extra || token.length > 4096) return null;
  const expected = createHmac('sha256', key)
    .update(binding)
    .update('\0')
    .update(data)
    .digest();
  const actual = Buffer.from(signature, 'base64url');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
    return null;
  const values: unknown = JSON.parse(
    Buffer.from(data, 'base64url').toString('utf8'),
  );
  return Array.isArray(values) ? (values as unknown[]) : null;
}
const hidden = (name: string, value: string | number) =>
  `<input type="hidden" name="${h(name)}" value="${h(String(value))}">`;
const link = (url: URL, changes: Record<string, string | null>) => {
  const params = new URLSearchParams(url.search);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) params.delete(name);
    else params.set(name, value);
  }
  return '/?' + params.toString();
};
type Move = BoardMove;
interface StageView {
  stateId: string;
  label: string;
  role?: string;
}
interface BoardContext {
  view: RequestRuntimeView;
  surface: CompiledSurfaceDefinition;
  board: SurfaceBoard;
  /** Chosen stages, in order, labelled from the active release. */
  stages: StageView[];
  moveLabel: (move: Move) => string;
  factLabel: (fieldId: string) => string;
  owner: CompiledSurfaceDefinition;
  record: CompiledSurfaceDefinition;
  binding: CompiledSurfaceDataBinding;
  url: URL;
  scope: Readonly<Record<string, ImmutableJsonValue>>;
  company: string | null;
  gateways: SurfaceRuntimeGateways;
}
export function boardContext(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  binding: CompiledSurfaceDataBinding,
  url: URL,
  scope: BoardContext['scope'],
  gateways: SurfaceRuntimeGateways,
): BoardContext {
  const board = surface.board!;
  const owner = surfaces.find(
    (s) => s.surfaceId === board.body.listSurfaceId && s.lifecycle === 'active',
  );
  const record = surfaces.find(
    (s) =>
      s.surfaceId === board.body.recordSurfaceId && s.lifecycle === 'active',
  );
  if (!owner?.list || !record)
    throw new Error('The Board collection is unavailable.');
  const company = binding.query.legalEntityScope
    ? url.searchParams.get(binding.query.legalEntityScope.operand.parameterId)
    : null;
  // Labels render from the active release; a stage without one shows its ID.
  const labels = surface.boardPresentation;
  const stages = board.body.grouping.stages.map(({ stateId }) => {
    const shown = labels?.stages.find((s) => s.stateId === stateId);
    return {
      stateId,
      label: shown?.label ?? stateId,
      ...(shown?.role && { role: shown.role }),
    };
  });
  return {
    view,
    surface,
    owner,
    record,
    board,
    stages,
    moveLabel: (move) =>
      labels?.moves.find((m) => m.operationId === move.operationId)?.label ??
      move.transitionId,
    factLabel: (fieldId) =>
      labels?.facts.find((f) => f.fieldId === fieldId)?.label ?? fieldId,
    binding,
    url,
    scope,
    company,
    gateways,
  };
}
function viewFilters(c: BoardContext) {
  const list = c.owner.list!;
  const state = readDeclaredListState(list, c.url);
  const selected = list.views.find(
    (v) => v.viewId === c.url.searchParams.get('view'),
  );
  // A progress/figure predicate needs the List's projections. It cannot be
  // represented as a stored-field filter on a Board.
  if (selected && !compatible(selected))
    throw new Error('This saved view needs the List.');
  return [...declaredViewFilters(list, state, selected)];
}
function compatible(
  v: NonNullable<CompiledSurfaceDefinition['list']>['views'][number],
) {
  return (
    !v.open &&
    !v.supply &&
    !v.before &&
    !v.band &&
    !isViewerBoundView(v) &&
    !readsLinkedRecords(v) &&
    !hasCondition(v)
  );
}
function bindingKey(c: BoardContext, purpose: string) {
  return JSON.stringify([
    purpose,
    c.view.principalId,
    c.view.tenantId,
    c.view.environmentId,
    c.view.release.contentHash,
    c.view.pointer.fence,
    c.company,
    c.surface.surfaceId,
    c.board.revisionId,
    viewFilters(c),
  ]);
}
async function readRows(
  c: BoardContext,
  stages: string[],
  position: { after?: string; recordId?: string } = {},
) {
  if (c.company === null && c.binding.query.legalEntityScope)
    throw new Error('Choose a company.');
  if (
    c.owner.dataSourceQueryId !== c.board.body.listQuery.queryId &&
    (await c.gateways.queryGateway.previewEligibility(
      c.view,
      c.owner.dataSourceQueryId,
      c.company,
    )) !== 'eligible'
  )
    throw new Error('The collection is unavailable.');
  const result = await c.gateways.queryGateway.invoke(c.view, {
    queryId: c.board.body.listQuery.queryId,
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    arguments: {
      ...c.scope,
      boardPage: {
        surfaceId: c.surface.surfaceId,
        revisionId: c.board.revisionId,
        stages,
        filters: viewFilters(c),
        ...position,
      },
    },
  });
  if (
    result.outcome !== 'exact' ||
    result.boardCoverage?.revisionId !== c.board.revisionId
  )
    throw new Error('Board coverage is unavailable.');
  return {
    records: result.records,
    partial: result.boardCoverage.scanLimitReached,
  };
}
async function authorizedMoves(c: BoardContext, moves: Move[]) {
  const allowed = await Promise.all(
    moves.map(
      async (m) =>
        !requiresIssueReview(c.view, m.operationId) &&
        (await c.gateways.operationGateway.previewTaskEligibility(
          c.view,
          [m.operationId],
          c.company,
        )) === 'eligible',
    ),
  );
  return moves.filter((_, i) => allowed[i]);
}
/**
 * LINKED-STEP S1 (A6, note §10 Doors): a move that also does a linked step is
 * reviewed on the record's page only (`prepareMoveReview`), so the board
 * cannot confirm it -- but it does not drop it silently either: where the
 * move was, the card links to the record page with a plain line.
 */
async function linkedMoveDoors(c: BoardContext, moves: Move[]) {
  const allowed = await Promise.all(
    moves.map(
      async (m) =>
        moveDeclaresLinkedStep(c.view, m.operationId) &&
        (await c.gateways.operationGateway.previewTaskEligibility(
          c.view,
          [m.operationId],
          c.company,
        )) === 'eligible',
    ),
  );
  return moves.filter((_, i) => allowed[i]);
}
function recordMoves(
  c: BoardContext,
  record: SemanticRecordDto,
  moves: Move[],
) {
  return moves.filter((m) => {
    const operation = c.binding.operations.find(
      (o) => o.operationId === m.operationId,
    );
    return (
      operation &&
      operation.intent === 'command' &&
      m.fromStateId === record.values[c.board.body.grouping.state.fieldId] &&
      evaluateRegisteredOperationPrecondition(
        operation.precondition,
        record.values,
      ).outcome === 'holds'
    );
  });
}
export async function boardSlots(c: BoardContext, focusRecordId?: string) {
  const { body } = c.board;
  const { url } = c;
  const stages = c.stages;
  const stateFieldId = body.grouping.state.fieldId;
  const perStage = Math.min(10, c.binding.query.maximumResultCount - 1);
  const maxStages = Math.min(
    6,
    Math.floor(c.binding.query.maximumResultCount / (perStage + 1)),
  );
  const selected = url.searchParams.get('stage');
  const index = selected ? stages.findIndex((s) => s.stateId === selected) : 0;
  if (index < 0) throw new Error('Unknown Board stage.');
  const currentStage = stages[index]!.stateId;
  const visible = stages.slice(
    Math.floor(index / maxStages) * maxStages,
    Math.floor(index / maxStages) * maxStages + maxStages,
  );
  const cursor = url.searchParams.get('cards');
  let after: string | undefined;
  let message =
    url.searchParams.get('resetListOptions') === 'yes'
      ? '<p role="status">List-only search, filters and sorting were reset for this Board.</p>'
      : '';
  if (cursor) {
    const anchor = unseal(bindingKey(c, 'page'), cursor);
    if (
      anchor &&
      anchor[0] === selected &&
      selected &&
      typeof anchor[1] === 'string'
    ) {
      const row = (await readRows(c, [selected], { recordId: anchor[1] }))
        .records[0];
      if (row && row.revision === anchor[2]) after = row.recordId;
    }
    if (!after)
      message =
        '<p role="status">This page changed. Showing the first cards.</p>';
  }
  const pageStages =
    after && selected ? visible.filter((s) => s.stateId === selected) : visible;
  const page = await readRows(
    c,
    pageStages.map((s) => s.stateId),
    after ? { after } : {},
  );
  const moves = await authorizedMoves(
    c,
    body.grouping.moves.filter((m) =>
      page.records.some((r) => r.values[stateFieldId] === m.fromStateId),
    ),
  );
  const doors = await linkedMoveDoors(
    c,
    body.grouping.moves.filter((m) =>
      page.records.some((r) => r.values[stateFieldId] === m.fromStateId),
    ),
  );
  const canReadRecord =
    (await c.gateways.queryGateway.previewEligibility(
      c.view,
      body.getQueryId,
      c.company,
    )) === 'eligible';
  let focusCard = false;
  const columns = pageStages
    .map((stage) => {
      const matches = page.records.filter(
        (r) => r.values[stateFieldId] === stage.stateId,
      );
      const cards = matches.slice(0, perStage);
      const next = matches.length > perStage ? cards.at(-1) : null;
      const more = next
        ? `<a href="${h(link(url, { stage: stage.stateId, cards: seal(bindingKey(c, 'page'), [stage.stateId, next.recordId, next.revision]) }))}">More ${h(stage.label)} cards</a>`
        : page.partial
          ? '<p role="status">Narrow the search. This stage is partially loaded.</p>'
          : '';
      // A count is exact only when the whole stage was read on this page.
      const whole = !next && !page.partial && !after;
      const count = whole
        ? String(cards.length)
        : cards.length
          ? `${String(cards.length)}+`
          : '';
      return `<section class="board-column" data-selected="${stage.stateId === currentStage}" data-board-stage="${h(stage.stateId)}"${stage.role ? ` data-status-role="${h(stage.role)}"` : ''}><div class="board-column-head"><h2>${h(stage.label)}</h2>${count ? `<span class="board-count">${count}<span class="sr-only"> ${whole ? (cards.length === 1 ? 'card' : 'cards') : 'cards or more'}</span></span>` : ''}</div>${
        cards.length
          ? `<ul>${cards
              .map((r) => {
                const titleValue = r.values[body.title.fieldId];
                const title =
                  titleValue == null
                    ? r.recordId
                    : displayFieldValue(
                        c.view,
                        r,
                        body.title.fieldId,
                        titleValue,
                      );
                const offered = recordMoves(c, r, moves);
                const movable = offered.length > 0;
                // SCREENS-UPGRADE-1: the stages this card may be dropped on,
                // named by the server. A drop only opens the review.
                const targets = [...new Set(offered.map((m) => m.toStateId))];
                if (movable && r.recordId === focusRecordId) focusCard = true;
                const recordHref = surfaceHref(c.record, r.recordId, false, {
                  view: c.view,
                  legalEntitySelection: c.company ? [c.company] : [],
                });
                const controls =
                  (movable
                    ? `<form method="post" action="${h(link(url, {}))}">${hidden('boardAction', 'open')}${hidden('recordId', r.recordId)}${hidden('expectedRevision', r.revision)}${hidden('sourceState', stage.stateId)}<input type="hidden" name="targetState" value=""><button id="move-${h(r.recordId)}"${r.recordId === focusRecordId ? ' autofocus' : ''} aria-label="Move card: ${h(title)}">Move card</button></form>`
                    : '') +
                  (canReadRecord
                    ? recordMoves(c, r, doors)
                        .map(
                          (m) =>
                            `<a data-linked-step-door href="${h(recordHref)}">Open ${h(title)} to ${h(c.moveLabel(m))}; this also does ${h(moveLinkedStepWhere(c.view, m.operationId))}</a>`,
                        )
                        .join('')
                    : '');
                const facts = body.facts
                  .flatMap(({ fieldId }) => {
                    const value = r.values[fieldId];
                    return value == null
                      ? []
                      : [
                          `<div><dt>${h(c.factLabel(fieldId))}</dt><dd>${h(displayFieldValue(c.view, r, fieldId, value))}</dd></div>`,
                        ];
                  })
                  .join('');
                return `<li${movable ? ` data-board-card data-board-title="${h(title)}" data-board-targets="${h(JSON.stringify(targets))}"` : ''}>${canReadRecord ? `<a href="${h(surfaceHref(c.record, r.recordId, false, { view: c.view, legalEntitySelection: c.company ? [c.company] : [] }))}">${h(title)}</a>` : h(title)}<span class="status-pill"${stage.role ? ` data-status-role="${h(stage.role)}"` : ''}>${h(stage.label)}</span>${facts ? `<dl>${facts}</dl>` : ''}${controls}</li>`;
              })
              .join('')}</ul>`
          : page.partial
            ? ''
            : '<p>No cards</p>'
      }${more}</section>`;
    })
    .join('');
  const currentView = url.searchParams.get('view');
  return {
    title: `<h1 id="board-heading" tabindex="-1"${focusRecordId && !focusCard ? ' autofocus' : ''}>${h(c.surface.label)}</h1>`,
    savedViews: renderViewTabs(
      'board-saved-views',
      'Saved views',
      c.owner.list!.views.filter(compatible).map((v) => ({
        href: link(url, { view: v.viewId, cards: null }),
        label: v.label,
        ...(v.viewId === currentView && { current: 'page' }),
      })),
    ),
    stageSelector: `<div class="board-stages"${visible.length === stages.length ? ' data-all-shown' : ''}>${renderViewTabs(
      'board-stage-tabs',
      'Select stage',
      stages.map((s) => ({
        href: link(url, { stage: s.stateId, cards: null }),
        label: s.label,
        ...(s.stateId === currentStage && { current: 'true' }),
      })),
    )}</div>`,
    columns: message + `<div class="board-columns">${columns}</div>`,
  };
}

export type BoardTaskResult =
  | { html: string; statusCode: number }
  | {
      operation: CompiledSurfaceOperationBinding;
      submission: SurfaceRuntimeSubmission;
    };
export async function boardTask(
  c: BoardContext,
  form: SurfaceRuntimeSubmission,
  /** What a person reads above Confirm when the card still holds money. */
  heldWarning: (operationId: string) => Promise<string | undefined>,
  /** TAKEN-LINE-1: what is asked beside Confirm, sent along with it. */
  asked: (operationId: string) => Promise<string>,
  /** OUTSIDE-1-A4: the words nobody has agreed to for this record yet. */
  wordsAsked: (operationId: string) => Promise<readonly WordsAsked[]>,
  /** CURRENCY-1: what a posting rule books at home: said, and bound by the yes. */
  worthOf: (operationId: string) => Promise<string | null>,
): Promise<BoardTaskResult> {
  const { body } = c.board;
  const stages = c.stages;
  const stateFieldId = body.grouping.state.fieldId;
  const back = `<a href="${h(link(c.url, { cards: null }))}#board-heading">Cancel move and return to Board</a>`;
  const refuse = (message: string, statusCode = 409) => ({
    html: `<section role="alert"><h1>Move card</h1><p>${h(message)}</p>${back}</section>`,
    statusCode,
  });
  const recordId = form.recordId ?? '',
    revision = Number(form.expectedRevision),
    state = form.sourceState ?? '';
  if (
    !stages.some((s) => s.stateId === state) ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  )
    return refuse('The move is invalid.');
  const frame = bindingKey(c, 'move');
  const key = form.idempotencyKey ?? '';
  const intent = [recordId, revision, state, key];
  const valid = (suffix: string) =>
    JSON.stringify(unseal(frame, form.boardTicket ?? '')) ===
    JSON.stringify([...intent, suffix]);
  const opId = form.operationId ?? '';
  // A confirm or choice without this server's ticket for this exact intent is
  // forged or replayed across principals, companies or releases.
  if (form.boardAction === 'confirm' && !valid(opId))
    return refuse('Open the move again.', 403);
  if (form.boardAction === 'choose' && !valid('choose'))
    return refuse('Open the move again.', 403);
  const permissions = await authorizedMoves(
    c,
    body.grouping.moves.filter((m) => m.fromStateId === state),
  );
  const current = (
    await readRows(
      c,
      c.stages.map((s) => s.stateId),
      { recordId },
    )
  ).records[0];
  const currentStage = stages.find(
    (s) => s.stateId === current?.values[stateFieldId],
  );
  const changed = () =>
    refuse(
      currentStage
        ? 'This card changed. Its current stage is ' +
            currentStage.label +
            '. Review the card before moving it again.'
        : 'This card changed or is unavailable. Refresh the Board.',
    );
  if (!current) return changed();
  const start = stages.find((s) => s.stateId === state)!.label;
  const title = h(String(current.values[body.title.fieldId] ?? recordId));
  const task = (html: string) => ({
    html: `<section class="composition-task-context" data-board-task><h1>Move card</h1><p>${title} · ${h(start)}</p>${html}${back}</section>`,
    statusCode: 200,
  });
  /** OUTSIDE-1-A4: words are agreed to on the page of the record alone, so the
   * board asks for no yes to them, and none for the move: it says where. */
  const agreedElsewhere = async (move: Move) => {
    const words = await wordsAsked(move.operationId);
    if (!words.length) return null;
    const label = h(c.moveLabel(move));
    const mayOpen =
      (await c.gateways.queryGateway.previewEligibility(
        c.view,
        body.getQueryId,
        c.company,
      )) === 'eligible';
    return task(
      `<p role="alert" data-words-elsewhere>${label} asks a person to agree to ${words.map((one) => `“${h(one.title)}”`).join(' and ')} first. That is not done on a board: open the page of ${title} and press ${label} there. Nothing was agreed to and nothing was changed.</p>${mayOpen ? `<a class="primary-action" href="${h(surfaceHref(c.record, recordId, false, { view: c.view, legalEntitySelection: c.company ? [c.company] : [] }))}">Open ${title}</a> ` : ''}`,
    );
  };
  // A signed confirmation uses exactly the reviewed operation and revision. Let
  // the gateway distinguish a replay of its own receipt from a stale new request.
  if (form.boardAction === 'confirm') {
    const bound = permissions.find((m) => m.operationId === opId);
    const operation = c.binding.operations.find(
      (o) => o.operationId === bound?.operationId,
    );
    if (
      !operation ||
      (operation.confirmation === 'humanRequired' && !form.confirmationGrant)
    )
      return refuse('Review this move before confirming.', 403);
    return (await agreedElsewhere(bound!)) ?? { operation, submission: form };
  }
  if (current.revision !== revision || currentStage?.stateId !== state)
    return changed();
  const moves = recordMoves(c, current, permissions);
  const formStart = (action: string, reqKey: string, token: string) =>
    `<form method="post" action="${h(link(c.url, {}))}">${hidden('boardAction', action)}${hidden('recordId', recordId)}${hidden('expectedRevision', revision)}${hidden('sourceState', state)}${hidden('idempotencyKey', reqKey)}${hidden('boardTicket', token)}`;
  const review = async (
    move: Move,
    operation: CompiledSurfaceOperationBinding,
    reviewKey: string,
  ) => {
    const elsewhere = await agreedElsewhere(move);
    if (elsewhere) return elsewhere;
    const worth = await worthOf(operation.operationId);
    const grant =
      operation.confirmation === 'humanRequired'
        ? await c.gateways.operationMediation.renderConfirmationGrant(
            c.view,
            c.gateways.operationMediation.issueOrdinaryGrant(
              c.view,
              operation.operationId,
              {
                recordId,
                expectedRevision: revision,
                ...(worth !== null && { [RULE_WORTH_SEEN]: worth }),
              },
            ),
          )
        : null;
    const warning = await heldWarning(operation.operationId);
    // CURRENCY-1: what the yes is bound to is said, also where it changed in between.
    const words =
      worth === null || warning?.includes(worth)
        ? warning
        : [warning, worth].filter(Boolean).join(' ');
    return task(
      `<p>${h(c.moveLabel(move))} moves ${title} from ${h(start)} to ${h(stages.find((s) => s.stateId === move.toStateId)!.label)}.</p>` +
        (words ? `<p role="alert" data-held-money>${h(words)}</p>` : '') +
        formStart(
          'confirm',
          reviewKey,
          seal(frame, [
            recordId,
            revision,
            state,
            reviewKey,
            operation.operationId,
          ]),
        ) +
        hidden('operationId', operation.operationId) +
        (grant ? hidden('confirmationGrant', grant) : '') +
        (worth === null ? '' : hidden(RULE_WORTH_SEEN, worth)) +
        (await asked(operation.operationId)) +
        `<button>Confirm ${h(c.moveLabel(move))}</button></form>`,
    );
  };
  if (form.boardAction === 'open') {
    if (!moves.length)
      return refuse('No move is available for this card.', 403);
    const nonce = randomUUID();
    // SCREENS-UPGRADE-1: a card dropped on a stage names it. One way there
    // opens its review; several ask which; none leaves the card where it is.
    const target = form.targetState || null;
    const there = target ? moves.filter((m) => m.toStateId === target) : moves;
    if (!there.length)
      return refuse('This card cannot move to that stage. Nothing changed.');
    const only = target && there.length === 1 ? there[0]! : null;
    const direct = c.binding.operations.find(
      (o) => o.operationId === only?.operationId,
    );
    if (only && direct) return review(only, direct, nonce);
    return task(
      formStart(
        'choose',
        nonce,
        seal(frame, [recordId, revision, state, nonce, 'choose']),
      ) +
        `<label>Destination and action <select name="operationId">${there.map((m) => `<option value="${h(m.operationId)}">${h(stages.find((s) => s.stateId === m.toStateId)!.label)} · ${h(c.moveLabel(m))}</option>`).join('')}</select></label><button>Review move</button></form>`,
    );
  }
  const move = moves.find((m) => m.operationId === opId);
  const operation = c.binding.operations.find(
    (o) => o.operationId === move?.operationId,
  );
  if (!move || !operation) return refuse('This move is unavailable.', 403);
  if (form.boardAction === 'choose') return review(move, operation, key);
  return refuse('Review this move before confirming.');
}

export async function changedBoardCard(
  c: BoardContext,
  form: SurfaceRuntimeSubmission,
) {
  const { body } = c.board;
  const current = (
    await readRows(
      c,
      c.stages.map((s) => s.stateId),
      { recordId: form.recordId ?? '' },
    )
  ).records[0];
  if (!current || current.revision === Number(form.expectedRevision))
    return null;
  const stage = c.stages.find(
    (s) => s.stateId === current.values[body.grouping.state.fieldId],
  );
  if (!stage) return null;
  return (
    '<section role="alert"><h1>Move card</h1><p>This card changed. Its current stage is ' +
    h(stage.label) +
    '.</p><a href="' +
    h(link(c.url, { stage: stage.stateId, cards: null })) +
    '#board-heading">Review the card</a></section>'
  );
}
