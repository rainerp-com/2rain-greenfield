import {
  calendarSelfProblem,
  calendarBindingConflicts,
} from './calendar-view.js';
import {
  recordTemplateOffers,
  templateBindingConflict,
  templateBindingDigest,
} from './record-template.js';
import { timelineDigest, timelineProblem } from './resource-timeline.js';
import { mapBindingConflicts, mapDigest } from './map-view.js';
import { compiledPopups } from './popup-actions.js';
import { compilePresentation } from './surface-presentation.js';
import { boardBindingConflicts, boardSelfProblem } from './board.js';
import { SURFACE_SLOTS } from './constants.js';
import { baseLayout, layoutProblem } from './layout.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import { CanonicalModelError, diagnostic } from './diagnostics.js';
import {
  pickerEligibilityProblem,
  searchChildProblem,
} from './picker-eligibility.js';

export const LINE_CREATE_VALUES_SURFACE_FLOOR = 35;

/** Typed declarations also prove their cross-entity and contextual references. */
export function validateSurfaceWorkspaces(
  model: VersionedNormalizedApplicationPackage,
) {
  const surfaces = new Map(
    model.surfaces.map((value) => [String(value.surfaceId), value]),
  );
  const queries = new Map(
    model.queries.map((value) => [String(value.queryId), value]),
  );
  const fields = new Map(
    model.fields.map((value) => [String(value.fieldId), value]),
  );
  const fail = (id: string, reason: string): never => {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_SCHEMA_INVALID',
        '$.surfaces.workspace',
        reason,
        'declare compatible existing entities, queries, fields and owning workspaces',
        id,
      ),
    ]);
  };
  for (const surface of model.surfaces) {
    if ('recordTemplateBinding' in surface && surface.recordTemplateBinding) {
      const binding = surface.recordTemplateBinding;
      if (
        binding.body.formId !== surface.surfaceId ||
        binding.resultDigest !== templateBindingDigest(binding.body) ||
        new Set(binding.body.columns.map((c) => c.fieldId)).size !==
          binding.body.columns.length
      )
        fail(
          surface.surfaceId,
          'Invalid record template binding identity or choices.',
        );
      if (binding.status === 'active') {
        const offer = recordTemplateOffers(model).find(
          (o) => o.frame.formId === surface.surfaceId,
        );
        const conflict = templateBindingConflict(binding, offer);
        if (conflict)
          fail(
            conflict.subject,
            'Record template binding differs from its declared contract.',
          );
      }
    }
    const map = 'map' in surface ? surface.map : undefined;
    if (surface.archetype === 'map' || map) {
      if (
        !map ||
        surface.archetype !== 'map' ||
        mapDigest(map.body) !== map.resultDigest ||
        map.predecessor === map.revisionId ||
        surface.dataSource.targetId !== map.body.listQueryId ||
        surface.surfaceRole !== undefined ||
        !('workspace' in surface) ||
        surface.workspace?.membership !== 'contextual' ||
        surface.workspace.ownerSurfaceId !== map.body.listSurfaceId ||
        [...surface.slots]
          .sort((a, b) => a.orderKey - b.orderKey)
          .map((s) => s.slot)
          .join() !== SURFACE_SLOTS.map.join()
      )
        return fail(
          surface.surfaceId,
          'Invalid Map declaration, owner or slots.',
        );
      if (surface.lifecycle !== 'retired') {
        const problem = mapBindingConflicts(model, map.body)[0];
        if (problem) fail(problem.subject, 'Map binding: ' + problem.code);
      }
    }
    if ('presentation' in surface && surface.presentation) {
      try {
        compilePresentation(
          model as unknown as Parameters<typeof compilePresentation>[0],
          surface as unknown as Record<string, unknown>,
        );
      } catch (error) {
        fail(surface.surfaceId, String(error));
      }
    }
    if ('popupActions' in surface && surface.popupActions) {
      try {
        compiledPopups(model, surface);
      } catch (error) {
        fail(surface.surfaceId, String(error));
      }
    }
    const calendar = 'calendar' in surface ? surface.calendar : undefined;
    const resourceRows =
      'calendarResourceRows' in surface
        ? surface.calendarResourceRows
        : undefined;
    if (surface.archetype === 'calendar' || calendar || resourceRows) {
      const declaration = calendar ?? resourceRows;
      if (
        !declaration ||
        (calendar && resourceRows) ||
        surface.archetype !== 'calendar'
      )
        return fail(
          surface.surfaceId,
          'A Calendar must declare exactly one entries layout.',
        );
      // ADR-0086 item 4: no authoring base here. Check the recorded digest,
      // then each referenced ID structurally. A retired Calendar is not validated.
      const { body } = declaration;
      const slots = [...surface.slots]
        .sort((a, b) => a.orderKey - b.orderKey)
        .map((s) => s.slot);
      if (calendar) {
        const self = calendarSelfProblem(calendar);
        if (self) fail(surface.surfaceId, self);
      }
      if (
        resourceRows &&
        (resourceRows.resultDigest !== timelineDigest(resourceRows.body) ||
          resourceRows.revisionId === resourceRows.predecessor)
      )
        fail(surface.surfaceId, 'Invalid Calendar resource rows revision.');
      if (
        body.listQuery.queryId !== surface.dataSource.targetId ||
        surface.surfaceRole !== undefined ||
        slots.join() !== SURFACE_SLOTS.calendar.join() ||
        !('workspace' in surface) ||
        surface.workspace?.membership !== 'contextual' ||
        surface.workspace.ownerSurfaceId !== body.listSurfaceId
      )
        fail(
          surface.surfaceId,
          'The Calendar owner, slots or read binding differ.',
        );
      if (resourceRows && surface.lifecycle !== 'retired') {
        const problem = timelineProblem(model, resourceRows.body);
        if (problem)
          fail(
            problem,
            'The Calendar resource binding changed or is unavailable.',
          );
      }
      if (calendar && surface.lifecycle !== 'retired') {
        const conflict = calendarBindingConflicts(model, calendar.body)[0];
        if (conflict)
          fail(
            surface.surfaceId,
            `Calendar binding ${conflict.subject} is ${conflict.code === 'RETIRED_TARGET' ? 'absent or retired' : 'changed'} (${conflict.code}).`,
          );
      }
    }
    const board = 'board' in surface ? surface.board : undefined;
    if (surface.archetype === 'board' || board) {
      if (!board || surface.archetype !== 'board')
        return fail(
          surface.surfaceId,
          'A v6 Board must declare its view binding.',
        );
      // ADR-0086 item 4: no authoring base here. Check the recorded digest,
      // then each referenced ID structurally. A retired Board is not validated.
      const { body } = board;
      const slots = [...surface.slots]
        .sort((a, b) => a.orderKey - b.orderKey)
        .map((s) => s.slot);
      const self = boardSelfProblem(board);
      if (self) fail(surface.surfaceId, self);
      if (
        body.listQuery.queryId !== surface.dataSource.targetId ||
        surface.surfaceRole !== undefined ||
        slots.join() !== SURFACE_SLOTS.board.join() ||
        !('workspace' in surface) ||
        surface.workspace?.membership !== 'contextual' ||
        surface.workspace.ownerSurfaceId !== body.listSurfaceId
      )
        fail(
          surface.surfaceId,
          'The Board owner, slots or read binding differ.',
        );
      if (surface.lifecycle !== 'retired') {
        const conflict = boardBindingConflicts(model, body)[0];
        if (conflict)
          fail(
            surface.surfaceId,
            `Board binding ${conflict.subject} is ${conflict.code === 'RETIRED_TARGET' ? 'absent or retired' : 'changed'} (${conflict.code}).`,
          );
      }
    }
    if ('layouts' in surface && surface.layouts) {
      const modes = new Set<string>();
      for (const layout of surface.layouts) {
        const mode = layout.body.mode;
        if (modes.has(mode) || layout.body.surfaceId !== surface.surfaceId)
          fail(surface.surfaceId, 'Layout mode or owner differs.');
        modes.add(mode);
        const problem = layoutProblem(layout, baseLayout(model, surface, mode));
        if (problem) fail(surface.surfaceId, problem);
      }
    }
    if ('workspace' in surface && surface.workspace) {
      const workspace = surface.workspace;
      // A launcher Task is a destination of its own -- the warehouse view --
      // and the one Task navigation may name.
      const launcherTask =
        surface.archetype === 'task' &&
        'launcher' in surface &&
        surface.launcher !== undefined;
      if (
        workspace.membership !== 'contextual' &&
        surface.surfaceRole !== 'list' &&
        !launcherTask
      )
        fail(
          surface.surfaceId,
          'navigation members must be Lists or launcher Tasks',
        );
      // Placement only: a navigation List listed under another declared
      // module's group -- a List over Catalog's items that is an Inventory
      // destination -- because a surface shares its query's module.
      if (
        workspace.navigationModuleId !== undefined &&
        (workspace.membership === 'contextual' ||
          workspace.navigationModuleId === surface.module.targetId ||
          !model.modules.some(
            (module) => module.moduleId === workspace.navigationModuleId,
          ))
      )
        fail(
          surface.surfaceId,
          'a navigation module names another declared module of a navigation List',
        );
      // MENU-VISIBILITY-1: only a menu destination can be hidden from it.
      if (workspace.menuHidden && workspace.membership === 'contextual')
        fail(
          surface.surfaceId,
          'only a navigation List or launcher Task can be hidden from the menu',
        );
      if (workspace.ownerSurfaceId) {
        const owner = surfaces.get(workspace.ownerSurfaceId);
        if (
          !owner ||
          owner.lifecycle !== 'active' ||
          !('workspace' in owner) ||
          owner.workspace?.membership === 'contextual'
        )
          fail(
            surface.surfaceId,
            'context owner must be a reachable active workspace',
          );
      }
      if (workspace.entry) {
        const entry = workspace.entry;
        const company = queries.get(entry.companyQueryId);
        const authorized = queries.get(entry.authorizationQueryId);
        if (
          !company ||
          company.queryType !== 'list' ||
          ('legalEntityScope' in company && company.legalEntityScope) ||
          !authorized ||
          authorized.queryType !== 'list' ||
          !('legalEntityScope' in authorized) ||
          authorized.legalEntityScope?.cardinality !== 'exactlyOne'
        )
          fail(
            surface.surfaceId,
            'entry requires unscoped company enumeration and an explicitly scoped authorization List',
          );
        const names = new Set(
          ('selections' in company! ? company.selections : []).map((value) =>
            String(value.field.targetId),
          ),
        );
        if (
          !names.has(entry.companyNameFieldId) ||
          !names.has(entry.companyStateFieldId)
        )
          fail(
            surface.surfaceId,
            'company identity/state must be selected fields',
          );
        const state = fields.get(entry.companyStateFieldId);
        if (
          state?.fieldType.kind !== 'enumFieldType' ||
          !state.fieldType.options.some(
            (value) => value.optionId === entry.activeStateId,
          )
        )
          fail(
            surface.surfaceId,
            'active company state must be declared by its enum',
          );
      }
    }
    if (!('documentEditor' in surface) || !surface.documentEditor) continue;
    const editor = surface.documentEditor;
    if (surface.archetype !== 'record')
      fail(surface.surfaceId, 'draft editors use the Record archetype');
    const header = surfaces.get(editor.headerFormSurfaceId);
    const record = surfaces.get(editor.recordSurfaceId);
    const line = surfaces.get(editor.lineFormSurfaceId);
    const headerQuery = header && queries.get(header.dataSource.targetId);
    const recordQuery = record && queries.get(record.dataSource.targetId);
    const lineFormQuery = line && queries.get(line.dataSource.targetId);
    const lineQuery = queries.get(editor.lineQueryId);
    if (
      header?.surfaceRole !== 'form' ||
      record?.surfaceRole !== 'record' ||
      line?.surfaceRole !== 'form' ||
      !headerQuery ||
      !recordQuery ||
      !lineQuery ||
      !lineFormQuery ||
      lineQuery.queryType !== 'list' ||
      headerQuery.sourceEntity.targetId !== recordQuery.sourceEntity.targetId ||
      lineFormQuery.sourceEntity.targetId !== lineQuery.sourceEntity.targetId
    )
      fail(
        surface.surfaceId,
        'editor must bind compatible header and child form/query surfaces',
      );
    const relation = model.relations.find(
      (value) => value.relationId === editor.parentRelationId,
    );
    if (editor.saveThen) {
      const operation = model.operations.find(
        (candidate) => candidate.operationId === editor.saveThen!.operationId,
      );
      const readBack = operation && queries.get(operation.readBack.targetId);
      const argumentBindings = editor.saveThen.arguments ?? [];
      const effect = operation?.effect;
      const transition =
        effect?.kind === 'transitionStateEffect' && 'stateMachines' in model
          ? model.stateMachines
              .flatMap((machine) => machine.transitions)
              .find(
                (candidate) =>
                  candidate.transitionId === effect.transition.targetId,
              )
          : undefined;
      const transitionArguments = new Set(
        transition?.argumentFields?.map((field) => String(field.targetId)) ??
          transition?.approval?.argumentFields?.map((field) =>
            String(field.targetId),
          ) ??
          [],
      );
      const recordFields = new Set(
        recordQuery && recordQuery.queryType !== 'aggregate'
          ? recordQuery.selections.map((selection) =>
              String(selection.field.targetId),
            )
          : [],
      );
      if (
        !operation ||
        operation.lifecycle !== 'active' ||
        !['transitionStateEffect', 'registeredCapabilityEffect'].includes(
          operation.effect.kind,
        ) ||
        readBack?.sourceEntity.targetId !==
          headerQuery!.sourceEntity.targetId ||
        (operation.effect.kind === 'transitionStateEffect' &&
          argumentBindings.some(
            (binding) => !transitionArguments.has(binding.fieldId),
          )) ||
        new Set(argumentBindings.map((binding) => binding.name)).size !==
          argumentBindings.length ||
        argumentBindings.some(
          (binding) =>
            ['constructor', 'prototype', '__proto__'].includes(binding.name) ||
            !recordFields.has(binding.fieldId),
        )
      )
        fail(
          surface.surfaceId,
          'saveThen requires one active document operation and declared scalar record arguments',
        );
    }
    if (
      relation?.ownership !== 'parentScopedChild' ||
      relation.sourceEntity.targetId !== lineQuery!.sourceEntity.targetId ||
      relation.targetEntity.targetId !== headerQuery!.sourceEntity.targetId
    )
      fail(
        surface.surfaceId,
        'editor parent must be the declared immutable owning relation',
      );
    if (
      editor.scope === 'tenantShared' &&
      [headerQuery, recordQuery, lineFormQuery, lineQuery].some(
        (query) =>
          query && 'legalEntityScope' in query && query.legalEntityScope,
      )
    )
      fail(
        surface.surfaceId,
        'a tenant-shared editor reads its header and lines without company scope',
      );
    // The exact get must read the same entity as the list and select whatever
    // the picker shows or derives, so a selection never needs a list scan.
    const reads = (
      getQueryId: string,
      listQueryId: string,
      fieldIds: readonly string[],
    ) => {
      const get = queries.get(getQueryId);
      const list = queries.get(listQueryId);
      return (
        get?.queryType === 'get' &&
        get.sourceEntity.targetId === list?.sourceEntity.targetId &&
        fieldIds.every((id) =>
          get.selections.some((value) => value.field.targetId === id),
        )
      );
    };
    const selects = (queryId: string, fieldIds: readonly string[]) => {
      const query = queries.get(queryId);
      return (
        query?.queryType === 'list' &&
        fieldIds.every((id) =>
          query.selections.some((value) => value.field.targetId === id),
        )
      );
    };
    // A presentation only changes how the editor offers a value. It is checked
    // against the field's real type so a declaration can never widen or retype
    // what the domain admits.
    const checkPresentation = (
      presentation: NonNullable<
        (typeof editor.headerFields)[number]['presentation']
      >,
      fieldId: string,
      siblings: typeof editor.headerFields,
    ) => {
      const type = fields.get(fieldId)?.fieldType;
      if (presentation.kind === 'multiline') {
        if (type?.kind !== 'textFieldType')
          fail(
            surface.surfaceId,
            'multiline presentation requires a text field',
          );
        return;
      }
      if (presentation.kind === 'choice') {
        const values = presentation.options.map((option) => option.value);
        // Offered values the field admits: text that fits it, or options of
        // its enumeration -- a narrower set, never a wider or retyped one.
        const admissible = (value: string) =>
          type?.kind === 'textFieldType'
            ? value.length <= type.maximumLength
            : type?.kind === 'enumFieldType' &&
              type.options.some((option) => option.optionId === value);
        if (
          (type?.kind !== 'textFieldType' && type?.kind !== 'enumFieldType') ||
          new Set(values).size !== values.length ||
          !values.every(admissible) ||
          (presentation.defaultValue !== undefined &&
            !values.includes(presentation.defaultValue))
        )
          fail(
            surface.surfaceId,
            'choice presentation requires a text or enumeration field, unique admissible values and a listed default',
          );
        return;
      }
      const source = siblings.find(
        (value) => value.fieldId === presentation.referenceFieldId,
      );
      const sources = [
        ...(presentation.sourceFieldId ? [presentation.sourceFieldId] : []),
        ...(presentation.sourceByHeader?.cases ?? []).map(
          (value) => value.sourceFieldId,
        ),
      ];
      // Only a tiered source picking its table may name no field of its own:
      // with no table, it has no value.
      if (
        (type?.kind !== 'textFieldType' &&
          type?.kind !== 'exactDecimalFieldType') ||
        !source?.reference?.getQueryId ||
        (!presentation.sourceFieldId && presentation.tiers?.pick !== 'table') ||
        !sources.every((id) => holds(type, fields.get(id)?.fieldType)) ||
        !selects(source.reference.queryId, sources) ||
        !reads(
          source.reference.getQueryId,
          source.reference.queryId,
          sources,
        ) ||
        (presentation.sourceByHeader &&
          !headerChooses(presentation.sourceByHeader, fieldId))
      )
        fail(
          surface.surfaceId,
          'derived presentation requires a text or decimal field and a sibling reference whose list selects a compatible source',
        );
      if (presentation.tiers)
        checkTiers(presentation.tiers, fieldId, siblings, type);
    };
    /**
     * A tiered source (SALES-EXTRAS) reads declared Lists only: tables of one
     * entity that an assignment entity ties to a header party, each matched
     * field and the rank selected by the tables' List; rows owned by a table,
     * their reference, minimum and value selected by the rows' List; the
     * minimum compared with a decimal field of the same row; the value one the
     * field can hold, or -- picking the table -- a text field long enough for
     * a record id.
     */
    const checkTiers = (
      tiers: NonNullable<
        Extract<
          NonNullable<(typeof editor.headerFields)[number]['presentation']>,
          { kind: 'derived' }
        >['tiers']
      >,
      fieldId: string,
      siblings: typeof editor.headerFields,
      type: (typeof model.fields)[number]['fieldType'] | undefined,
    ) => {
      const listOf = (queryId: string) => {
        const query = queries.get(queryId);
        return query?.queryType === 'list' ? query : undefined;
      };
      const tables = listOf(tiers.tables.queryId);
      const assignment = listOf(tiers.tables.assignment.queryId);
      const rows = listOf(tiers.rows.queryId);
      const tableEntity = tables?.sourceEntity.targetId;
      const rowEntity = rows?.sourceEntity.targetId;
      const owns = (entityId: string | undefined, id: string) =>
        entityId !== undefined && fields.get(id)?.entity.targetId === entityId;
      const relation = (id: string) =>
        model.relations.find((value) => value.relationId === id);
      const assigned = relation(tiers.tables.assignment.relationId);
      const owned = relation(tiers.rows.relationId);
      const header = (id: string) =>
        editor.headerFields.some((value) => value.fieldId === id);
      const numeric = (id: string) =>
        ['integerFieldType', 'exactDecimalFieldType'].includes(
          fields.get(id)?.fieldType.kind ?? '',
        );
      const value = fields.get(tiers.rows.valueFieldId)?.fieldType;
      const quantity = siblings.find(
        (candidate) => candidate.fieldId === tiers.rows.quantityFieldId,
      );
      if (
        !tables ||
        !assignment ||
        !rows ||
        assigned?.sourceEntity.targetId !== assignment.sourceEntity.targetId ||
        assigned.targetEntity.targetId !== tableEntity ||
        owned?.ownership !== 'parentScopedChild' ||
        owned.sourceEntity.targetId !== rowEntity ||
        owned.targetEntity.targetId !== tableEntity ||
        !owns(
          assignment.sourceEntity.targetId,
          tiers.tables.assignment.fieldId,
        ) ||
        !selects(tiers.tables.assignment.queryId, [
          tiers.tables.assignment.fieldId,
        ]) ||
        !editor.headerFields.find(
          (candidate) =>
            candidate.fieldId === tiers.tables.assignment.headerFieldId,
        )?.reference ||
        tiers.tables.match.some((match) => {
          const matched = fields.get(match.fieldId)?.fieldType;
          return (
            !owns(tableEntity, match.fieldId) ||
            ('headerFieldId' in match
              ? !header(match.headerFieldId) ||
                // A header value matches a table value it can hold, an
                // enumeration by its label (a currency code).
                !holds(fields.get(match.headerFieldId)?.fieldType, matched)
              : matched?.kind === 'enumFieldType'
                ? !matched.options.some(
                    (option) => option.optionId === match.value,
                  )
                : matched?.kind !== 'textFieldType' ||
                  [...match.value].length > matched.maximumLength)
          );
        }) ||
        !selects(tiers.tables.queryId, [
          ...tiers.tables.match.map((match) => match.fieldId),
          tiers.tables.rankFieldId,
        ]) ||
        !owns(tableEntity, tiers.tables.rankFieldId) ||
        !numeric(tiers.tables.rankFieldId) ||
        ![
          tiers.rows.referenceFieldId,
          tiers.rows.minimumFieldId,
          tiers.rows.valueFieldId,
        ].every((id) => owns(rowEntity, id)) ||
        !selects(tiers.rows.queryId, [
          tiers.rows.referenceFieldId,
          tiers.rows.minimumFieldId,
          tiers.rows.valueFieldId,
        ]) ||
        fields.get(tiers.rows.minimumFieldId)?.fieldType.kind !==
          'exactDecimalFieldType' ||
        !quantity ||
        quantity.fieldId === fieldId ||
        fields.get(quantity.fieldId)?.fieldType.kind !==
          'exactDecimalFieldType' ||
        (tiers.pick === 'table'
          ? type?.kind !== 'textFieldType' ||
            type.maximumLength < 36 ||
            !tiers.tables.getQueryId ||
            !tiers.tables.labelFieldId ||
            !reads(tiers.tables.getQueryId, tiers.tables.queryId, [
              tiers.tables.labelFieldId,
            ])
          : !holds(type, value) ||
            tiers.tables.getQueryId !== undefined ||
            tiers.tables.labelFieldId !== undefined)
      )
        fail(
          surface.surfaceId,
          'a tiered source reads declared Lists of assigned tables and their owned rows, matched by selected fields, against a decimal quantity of its row',
        );
    };
    // Whether a field of type `target` can hold a value of type `source`:
    // text no longer than itself or an enumeration's label; an enumeration
    // offering each source label once; a decimal of at least the same scale.
    const holds = (
      target: (typeof model.fields)[number]['fieldType'] | undefined,
      source: (typeof model.fields)[number]['fieldType'] | undefined,
    ): boolean => {
      if (target?.kind === 'textFieldType')
        return source?.kind === 'textFieldType'
          ? source.maximumLength <= target.maximumLength
          : source?.kind === 'enumFieldType' &&
              source.options.every(
                (option) => [...option.label].length <= target.maximumLength,
              );
      if (target?.kind === 'enumFieldType')
        return (
          source?.kind === 'enumFieldType' &&
          source.options.every(
            (option) =>
              target.options.filter((value) => value.label === option.label)
                .length === 1,
          )
        );
      if (target?.kind === 'exactDecimalFieldType')
        return (
          source?.kind === 'exactDecimalFieldType' &&
          source.scale <= target.scale &&
          source.precision - source.scale <= target.precision - target.scale
        );
      return false;
    };
    // A header field chooses the source by the value it holds: a declared
    // header field (not the chosen one itself), unique values it can hold.
    const headerChooses = (
      chooser: { headerFieldId: string; cases: readonly { value: string }[] },
      fieldId: string,
    ) => {
      const header = editor.headerFields.find(
        (value) => value.fieldId === chooser.headerFieldId,
      );
      const type = fields.get(chooser.headerFieldId)?.fieldType;
      const values = chooser.cases.map((value) => value.value);
      return (
        !!header &&
        chooser.headerFieldId !== fieldId &&
        new Set(values).size === values.length &&
        values.every((value) =>
          type?.kind === 'enumFieldType'
            ? type.options.some((option) => option.optionId === value)
            : type?.kind === 'textFieldType' &&
              [...value].length <= type.maximumLength,
        )
      );
    };
    const operations = new Map(
      model.operations.map((value) => [String(value.operationId), value]),
    );
    // A create flow may only chain existing governed create operations. Each
    // collected field must land on exactly one step, fixed values must be
    // admissible, relations may only point backwards, and the selected record
    // must be readable through the picker's own list.
    const checkCreate = (
      create: NonNullable<
        NonNullable<(typeof editor.headerFields)[number]['reference']>['create']
      >,
      pickerEntityId: string,
    ) => {
      const stepEntities = create.steps.map((step) => {
        const effect = operations.get(step.operationId)?.effect;
        if (effect?.kind !== 'createRecordEffect')
          return fail(
            surface.surfaceId,
            'create flow steps must be governed create operations',
          );
        return String(effect.entity.targetId);
      });
      if (
        create.selectStep >= create.steps.length ||
        stepEntities[create.selectStep] !== pickerEntityId
      )
        fail(
          surface.surfaceId,
          'create flow must select a record of the picker entity',
        );
      for (const collected of create.fields) {
        const owner = fields.get(collected.fieldId)?.entity.targetId;
        if (stepEntities.filter((entity) => entity === owner).length !== 1)
          fail(
            surface.surfaceId,
            'each collected create field must belong to exactly one step',
          );
        if (collected.presentation)
          checkPresentation(collected.presentation, collected.fieldId, []);
      }
      create.steps.forEach((step, index) => {
        for (const fixed of step.fixed ?? []) {
          const field = fields.get(fixed.fieldId);
          const type = field?.fieldType;
          if (
            field?.entity.targetId !== stepEntities[index] ||
            (type?.kind === 'enumFieldType' &&
              !type.options.some(
                (option) => option.optionId === fixed.value,
              )) ||
            (type?.kind === 'textFieldType' &&
              fixed.value.length > type.maximumLength) ||
            (type?.kind !== 'enumFieldType' && type?.kind !== 'textFieldType')
          )
            fail(
              surface.surfaceId,
              'fixed create values must be admissible values of the step entity',
            );
        }
        for (const bound of step.relations ?? []) {
          const relation = model.relations.find(
            (value) => value.relationId === bound.relationId,
          );
          if (
            bound.step >= index ||
            relation?.sourceEntity.targetId !== stepEntities[index] ||
            relation?.targetEntity.targetId !== stepEntities[bound.step]
          )
            fail(
              surface.surfaceId,
              'create relations must bind an earlier step of the related entity',
            );
        }
      });
    };
    const checkEligibility = (
      eligibility: NonNullable<
        NonNullable<
          (typeof editor.headerFields)[number]['reference']
        >['eligibility']
      >,
      pickerEntityId: string,
    ) => {
      const problem = pickerEligibilityProblem(
        model,
        eligibility,
        pickerEntityId,
      );
      if (problem) fail(surface.surfaceId, problem);
    };
    const checkFields = (
      declared: typeof editor.headerFields,
      entityId: string,
    ) => {
      if (
        new Set(declared.map((value) => value.fieldId)).size !== declared.length
      )
        fail(surface.surfaceId, 'editor fields must be unique');
      for (const field of declared) {
        if (fields.get(field.fieldId)?.entity.targetId !== entityId)
          fail(
            surface.surfaceId,
            'editor fields must belong to their form entity',
          );
        if (field.reference && field.presentation)
          fail(
            surface.surfaceId,
            'a reference field is presented by its picker, not a presentation',
          );
        if (field.presentation)
          checkPresentation(field.presentation, field.fieldId, declared);
        const target = fields.get(field.fieldId)?.fieldType;
        if (
          field.defaultDaysFromToday !== undefined &&
          (field.defaultFrom ||
            field.presentation ||
            field.reference ||
            target?.kind !== 'dateTimeFieldType' ||
            target.timezoneSemantics !== 'utcInstant')
        )
          fail(
            surface.surfaceId,
            'a default counted from today is a UTC date-time field with no other default',
          );
        // LOOK-1 round 2: a field behind "More details" is never one the save
        // requires, and a date-only entry is an instant's calendar day.
        if (
          field.disclosure === 'more' &&
          fields.get(field.fieldId)?.presence === 'required'
        )
          fail(
            surface.surfaceId,
            'a required field is never behind More details',
          );
        if (
          field.dateOnly &&
          (target?.kind !== 'dateTimeFieldType' ||
            target.timezoneSemantics !== 'utcInstant' ||
            field.presentation ||
            field.reference)
        )
          fail(surface.surfaceId, 'a date-only entry is a UTC date-time field');
        if (
          field.defaultNow &&
          (field.defaultDaysFromToday !== undefined ||
            field.defaultFrom ||
            field.presentation ||
            field.reference ||
            target?.kind !== 'dateTimeFieldType' ||
            target.timezoneSemantics !== 'utcInstant')
        )
          fail(
            surface.surfaceId,
            'a default of now is a UTC date-time field with no other default',
          );
        if (field.reference) {
          if (
            !selects(field.reference.queryId, [
              ...field.reference.labelFieldIds,
              ...(field.reference.detailFieldIds ?? []),
            ])
          )
            fail(
              surface.surfaceId,
              'reference picker requires a declared List with readable selected labels',
            );
          const shown = [
            ...field.reference.labelFieldIds,
            ...(field.reference.detailFieldIds ?? []),
          ];
          // Any exact get that is supplied is checked, whatever else the picker
          // declares: a get is how a selection is labelled and re-read.
          if (
            field.reference.getQueryId !== undefined &&
            !reads(field.reference.getQueryId, field.reference.queryId, shown)
          )
            fail(
              surface.surfaceId,
              'a supplied exact get must be a get of the picker entity reading its labels and details',
            );
          // Only a picker that creates or shows details needs one; an older
          // declaration without a get keeps the behaviour it was released with.
          if (
            (field.reference.create || field.reference.detailFieldIds) &&
            field.reference.getQueryId === undefined
          )
            fail(
              surface.surfaceId,
              'a searchable picker requires an exact get of the same entity reading its labels',
            );
          if (field.reference.eligibility)
            checkEligibility(
              field.reference.eligibility,
              String(
                queries.get(field.reference.queryId)!.sourceEntity.targetId,
              ),
            );
          if (field.reference.within) checkWithin(field, declared);
          if (field.reference.details) {
            const details = field.reference.details;
            const source = surfaces.get(details.listSurfaceId);
            const query = source && queries.get(source.dataSource.targetId);
            const list = source && 'list' in source ? source.list : undefined;
            const figures = new Set(
              [
                ...(list?.figures?.sums ?? []),
                ...(list?.figures?.choices ?? []),
                ...(list?.figures?.totals ?? []),
              ].map((value) => value.figureId),
            );
            if (
              !source ||
              source.lifecycle !== 'active' ||
              !list ||
              !list.figures ||
              !query ||
              query?.sourceEntity.targetId !==
                queries.get(field.reference.queryId)?.sourceEntity.targetId ||
              new Set(details.values.map((value) => value.fieldId)).size !==
                details.values.length ||
              details.values.some(
                (value) =>
                  !figures.has(value.fieldId) &&
                  !selects(query.queryId, [value.fieldId]),
              )
            )
              fail(
                surface.surfaceId,
                'picker details require readable fields or numeric figures of an active List of the picker entity',
              );
          }
          // CATALOG-EXTRAS: the search also finds a record through its
          // children, each through its own relation once.
          const searched = field.reference.searchChildren ?? [];
          if (
            new Set(searched.map((child) => child.relationId)).size !==
            searched.length
          )
            fail(
              surface.surfaceId,
              'a picker searches each child relation once',
            );
          for (const child of searched) {
            const problem = searchChildProblem(
              model,
              child,
              String(
                queries.get(field.reference.queryId)!.sourceEntity.targetId,
              ),
            );
            if (problem) fail(surface.surfaceId, problem);
          }
          if (field.reference.create)
            checkCreate(
              field.reference.create,
              String(
                queries.get(field.reference.queryId)!.sourceEntity.targetId,
              ),
            );
        }
        if (field.defaultFrom) checkDefault(field, declared);
      }
      // Defaults cascade (a customer's default address, then that address's
      // lines), so a cycle would never settle.
      for (const field of declared) {
        const seen = new Set<string>();
        let current: (typeof declared)[number] | undefined = field;
        while (current?.defaultFrom) {
          if (seen.has(current.fieldId))
            fail(surface.surfaceId, 'editor defaults must not form a cycle');
          seen.add(current.fieldId);
          const next: string = current.defaultFrom.referenceFieldId;
          current = declared.find((value) => value.fieldId === next);
        }
      }
    };
    const siblingReference = (
      declared: typeof editor.headerFields,
      referenceFieldId: string,
      fieldId: string,
    ) => {
      const source = declared.find(
        (value) => value.fieldId === referenceFieldId,
      );
      return source?.reference?.getQueryId && source.fieldId !== fieldId
        ? { ...source.reference, getQueryId: source.reference.getQueryId }
        : null;
    };
    // A scoped picker lists the records an owned relation ties to the sibling's
    // selection -- an exact parent-scoped read. It cannot also create, because
    // a created record would need that relation bound as well.
    const checkWithin = (
      field: (typeof editor.headerFields)[number],
      declared: typeof editor.headerFields,
    ) => {
      const within = field.reference!.within!;
      const sibling = siblingReference(
        declared,
        within.referenceFieldId,
        field.fieldId,
      );
      const relation = model.relations.find(
        (value) => value.relationId === within.relationId,
      );
      const picker = queries.get(field.reference!.queryId);
      if (
        !sibling ||
        !field.reference!.getQueryId ||
        field.reference!.create ||
        relation?.ownership !== 'parentScopedChild' ||
        relation.sourceEntity.targetId !== picker?.sourceEntity.targetId ||
        relation.targetEntity.targetId !==
          queries.get(sibling.queryId)?.sourceEntity.targetId ||
        ('legalEntityScope' in picker && picker.legalEntityScope)
      )
        fail(
          surface.surfaceId,
          'a scoped picker requires an unscoped List whose owned relation targets a sibling reference, and cannot create',
        );
    };
    // A default copies a value the sibling's record already holds into a field
    // that can hold it: text into text at least as long, an enumeration's label
    // into text that fits it, an enumeration into one offering each of the
    // same labels once, never into a derived field.
    const checkDefault = (
      field: (typeof editor.headerFields)[number],
      declared: typeof editor.headerFields,
    ) => {
      const declaredDefault = field.defaultFrom!;
      const sibling = siblingReference(
        declared,
        declaredDefault.referenceFieldId,
        field.fieldId,
      );
      const target = fields.get(field.fieldId)?.fieldType;
      const sources = [
        ...(declaredDefault.sourceFieldId
          ? [declaredDefault.sourceFieldId]
          : []),
        ...(declaredDefault.sourceByHeader?.cases ?? []).map(
          (value) => value.sourceFieldId,
        ),
      ];
      // Either the header's value of a field, or the sibling's record.
      const fromHeader = declaredDefault.headerFieldId;
      const valid = fromHeader
        ? sources.length === 0 &&
          fromHeader !== field.fieldId &&
          editor.headerFields.some((value) => value.fieldId === fromHeader) &&
          holds(target, fields.get(fromHeader)?.fieldType)
        : sources.length > 0 &&
          sources.every((id) => holds(target, fields.get(id)?.fieldType)) &&
          !!sibling &&
          selects(sibling.queryId, sources) &&
          reads(sibling.getQueryId, sibling.queryId, sources) &&
          (!declaredDefault.sourceByHeader ||
            headerChooses(declaredDefault.sourceByHeader, field.fieldId));
      if (!sibling || field.presentation?.kind === 'derived' || !valid)
        fail(
          surface.surfaceId,
          'an editor default requires a sibling reference whose record holds a compatible selected source',
        );
      if (declaredDefault.tiers) {
        if (declaredDefault.tiers.pick === 'table' || fromHeader)
          fail(
            surface.surfaceId,
            'a tiered default supplies a value ahead of its sibling record',
          );
        checkTiers(declaredDefault.tiers, field.fieldId, declared, target);
      }
    };
    checkFields(editor.headerFields, headerQuery!.sourceEntity.targetId);
    checkFields(editor.lineFields, lineQuery!.sourceEntity.targetId);
    const headerEntityId = headerQuery!.sourceEntity.targetId;
    const declaredHeaderRelations = editor.headerRelations ?? [];
    const createsHeader = model.operations.some(
      (operation) =>
        operation.effect.kind === 'createRecordEffect' &&
        'entity' in operation.effect &&
        operation.effect.entity.targetId === headerEntityId &&
        operation.lifecycle === 'active',
    );
    const headerInputIds = new Set(
      editor.headerFields.map((field) => String(field.fieldId)),
    );
    for (const input of declaredHeaderRelations) {
      const relation = model.relations.find(
        (candidate) => candidate.relationId === input.fieldId,
      );
      const picker = queries.get(input.reference.queryId);
      const pickerFields = [
        ...input.reference.labelFieldIds,
        ...(input.reference.detailFieldIds ?? []),
      ];
      if (
        headerInputIds.has(input.fieldId) ||
        !createsHeader ||
        relation?.sourceEntity.targetId !== headerEntityId ||
        relation.ownership !== 'reference' ||
        relation.lifecycle !== 'active' ||
        picker?.sourceEntity.targetId !== relation.targetEntity.targetId ||
        !selects(input.reference.queryId, pickerFields) ||
        !reads(
          input.reference.getQueryId,
          input.reference.queryId,
          pickerFields,
        )
      ) {
        fail(
          surface.surfaceId,
          'an editor header relation must name an active create input and its target List and get',
        );
      }
      headerInputIds.add(input.fieldId);
    }
    if (
      (editor.headerRelations ||
        editor.scope === 'tenantShared' ||
        !editor.stateFieldId) &&
      model.relations.some(
        (candidate) =>
          candidate.sourceEntity.targetId === headerEntityId &&
          candidate.lifecycle === 'active' &&
          candidate.required &&
          !headerInputIds.has(candidate.relationId),
      )
    )
      fail(
        surface.surfaceId,
        'an editor must offer a picker for each required header relation',
      );
    // LINE-ROWS-1: a line's create-time links, each an active reference of
    // the line row to the picker's entity. A required one must be offered,
    // or every new line would be refused only at save.
    const lineEntityId = lineQuery!.sourceEntity.targetId;
    const lineInputIds = new Set(
      editor.lineFields.map((field) => String(field.fieldId)),
    );
    for (const input of editor.lineRelations ?? []) {
      const relation = model.relations.find(
        (candidate) => candidate.relationId === input.fieldId,
      );
      const picker = queries.get(input.reference.queryId);
      const pickerFields = [
        ...input.reference.labelFieldIds,
        ...(input.reference.detailFieldIds ?? []),
      ];
      if (
        lineInputIds.has(input.fieldId) ||
        input.fieldId === editor.parentRelationId ||
        relation?.sourceEntity.targetId !== lineEntityId ||
        relation.ownership !== 'reference' ||
        relation.lifecycle !== 'active' ||
        picker?.sourceEntity.targetId !== relation.targetEntity.targetId ||
        !selects(input.reference.queryId, pickerFields) ||
        !reads(
          input.reference.getQueryId,
          input.reference.queryId,
          pickerFields,
        )
      )
        fail(
          surface.surfaceId,
          'an editor line relation must name an active link of the line and its target List and get',
        );
      lineInputIds.add(input.fieldId);
    }
    if (
      model.relations.some(
        (candidate) =>
          candidate.sourceEntity.targetId === lineEntityId &&
          candidate.relationId !== editor.parentRelationId &&
          candidate.ownership === 'reference' &&
          candidate.lifecycle === 'active' &&
          candidate.required &&
          !lineInputIds.has(candidate.relationId),
      )
    )
      fail(
        surface.surfaceId,
        'an editor must offer a picker for each required line relation',
      );
    if (
      fields.get(editor.lineNumberFieldId)?.entity.targetId !==
      lineQuery!.sourceEntity.targetId
    )
      fail(surface.surfaceId, 'line identity field must belong to the child');
    if (editor.stateFieldId || editor.editableStateIds) {
      const state = editor.stateFieldId && fields.get(editor.stateFieldId);
      if (
        !state ||
        state.entity.targetId !== headerQuery!.sourceEntity.targetId ||
        state.fieldType.kind !== 'enumFieldType' ||
        !editor.editableStateIds?.every(
          (id) =>
            state.fieldType.kind === 'enumFieldType' &&
            state.fieldType.options.some((value) => value.optionId === id),
        )
      )
        fail(
          surface.surfaceId,
          'editable states must belong to the document state field',
        );
    } else if (
      model.stateMachines.some(
        (machine) =>
          machine.entity.targetId === headerQuery!.sourceEntity.targetId,
      )
    ) {
      fail(
        surface.surfaceId,
        'a document with a lifecycle must declare its editable states',
      );
    }
    // What a never-saved document's first create also writes: header fields
    // the editor does not offer, each once, with a value the field admits --
    // text that fits, an option of its enumeration, the document's own record
    // id or the saving principal into text long enough to hold one, or the
    // save's instant into a UTC instant.
    const offered = new Set(
      [...editor.headerFields, ...editor.lineFields].map((value) =>
        String(value.fieldId),
      ),
    );
    const createValues = editor.createValues ?? [];
    if (
      new Set(createValues.map((value) => value.fieldId)).size !==
      createValues.length
    )
      fail(surface.surfaceId, 'a create value names each field once');
    for (const entry of createValues) {
      const type = fields.get(entry.fieldId)?.fieldType;
      const value = entry.value;
      // A record id or principal is a uuid: text of at least 36 characters.
      // The save's instant is a UTC instant.
      const admissible =
        value.source === 'record' || value.source === 'actor'
          ? type?.kind === 'textFieldType' && type.maximumLength >= 36
          : value.source === 'generated'
            ? type?.kind === 'dateTimeFieldType' &&
              type.timezoneSemantics === 'utcInstant'
            : type?.kind === 'textFieldType'
              ? [...value.value].length <= type.maximumLength
              : type?.kind === 'enumFieldType' &&
                type.options.some((option) => option.optionId === value.value);
      if (
        !createsHeader ||
        fields.get(entry.fieldId)?.entity.targetId !== headerEntityId ||
        offered.has(String(entry.fieldId)) ||
        !admissible
      )
        fail(
          surface.surfaceId,
          'a create value is a header field no editor field offers, holding a value it admits',
        );
    }
    // What every new line's first create also writes: line fields the editor
    // does not offer, each once, with a literal the field admits -- text that
    // fits, an option of its enumeration, or a canonical decimal.
    const lineEntity = lineQuery!.sourceEntity.targetId;
    const lineCreateValues = editor.lineCreateValues ?? [];
    const createsLine = model.operations.some(
      (operation) =>
        operation.effect.kind === 'createRecordEffect' &&
        'entity' in operation.effect &&
        operation.effect.entity.targetId === lineEntity,
    );
    if (
      new Set(lineCreateValues.map((value) => value.fieldId)).size !==
      lineCreateValues.length
    )
      fail(surface.surfaceId, 'a line create value names each field once');
    for (const entry of lineCreateValues) {
      const type = fields.get(entry.fieldId)?.fieldType;
      const value = entry.value.value;
      const admissible =
        type?.kind === 'textFieldType'
          ? [...value].length <= type.maximumLength
          : type?.kind === 'enumFieldType'
            ? type.options.some((option) => option.optionId === value)
            : type?.kind === 'exactDecimalFieldType' &&
              /^(?:0|-?[1-9][0-9]*)(?:\.[0-9]*[1-9])?$/u.test(value);
      if (
        !createsLine ||
        fields.get(entry.fieldId)?.entity.targetId !== lineEntity ||
        entry.fieldId === editor.lineNumberFieldId ||
        offered.has(String(entry.fieldId)) ||
        !admissible
      )
        fail(
          surface.surfaceId,
          'a line create value is a line field no editor field offers, holding a literal it admits',
        );
    }
  }
  validateSurfaceForms(model);
}

/**
 * A Record form's reference presentation is proven against the form's own
 * query and the list it chooses from, so the runtime only ever offers records
 * a gateway read returns and submits the id the field already admits.
 */
function validateSurfaceForms(model: VersionedNormalizedApplicationPackage) {
  const queries = new Map(
    model.queries.map((value) => [String(value.queryId), value]),
  );
  const fields = new Map(
    model.fields.map((value) => [String(value.fieldId), value]),
  );
  const fail = (id: string, reason: string): never => {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_SCHEMA_INVALID',
        '$.surfaces.form',
        reason,
        'declare references over text fields the form reads, chosen from an unscoped list',
        id,
      ),
    ]);
  };
  for (const surface of model.surfaces) {
    if (!('form' in surface) || !surface.form) continue;
    const id = String(surface.surfaceId);
    const query = queries.get(String(surface.dataSource.targetId));
    if (
      surface.archetype !== 'record' ||
      surface.surfaceRole !== 'form' ||
      !query ||
      query.queryType === 'aggregate'
    )
      fail(id, 'form references belong to a Record form');
    const selected = new Set(
      query!.queryType === 'aggregate'
        ? []
        : query!.selections.map((selection) =>
            String(selection.field.targetId),
          ),
    );
    const seen = new Set<string>();
    if (!surface.form.references && !surface.form.omit && !surface.form.fields)
      fail(id, 'a form declares references, fields it omits, or both');
    const presented = new Set<string>();
    for (const field of surface.form.fields ?? []) {
      if (
        !selected.has(field.fieldId) ||
        presented.has(field.fieldId) ||
        surface.form.omit?.includes(field.fieldId)
      )
        fail(id, 'a form presents each visible selected field only once');
      if (
        field.disclosure &&
        fields.get(field.fieldId)?.presence === 'required'
      )
        fail(id, 'a required field cannot wait under More details');
      presented.add(field.fieldId);
    }
    for (const reference of surface.form.references ?? []) {
      if (seen.has(reference.field))
        fail(id, 'a form field is chosen by one reference');
      seen.add(reference.field);
      const field = fields.get(reference.field);
      // A record id is 36 characters; a shorter field could not hold one.
      if (
        !selected.has(reference.field) ||
        field?.fieldType.kind !== 'textFieldType' ||
        field.fieldType.maximumLength < 36
      )
        fail(
          id,
          'a form reference chooses a text field the form reads, long enough for a record id',
        );
      const choices = queries.get(reference.query.targetId);
      if (
        !choices ||
        choices.queryType !== 'list' ||
        choices.lifecycle !== 'active' ||
        choices.tier !== 'q0' ||
        ('legalEntityScope' in choices && choices.legalEntityScope) ||
        !choices.selections.some(
          (selection) =>
            selection.field.targetId === reference.labelField.targetId,
        )
      )
        fail(
          id,
          'a form reference is chosen from an active unscoped q0 list query that selects its label',
        );
    }
    // A field the form leaves out is one a declared Task of the record's
    // page sets, and one a create may leave unstated: omitting it hides no
    // value from every editor and makes no create unsatisfiable.
    const entityId = String(query!.sourceEntity.targetId);
    const set = new Set(
      model.surfaces.flatMap((candidate) => {
        const source = queries.get(String(candidate.dataSource.targetId));
        return candidate.surfaceRole === 'record' &&
          candidate.lifecycle === 'active' &&
          source?.sourceEntity.targetId === entityId &&
          'composition' in candidate &&
          candidate.composition
          ? candidate.composition.actions.flatMap((action) =>
              action.steps.flatMap((step) =>
                step.bindings.flatMap((binding) =>
                  binding.path[0] === 'patch' && binding.path.length === 2
                    ? [binding.path[1]!]
                    : [],
                ),
              ),
            )
          : [];
      }),
    );
    for (const omitted of surface.form.omit ?? []) {
      if (seen.has(omitted))
        fail(id, 'a form field is omitted once and never chosen');
      seen.add(omitted);
      const field = fields.get(omitted);
      if (
        !selected.has(omitted) ||
        !field ||
        String(field.entity.targetId) !== entityId ||
        (field.presence === 'required' &&
          field.defaultSemantics !== 'declaredDefault' &&
          field.defaultSemantics !== 'coalesceAtRead')
      )
        fail(
          id,
          'a form omits a field it reads that a create may leave unstated',
        );
      if (!set.has(omitted))
        fail(id, "a form omits only fields a Task of its record's page sets");
    }
  }
}
