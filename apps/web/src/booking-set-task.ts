import { randomUUID } from 'node:crypto';
import type { TimelineSource } from '../../../packages/canonical-model/src/resource-timeline-schema.js';
import {
  offsetLabel,
  resolveTypedEntry,
} from '../../../packages/canonical-model/src/date-time-field.js';
import {
  SavedExactBooking as savedBooking,
  ExactOwnerUsage as selections,
  ExactResourceOffers,
  type SavedBooking,
  ExactSetChangeInput,
  ExactSetHoldInput,
} from '../../../packages/canonical-model/src/booking-binding-schema.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import type { CompiledSurfaceDefinition } from './surface-contract.js';
import type {
  SurfaceRuntimeGateways,
  SurfaceRuntimeSubmission,
} from './surface-runtime.js';
import { escapeHtml as esc } from './html.js';

type Slot = Extract<TimelineSource, { kind: 'bookingSlot' }>;
function declarations(view: RequestRuntimeView, entity: string) {
  return parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((op) =>
    'booking' in op &&
    op.booking?.bindingVersion === 'booking.exactSet/v1' &&
    op.booking.ownerEntity === entity &&
    op.lifecycle === 'active'
      ? [{ op, b: op.booking }]
      : [],
  );
}
type Declaration = ReturnType<typeof declarations>[number];
const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`;
const button = (name: string, value: string, label: string) =>
  `<button name="${esc(name)}" value="${esc(value)}">${esc(label)}</button>`;
async function currentGroups(
  view: RequestRuntimeView,
  queryId: string,
  recordId: string,
  company: string,
  gateways: SurfaceRuntimeGateways,
) {
  const query = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!query || !('readModel' in query) || !query.readModel?.resultFields.usage)
    throw new Error('Booking detail is unavailable.');
  const scope = query.legalEntityScope;
  const result = await gateways.queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId,
    arguments: {
      recordId,
      ...(scope && {
        [scope.operand.parameterId]:
          scope.cardinality === 'exactlyOne' ? company : [company],
      }),
      usage: { from: '0001-01-01T00:00:00Z', until: '9999-12-30T00:00:00Z' },
    },
  });
  const row = result.records[0];
  if (result.outcome !== 'exact' || !row || row.archived)
    throw new Error('This job is unavailable.');
  const usage = selections.parse(
    row.values[query.readModel.resultFields.usage],
  );
  if (usage.ownerScope.companyId !== company)
    throw new Error('This job is unavailable in the selected company.');
  const groups = new Map<string, SavedBooking[]>();
  for (const raw of usage.bookings) {
    const parsed = savedBooking.safeParse(raw);
    if (!parsed.success) continue;
    const member = parsed.data,
      group = groups.get(member.groupId) ?? [];
    group.push(member);
    groups.set(member.groupId, group);
  }
  return groups;
}
function canChange(d: Declaration, ms: SavedBooking[], verb: string) {
  return (
    ms.length === d.b.slots.length &&
    d.b.slots.every((slot) =>
      ms.some(
        (m) =>
          m.slotId === slot &&
          m.set.id === d.b.setId &&
          m.set.revision === d.b.setRevision,
      ),
    ) &&
    ms.every((m) =>
      verb === 'confirm'
        ? m.state === 'hold'
        : ['hold', 'confirmed'].includes(m.state),
    )
  );
}
export async function bookingSetActions(
  view: RequestRuntimeView,
  entity: string,
  recordId: string,
  company: string,
  gateways: SurfaceRuntimeGateways,
) {
  const eligible = await Promise.all(
    declarations(view, entity).map(async (d) =>
      d.b.usageQueryId &&
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [d.op.operationId, ...d.b.memberOperations],
        company,
      )) === 'eligible'
        ? d
        : null,
    ),
  );
  const reads = new Map<string, Promise<Map<string, SavedBooking[]>>>();
  const forms = [];
  for (const d of eligible) {
    if (!d || !d.b.usageQueryId) continue;
    const action = button(
      'bookingSet',
      d.op.operationId,
      d.op.label ?? d.b.operation,
    );
    if (d.b.operation === 'hold') {
      if (d.b.availabilityQueries)
        forms.push('<form method="post">' + action + '</form>');
      continue;
    }
    if (!reads.has(d.b.usageQueryId))
      reads.set(
        d.b.usageQueryId,
        currentGroups(
          view,
          d.b.usageQueryId,
          recordId,
          company,
          gateways,
        ).catch(() => new Map()),
      );
    for (const [groupId, members] of await reads.get(d.b.usageQueryId)!) {
      if (canChange(d, members, d.b.operation))
        forms.push(
          '<form method="post">' +
            hidden('groupId', groupId) +
            action +
            '</form>',
        );
    }
  }
  return forms.join('');
}
function sourcesFor(
  surfaces: readonly CompiledSurfaceDefinition[],
  d: Declaration,
) {
  for (const surface of surfaces) {
    const body = surface.calendarResourceRows?.body;
    if (body?.entityId !== d.b.ownerEntity) continue;
    const sources = d.b.slots.map((id) =>
      body.sources.find(
        (source): source is Slot =>
          source.kind === 'bookingSlot' && source.slotId === id,
      ),
    );
    if (sources.every((s): s is Slot => s !== undefined))
      return { sources, body };
  }
  throw new Error('The resource choices are unavailable.');
}
export async function bookingSetTask(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  entity: string,
  recordId: string,
  company: string,
  s: SurfaceRuntimeSubmission,
  gateways: SurfaceRuntimeGateways,
) {
  const choices = declarations(view, entity);
  const d = choices.find((item) => item.op.operationId === s.bookingSet);
  if (
    !d ||
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [d.op.operationId, ...d.b.memberOperations],
      company,
    )) !== 'eligible'
  )
    throw new Error('This action is unavailable.');
  const { sources, body } = sourcesFor(surfaces, d);
  const get = async (
    queryId: string,
    extra: Record<string, string | Record<string, string>> = {},
  ) => {
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    const res = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
        ...extra,
      },
    });
    if (res.outcome !== 'exact' || !res.records[0] || res.records[0].archived)
      throw new Error('This job is unavailable.');
    return res.records[0];
  };
  const owner = await get(body.getQueryId);
  if (!d.b.usageQueryId) throw new Error('Booking detail is unavailable.');
  const readGroups = () =>
    currentGroups(view, d.b.usageQueryId!, recordId, company, gateways);
  const groups = await readGroups();
  const current = groups.get(s.groupId ?? '');
  const title = d.op.label ?? 'Reserve resources';
  const base = hidden('bookingSet', d.op.operationId);
  let message = '',
    review = '';
  if (s.confirmationGrant && s.prepared && s.idempotencyKey) {
    const args = (
      d.b.operation === 'hold' ? ExactSetHoldInput : ExactSetChangeInput
    ).parse(JSON.parse(s.prepared));
    const answer = await gateways.operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: d.op.operationId,
        input: {
          recordId,
          expectedRevision: Number(s.expectedRevision),
          arguments: args,
        },
        idempotencyKey: s.idempotencyKey,
        confirmationGrant: s.confirmationGrant,
      },
      gateways.operationMediation.issueInvocation(view, 'UI', company),
    );
    if (answer.outcome === 'succeeded') {
      const receipt = answer.capabilityResult;
      const groupId =
        receipt && typeof receipt === 'object' && 'groupId' in receipt
          ? receipt.groupId
          : null;
      const fresh = await readGroups();
      const committed =
        (typeof groupId === 'string' ? fresh.get(groupId) : undefined)?.flatMap(
          (r) => {
            const source = sources.find((slot) => slot.slotId === r.slotId);
            return source
              ? [
                  '<li>' +
                    esc(source.roleLabel) +
                    ' · ' +
                    esc(r.agreed.start) +
                    ' – ' +
                    esc(r.agreed.end) +
                    ' · ' +
                    esc(r.state) +
                    '</li>',
                ]
              : [];
          },
        ) ?? [];
      return {
        title,
        html:
          '<p role="status">Resources ' +
          { hold: 'held', confirm: 'confirmed', cancel: 'cancelled' }[
            d.b.operation
          ] +
          '.</p><ul>' +
          committed.join('') +
          '</ul>',
      };
    }
    message = 'No longer available. Review the current resources and hours.';
  }
  const pages = await Promise.all(
    sources.map(async (source, i) => {
      const query = registeredSemanticQueryFromPinnedView(
        view,
        source.windowQueryId,
      );
      const operand = query?.legalEntityScope?.operand.parameterId;
      const member = current?.find((m) => m.slotId === source.slotId);
      const resource = member?.resourceId ?? s['resource' + i];
      const ask = async (selection: { ids?: string[]; cursor?: string }) => {
        const res = await gateways.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: source.windowQueryId,
          arguments: {
            ...(operand && { [operand]: company }),
            resourceWindow: {
              company,
              ...(s.day && { date: s.day }),
              slots: [source.slotId],
              rows: 20,
              resourceLabel: source.resourceTitle.fieldId,
              ownerFields: [body.title.fieldId],
              filters: {},
              ...selection,
            },
          },
        });
        return res.resourceWindow;
      };
      const cursor = s['more' + i] ?? s['page' + i];
      let page = await ask(
        member ? { ids: [member.resourceId] } : cursor ? { cursor } : {},
      );
      if (page?.restart) page = await ask({});
      if (
        !page ||
        (member &&
          !page.resources.some((r) => r.recordId === member.resourceId))
      )
        throw new Error('Resource details are unavailable.');
      if (
        resource &&
        !member &&
        !page.resources.some((r) => r.recordId === resource)
      ) {
        const selected = await ask({ ids: [resource] });
        if (selected?.resources[0])
          page = {
            ...page,
            resources: [selected.resources[0], ...page.resources],
          };
      }
      return { source, page, resource, member, cursor };
    }),
  );
  const first = pages[0]!.page;
  if (
    pages.some(
      ({ page }) =>
        page.calendarId !== first.calendarId ||
        page.calendarVersion !== first.calendarVersion,
    )
  )
    throw new Error('The company calendar changed.');
  const list = pages
    .map(({ source, page, member, resource, cursor }, i) => {
      if (member)
        return `<li>${esc(source.roleLabel)} · ${esc(page.resources[0]?.label ?? 'Resource')} · ${esc(member.agreed.start)} – ${esc(member.agreed.end)} · ${esc(member.state)}</li>`;
      return `<fieldset><legend>${esc(source.roleLabel)}</legend><label>Resource <select name="resource${i}" required><option value="">Choose a resource</option>${page.resources.map((r) => `<option value="${esc(r.recordId)}"${resource === r.recordId ? ' selected' : ''}>${esc(r.label ?? r.recordId)}</option>`).join('')}</select></label>${cursor ? hidden('page' + i, cursor) : ''}${page.cursor ? '<button formnovalidate name="more' + i + '" value="' + esc(page.cursor) + '">More resources</button>' : ''}${(
        ['start', 'end'] as const
      )
        .map((key) => {
          const value =
            s[key + i] ?? first.date + (key === 'start' ? 'T08:00' : 'T11:00');
          const offset = s[key + 'Offset' + i];
          const resolved = resolveTypedEntry(value, first.zone);
          const offsets =
            resolved.status === 'refused' && 'offsets' in resolved
              ? resolved.offsets
              : undefined;
          return (
            `<label>${key === 'start' ? 'Start' : 'End'} <input type="datetime-local" name="${key}${i}" value="${esc(value)}" required></label>` +
            (offsets
              ? `<label>Offset <select name="${key}Offset${i}" required><option value="">Choose an offset</option>${offsets.map((n) => `<option value="${n}"${String(n) === offset ? ' selected' : ''}>${esc(offsetLabel(n))}</option>`).join('')}</select></label>`
              : '')
          );
        })
        .join('')}</fieldset>`;
    })
    .join('');
  const groupActions: string[] = [];
  if (d.b.operation === 'hold') {
    for (const [id, ms] of groups) {
      if (
        !ms.every(
          (m) => m.set.id === d.b.setId && m.set.revision === d.b.setRevision,
        )
      )
        continue;
      groupActions.push(
        '<h2>Booked resources</h2><ul>' +
          ms
            .map((m) => {
              const source = sources.find((s) => s.slotId === m.slotId)!;
              return (
                '<li>' +
                esc(source.roleLabel) +
                ' · ' +
                esc(m.agreed.start) +
                ' – ' +
                esc(m.agreed.end) +
                ' · ' +
                esc(m.state) +
                '</li>'
              );
            })
            .join('') +
          '</ul>',
      );
      for (const next of choices.filter(
        (item) =>
          item.b.setRevision === d.b.setRevision && item.b.operation !== 'hold',
      )) {
        if (
          canChange(next, ms, next.b.operation) &&
          (await gateways.operationGateway.previewTaskEligibility(
            view,
            [next.op.operationId, ...next.b.memberOperations],
            company,
          )) === 'eligible'
        )
          groupActions.push(
            `<form method="post">${hidden('groupId', id)}${button('bookingSet', next.op.operationId, next.op.label ?? next.b.operation)}</form>`,
          );
      }
    }
  } else if (!current || !canChange(d, current, d.b.operation))
    throw new Error('This group can no longer take that action.');
  if (s.review && !message) {
    try {
      const members = await Promise.all(
        pages.map(async ({ resource, member, page }, i) => {
          const ownerInput = {
            operationId: d.b.memberOperations[i]!,
            recordId,
            expectedOwnerRevision: owner.revision,
          };
          if (member)
            return {
              ...ownerInput,
              bookingId: member.bookingId,
              bookingRevision: member.revision,
            };
          if (!resource || !page.resources.some((r) => r.recordId === resource))
            throw new Error('Choose an available resource for every position.');
          const bound = (key: string) => {
            const offset = s[key + 'Offset' + i],
              term = resolveTypedEntry(
                s[key + i] ?? '',
                first.zone,
                offset ? Number(offset) : undefined,
              );
            if (term.status === 'refused') throw new Error(term.message);
            return term;
          };
          const start = bound('start'),
            end = bound('end');
          if (start.instant >= end.instant)
            throw new Error('End must follow Start.');
          const availability = d.b.availabilityQueries?.[i];
          const q =
            availability &&
            registeredSemanticQueryFromPinnedView(view, availability);
          if (
            !q ||
            !('readModel' in q) ||
            !q.readModel?.resultFields.availability
          )
            throw new Error('Availability is unavailable.');
          const operand = q.legalEntityScope?.operand.parameterId;
          const answer = await gateways.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: q.queryId,
            arguments: {
              recordId: resource,
              ...(operand && { [operand]: company }),
              availability: {
                from: start.instant,
                until: end.instant,
                quantity: '1',
                work: {
                  recordId,
                  companyId: company,
                  operationId: d.b.memberOperations[i]!,
                },
              },
            },
          });
          const offers = ExactResourceOffers.safeParse(
            answer.records[0]?.values[q.readModel.resultFields.availability],
          );
          if (
            !offers.success ||
            !offers.data.resources.some(
              (r) => r.recordId === resource && r.fits === true,
            )
          )
            throw new Error(
              'No longer available. Choose another resource or time.',
            );
          return {
            ...ownerInput,
            resourceId: resource,
            quantity: '1',
            interval: {
              kind: 'time',
              start: s['start' + i],
              end: s['end' + i],
              startOffsetSeconds: start.offsetSeconds,
              endOffsetSeconds: end.offsetSeconds,
            },
            reviewed: { start: start.instant, end: end.instant },
          };
        }),
      );
      const args =
        d.b.operation === 'hold'
          ? ExactSetHoldInput.parse({
              companyId: company,
              calendar: {
                id: first.calendarId,
                version: first.calendarVersion,
              },
              members,
            })
          : ExactSetChangeInput.parse({
              companyId: company,
              groupId: s.groupId,
              members,
            });
      const grant = gateways.operationMediation.issueConfirmationGrant(
        view,
        d.op.operationId,
        {
          recordId,
          expectedRevision: owner.revision,
          arguments: args as ImmutableJsonValue,
        },
      );
      const agreed =
        'calendar' in args
          ? '<ul>' +
            args.members
              .map(
                (m, i) =>
                  '<li>' +
                  esc(pages[i]!.source.roleLabel) +
                  ' · ' +
                  esc(
                    pages[i]!.page.resources.find(
                      (r) => r.recordId === m.resourceId,
                    )?.label ?? m.resourceId,
                  ) +
                  ' · ' +
                  esc(m.interval.start) +
                  ' (' +
                  esc(offsetLabel(m.interval.startOffsetSeconds ?? 0)) +
                  ') – ' +
                  esc(m.interval.end) +
                  ' (' +
                  esc(offsetLabel(m.interval.endOffsetSeconds ?? 0)) +
                  ')</li>',
              )
              .join('') +
            '</ul>'
          : '';
      review =
        agreed +
        `<form method="post">${base}${Object.entries(s)
          .filter(([k]) =>
            /^(?:resource|start|end)(?:Offset)?\d+$|^(?:groupId|day)$/u.test(k),
          )
          .map(([k, v]) => hidden(k, v))
          .join(
            '',
          )}${hidden('expectedRevision', String(owner.revision))}${hidden('prepared', JSON.stringify(args))}${hidden('confirmationGrant', grant)}${hidden('idempotencyKey', randomUUID())}<button>Approve ${esc(title)}</button></form>`;
    } catch (error) {
      message =
        error instanceof Error ? error.message : 'Review the entered values.';
    }
  }
  return {
    title,
    html: `${message ? '<p role="alert">' + esc(message) + '</p>' : ''}<p>${esc(first.zone)} · ${esc(first.date)}</p><form method="post">${base}${current ? hidden('groupId', s.groupId!) : ''}${current ? hidden('day', first.date) : '<label>Day <input type="date" name="day" value="' + esc(first.date) + '"></label><button name="showDay" value="yes" formnovalidate>Show day</button>'}${current ? '<ul>' + list + '</ul>' : list}<button name="review" value="yes">Review ${esc(title)}</button></form>${review}${groupActions.join('')}`,
  };
}
