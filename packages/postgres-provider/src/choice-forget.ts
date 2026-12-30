/**
 * CHOICE-MEMORY-1: "forget this", behind the catalogue. It counts for everybody
 * in the company, so it takes more than the row: the right to read the type, the
 * field and every field it goes by, no records that are kept from the person, and
 * the right to change this field. All of it is asked when the button is drawn, at
 * the review and at the yes. No record is changed; one row says what was
 * forgotten, up to which change, by whom.
 */
import type { Pool } from 'pg';

import { choicePartId } from '../../canonical-model/src/choice-source.js';
import {
  chosenWords,
  type ChosenTold,
} from '../../canonical-model/src/starting-value.js';
import { REMEMBERED_SOURCE } from '../../canonical-model/src/starting-value-schema.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { AllowedRests } from '../../runtime/src/engine-rests.js';
import type { EngineRests } from '../../canonical-model/src/engine-sources.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  chosenBefore,
  choicePrint,
  forgottenAlready,
  samePrint,
} from './choice-memory.js';
import {
  byType,
  describeChoices,
  isOfField,
  memoryOf,
  rememberingFields,
  type MayRead,
} from './choice-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import type { StepDone, StepEngine, StepThing } from './step-engines.js';

interface Options {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
  readonly ask: (
    view: RequestRuntimeView,
    company: string,
  ) => Promise<(rests: EngineRests) => Promise<AllowedRests | null>>;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}
const ALREADY: StepDone = {
  kind: 'done',
  says: ['This was forgotten already. Nothing more was done.'],
};
const listed = (rows: readonly { name: string; value: string }[]) =>
  rows.map(({ name, value }) => `“${name}” was ${value}`).join(' and ');

export function forgetChoiceEngine(options: Options): StepEngine {
  const { pool, queryGateway, operationGateway } = options;
  /** Null: not theirs to forget for the company. */
  const mayForget = async (
    view: RequestRuntimeView,
    { company, rowId }: StepThing,
  ): Promise<MayRead | null> => {
    const source = view.engines?.sources.find(
      ({ sourceId }) => sourceId === REMEMBERED_SOURCE,
    );
    if (!company || !source) return null;
    const ask = await options.ask(view, company);
    const operations = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    for (const [fieldId, { entityId, rule }] of rememberingFields(view)) {
      if (rowId && !isOfField(rowId, fieldId)) continue;
      const part = source.parts.find(
        ({ partId }) => partId === choicePartId(fieldId),
      );
      const rests = part && (await ask(part.rests));
      if (!rests || [...rests.own.values()].some((plans) => plans.length))
        continue;
      // A link has an action of its own where the design gives it one.
      const changes = operations.filter(
        (op) =>
          op.lifecycle === 'active' &&
          'entity' in op.effect &&
          op.effect.entity.targetId === entityId &&
          (op.effect.kind === 'updateRecordEffect' ||
            op.effect.kind === 'setRelationEffect'),
      );
      const own = changes.find(
        ({ effect }) =>
          effect.kind === 'setRelationEffect' &&
          'relationId' in effect &&
          effect.relationId === rule.fieldId,
      );
      const by =
        own ??
        changes.find(({ effect }) => effect.kind === 'updateRecordEffect');
      if (
        !by ||
        (await operationGateway.previewTaskEligibility(
          view as never,
          [by.operationId],
          company,
        )) !== 'eligible'
      )
        continue;
      const storage = await options.storage(view.release.releaseId);
      return storage && { storage, own: byType(rests.own) };
    }
    return null;
  };
  return {
    kind: 'forgetChoice',
    may: async (view, thing) => (await mayForget(view, thing)) !== null,
    did: async (view, _thing, requestKey) =>
      (await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          forgottenAlready(
            client,
            trustedContextForRequestRuntimeView(view),
            requestKey,
          ),
      ))
        ? ALREADY
        : null,
    async read(view, thing) {
      const { company, rowId } = thing;
      const may = await mayForget(view, thing);
      if (!may) return { kind: 'refused', reason: 'notAllowed' };
      const one =
        company && rowId
          ? (
              await describeChoices(
                { view, company, pool, queryGateway },
                may,
                [rowId],
              )
            ).get(rowId)
          : undefined;
      if (!company || !rowId || !one?.stored)
        return { kind: 'refused', reason: 'notFound' };
      const field = [...rememberingFields(view).values()].find(({ rule }) =>
        isOfField(rowId, rule.fieldId),
      )!;
      const told: ChosenTold = one.told;
      const { choice, order } = one.stored;
      // A type all companies share has one memory.
      const memoryOfAll = !may.storage.entities.find(
        ({ entityId }) => entityId === field.entityId,
      )?.legalEntity;
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              ...one.same.map(({ name, value }) => ({ label: name, value })),
              { label: 'What was chosen', value: one.choice },
              { label: 'How often', value: chosenWords(told) },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              `${told.times === 1 && !told.more ? 'The record that has it stays as it is.' : 'The records that have it stay as they are.'} It is proposed again once somebody chooses it again.`,
              one.afterwards === null
                ? 'Then nothing is proposed for these values.'
                : `Then “${one.afterwards}” is proposed.`,
              memoryOfAll
                ? 'It counts for everybody, in every company.'
                : 'It counts for everybody in this company.',
            ],
          },
        ],
        locks: null,
        agreed: {
          row: rowId,
          choice,
          order: order ?? '',
          afterwards: one.afterwards ?? '',
        },
        run: ({ requestKey }) =>
          withTrustedRequestTransaction(
            pool,
            trustedContextForRequestRuntimeView(view),
            async (client) => {
              const context = trustedContextForRequestRuntimeView(view);
              if (await forgottenAlready(client, context, requestKey))
                return ALREADY;
              const asked = memoryOf(client, view, may, company, field);
              const [now] = await withModuleRuntimeRole(client, () =>
                chosenBefore(asked, [one.said]),
              );
              const stands = now!.find((each) => each.choice === choice);
              if (!stands) return { kind: 'refused', reason: 'notFound' };
              if (stands.order !== order)
                return { kind: 'refused', reason: 'again' };
              await client.query(
                `INSERT INTO platform.choice_memory_forgotten
                   (tenant_id, environment_id, forgotten_id, legal_entity_id, entity_id, field_id,
                    same_print, choice_print, through_order, forgotten_by, form_key)
                 VALUES ($1, $2, gen_random_uuid(), $3, $4, $5, $6, $7, $8, $9, $10)
                 ON CONFLICT (tenant_id, environment_id, forgotten_by, form_key) DO NOTHING`,
                [
                  context.tenantId,
                  context.environmentId,
                  asked.company,
                  asked.entityId,
                  asked.fieldId,
                  samePrint(asked, one.said),
                  choicePrint(choice),
                  order ?? '0',
                  context.principalId,
                  requestKey,
                ],
              );
              return {
                kind: 'done',
                says: [
                  `“${one.choice}” is forgotten when ${listed(one.same)}. No record was changed.`,
                  one.afterwards === null
                    ? 'Nothing is proposed for these values now.'
                    : `“${one.afterwards}” is proposed now.`,
                ],
              };
            },
          ),
      };
    },
  };
}
