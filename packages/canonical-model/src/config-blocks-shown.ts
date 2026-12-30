/**
 * SETUP-CHECK-2: the kinds of block that show, name or arrange, each with every
 * key it has and why nothing is asked there. What such a part can do beyond
 * showing (hide a box, refuse a print, press something else) is no such claim:
 * it stands in `open`, as “not known”.
 */
import {
  asksNothing,
  notKnownYet,
  registerConfigBlock,
  type Nature,
} from './config-contract.js';

const PLAIN = { money: false, stock: false, givesRight: false } as const;
const shows = (by: readonly string[], off?: readonly string[]): Nature => ({
  ...PLAIN,
  changed: { by },
  takenOff: off
    ? { by: off }
    : { none: 'No change takes it off a live design.' },
});
const OURS: Nature = {
  ...PLAIN,
  changed: { none: 'It is written with the design, by no change of its own.' },
  takenOff: { none: 'It is written with the design, by no change of its own.' },
};

registerConfigBlock({
  block: 'page',
  nature: shows([
    ...['arrangeLayout', 'saveListView', 'addBoardViewRevision'],
    ...['addCalendarViewRevision', 'addReportRevision'],
  ]),
  reads: {},
  quiet: {
    'the page of a type, and its way to acts that state themselves': {
      surfaces: `archetype=board|builder|calendar|home|list|map|record|task
        kind=surfaceDefinition label module@ref renderer(kind=rendererForm
        rendererId) slots(content@ref
        disclosureTier=always|onDemand|progressive kind=surfaceSlot orderKey
        slot slotId) statusRoles=attention|blocked|inProgress|success
        surfaceId surfaceRole=form|list|record form(fields(disclosure=more
        fieldId label) kind=surfaceForm omit references(field labelField@ref
        query@ref)) layouts(body(blocks(id kind=children|progression
        label(text) slotId) fillFromFile mode=create|detail|edit order
        sameName sections(fields(binding bindingType contractDigest
        editorInput id label(text) required tier=always|progressive
        visibility=shown) id label(text)) slotId surfaceId)
        placementRuleVersion resultLayoutDigest revisionId)
        composition(actions(actionId conditions(compare
        operator=equals|notEquals|positive value@given) datasetId description
        inputs(defaultFrom(field query@ref source=record|selected
        valueField@ref) excludeRecord inputId label labelField@ref orderKey
        perRow(fillFrom(columnId datasetId)) periodFrom(end start)
        periodOf(record(end start) slotId) presentation(column(columnId
        datasetId) defaultFrom(field source=record) defaultValue item@given
        kind=choice|derived|multiline|stockNumbers location@given
        options(label value) quantity) query@ref required
        type=instant|interval|quantity|reference|text) label
        navigate(query@ref record@given surface@ref) orderKey
        presentation(placement=row|selection task(confirmation(confirmLabel
        context(columnId datasetId inputId source=column|input)
        quantity(columnId datasetId inputId source=column|input) reviewLabel
        title unit(columnId datasetId)) summary(context(columnId datasetId)
        identity(columnId datasetId) quantity(label unit(columnId datasetId)
        value(columnId datasetId)) secondary(columnId datasetId))))
        rows(conditions(compare operator=equals|notEquals|positive
        value@given) datasetId fillLabel) steps(bindings(path value@given)
        each operation@ref stepId) stockImpacts(datasetId fields(available
        item location onHand reserved) item@given location@given
        locationStatus(field label query@ref usable)
        onHand=decrease|increase|unchanged quantity@given query@ref
        reserved=decrease|increase|unchanged)) children(columns(columnId field
        format=money label orderKey presentation(priority
        role=detail|primary|quantity|secondary) reference(labelField@ref
        query@ref)) datasetId fieldScope(fieldId value(field=recordId
        source=record)) label orderKey
        parent(ownership=parentScopedChild|reference relationId value@given)
        presentation(compact=scrollTable description progress(done total) rail
        selectedActions=row selection=explicit|none) query@ref
        sort(direction=ascending|descending fieldId) totals) fields(columnId
        field format=money label orderKey presentation(priority
        role=detail|primary|quantity|secondary) reference(labelField@ref
        query@ref) showWhenEmpty) kind=surfaceComposition
        presentation(alerts(columnId datasetId description label)
        blocks(columns label) context(description label) header(facts status
        subtitle title) print(currency datasets label note totals)
        progression(next(action operation@ref) steps(attention(compare
        operator=equals|notEquals|positive value@given) complete(compare
        operator=equals|notEquals|positive value@given) current(compare
        operator=equals|notEquals|positive value@given) documents label
        stopped(compare operator=equals|notEquals|positive value@given))
        title) recordActions=progressive task(fallback=page mode=nativeDialog)
        technicalDetails=progressive)) documentEditor(editableStateIds
        headerFields(dateOnly disclosure=more fieldId label
        presentation(defaultValue kind=choice|derived|multiline options(label
        value))) headerFormSurfaceId headerLabel headerRelations(fieldId label
        reference(detailFieldIds getQueryId labelFieldIds queryId))
        kind=draftDocumentEditor lineFields(dateOnly disclosure=more fieldId
        label presentation(defaultValue kind=choice|derived|multiline
        options(label value))) lineFormSurfaceId lineNumberFieldId lineQueryId
        lineRelations(fieldId label reference(detailFieldIds getQueryId
        labelFieldIds queryId)) linesLabel parentRelationId recordSurfaceId
        saveDescription saveMode=sequential scope=tenantShared stateFieldId)
        workspace(entry(activeStateId authorizationQueryId companyNameFieldId
        companyQueryId companyStateFieldId
        policy=authorizedSingleOrPreference) icon
        membership=contextual|operational|setup navigationModuleId
        ownerSurfaceId) launcher(kind=surfaceLauncher metrics(label metricId
        sumField surface view) scan(actionLabel label targets(query surface))
        tiles(description icon label orderKey preview(recordSurface) surface
        tileId view)) openItemAccount(counterpartyEntityId
        direction=receivable partyQueryId sourceQueryIds titleFieldId
        version=open-item-account/v1)
        presentation(buttons(buttonId=archive|create|edit
        icon=arrow|box|calendar|check|clock|cross|edit|flag|invoice|lock|person|phone|plus|print|send|truck|wrench
        onForm place(as=button|menu at=bar|field|menu|rows|section fieldId
        menuId opens sectionId) purpose=danger|main|ordinary|quiet)
        density=comfortable|compact labels=above|beside
        menus(icon=arrow|box|calendar|check|clock|cross|edit|flag|invoice|lock|person|phone|plus|print|send|truck|wrench
        label(text) menuId place(at=field|section fieldId sectionId)
        purpose=danger|main|ordinary|quiet) predecessor revisionId
        sizing(bar=percent fieldId height=large|medium|small hidden
        kind=card|formField|lineColumn|lineTable|listColumn order
        overflow=truncate|wrap size=large|medium|small
        span=full|half|quarter|third tableId width=auto|narrow|normal|wide)
        status=active|retired surface toneRules(reason(text) ruleId
        target(buttonId=archive|create|edit fieldId
        kind=boardCard|button|field|formSection|lineCell|lineRow|listCell|listRow|metricCard
        metricId sectionId tableId)
        tone=attention|blocked|inProgress|neutral|success when@condition)
        version viewDensity(density=comfortable|compact viewId))`,
    },
    'shows records and figures': {
      surfaces: `list(columns(charge(query@ref) columnId field figure format=date|money
        label orderKey overdue(view) priority reference(labelField@ref
        query@ref) relation role=status|title|value sortable
        statusRoles(role=attention|blocked|inProgress|success value)
        total(query@ref)) compact=scrollTable defaultSort(columnId
        direction=ascending|descending) export(format=csv)
        figures(bands(cases(atMost(field figure value) below(field figure
        value) label value when(field values)) figureId of otherwise(label
        value)) choices(by cases(value(field figure percent(company(field
        query@ref) of(field figure))) values) figureId otherwise(field figure
        percent(company(field query@ref) of(field figure)))) latest(by
        figureId label(field query@ref) rows(match query@ref) value
        within(field query@ref reference relation values)) sums(figureId
        related(quantity query@ref relation) rows(match quantity query@ref
        relation) settled settledStock sum=related|remaining|rows within(field
        query@ref reference relation values)) totals(figureId floor=zero
        minus(field figure) plus(field figure))) filters(field filterId label
        options(label value) orderKey) kind=surfaceList pageSize
        progress(done(quantity query@ref relation) lines(quantity query@ref
        relation) openIn(field values) outputs(done open ordered)
        supply(coverage(query@ref related(quantity query@ref relation)
        relation) free(minus(related(quantity query@ref relation) rows(match
        quantity query@ref) sum=related|remaining|rows within(field query@ref
        reference relation values)) plus(related(quantity query@ref relation)
        rows(match quantity query@ref) sum=related|remaining|rows within(field
        query@ref reference relation values))) item outputs(covered short)
        shortIn(field values) whenDenied=omit) whenDenied=omit)
        searchChildren(field query@ref relation) source(days sourceId)
        views(band(figure values) before(anchor=startOfTodayUtc field)
        conditions(currencies(by of) links(queryId relationId)
        where@condition)
        file(dates=DD-MM-YYYY|DD.MM.YYYY|DD/MM/YYYY|DDMMYYYY|MM/DD/YYYY|YYYY-MM-DD|YYYYMMDD)
        filters(field value) label layout(columns sort(columnId
        direction=ascending|descending)) linked(except field relation values)
        open orderKey supply=covered|short tells totals viewId))
        board(body(entityId facts(fieldId fieldType) getQueryId
        grouping(kind=lifecycleState machineId moves(contractDigest
        effectKind=transitionStateEffect fromStateId operationId tier=o0
        toStateId transitionId) stages(stateId) state(fieldId fieldType)
        version) listQuery(companyScope=exactlyOne|nonEmptySet|none queryId
        tier=q0) listSurfaceId recordSurfaceId title(fieldId fieldType)
        version) predecessor resultDigest revisionId)
        calendar(body(axis(kind=companyBusinessCalendar|iana zone) entityId
        facts(fieldId fieldType) getQueryId
        listQuery(companyScope=exactlyOne|nonEmptySet|none queryId tier=q0|q1)
        listSurfaceId recordSurfaceId sources(boundaryRule=ADR-0083-A1
        end(fieldId granularity=date|instant)
        endConvention=exclusive|inclusiveCivil
        expectedContract(logicalType=dateTime
        zoneSource(kind=companyBusinessCalendar|perRecordIana version=v1))
        fieldId granularity=date|instant kind=pair|point|typedPoint
        start(fieldId granularity=date|instant)) title(fieldId fieldType)
        version) predecessor resultDigest revisionId)
        calendarResourceRows(body(axis(kind=companyBusinessCalendar|iana zone)
        entityId facts(fieldId fieldType) getQueryId
        listQuery(companyScope=exactlyOne|nonEmptySet|none queryId tier=q0|q1)
        listSurfaceId recordSurfaceId sources(afterRelationId
        also(anyOf(fieldId optionId) hoursFieldId relationId resourceEntityId
        resourceGetQueryId resourceHoursFieldId resourceListQueryId
        resourceTitle(fieldId fieldType) windowQueryId) anyOf(fieldId
        optionId) clockedBy=all|also dueFieldId earliestFieldId endFieldId
        fixedFieldId interval(boundaryRule=ADR-0083-A1 end(fieldId
        granularity=date|instant) endConvention=exclusive|inclusiveCivil
        kind=pair start(fieldId granularity=date|instant))
        kind=bookingSlot|plannedWork|relatedInterval neededFieldId
        overlap=warn priorityFieldId progress(fieldId fieldType) relationId
        resourceEntityId resourceGetQueryId resourceHoursFieldId
        resourceListQueryId resourceTitle(fieldId fieldType) roleLabel
        sinceFieldId slotId stages(agreed done machineId quoted started)
        startFieldId version whole=all(fieldId optionId) windowQueryId
        withRelationId) title(fieldId fieldType) version) predecessor
        resultDigest revisionId) map(body(addressFieldId
        companyScope=exactlyOne|nonEmptySet|none defaultScope(fieldId
        kind=collection|day timeZone) entityId getQueryId group(fieldId
        fieldType=enumFieldType|relation queryId titleFieldId) label(fieldId
        fieldType) listQueryId listSurfaceId order(direction=asc|desc
        field(fieldId fieldType) kind=byField) recordSurfaceId savedViewId
        version viewport=map.viewport/v1) predecessor resultDigest revisionId)
        report(body(columns(absentLabel bands(bandId from label through)
        fieldId kind=age|calendar|direct unit=month via)
        dimensions(absentLabel bands(bandId from label through) fieldId
        kind=age|calendar|direct|link unit=day|month|week via)
        engine(balance(by closing movement opening)
        beside(chart=difference|ours|theirs day
        differs(by=amount|ofOurs|ofTheirs more) keep(currencies(by of)
        links(queryId relationId) where@condition) missingIsNothing(ours
        theirs) on(by=code|month|name columnId emptyMeets loose) ours
        pairs(columnId difference label ofOurs ofTheirs show=in|net|out
        turned) sourceId theirs turns(from is to)) chosen(choiceId optionId)
        compare=before|yearBefore csv day figures(columnId label
        show=in|net|out turned) keep(currencies(by of) links(queryId
        relationId) where@condition) opens=thisYear|today rows(against ask
        columns(columnId label none) kind=by|lines lines(kind=sorted|sum label
        lineId of turned when(currencies(by of) links(queryId relationId)
        where@condition)) onlyFilled rest restBy sums) sourceId total)
        filters(fieldId kind=dateRange|equals|membership via)
        links(booked(permissionId) entityId listSurfaceId queryId raised
        readPermissionId required scope=company|tenant via)
        measures(contractDigest kind=approved|inline label measureId
        operator(fieldId kind=count|sum)) operands(basis=civilDate|instant
        classification=internal|public collation=binary|unicodeCaseInsensitive
        currency(codes=CAD|EUR|USD currencyCode=CAD|USD fieldId
        kind=fixed|stored via) fieldId maximumLength precision
        presence=optional|required scale
        type=boolean|choice|date|decimal|instant|integer|quantity|text unitId
        via) outputs(kind=chart|csv|table measureId
        shape=bars|heat|line|stacked) source(entityId grain=line|record
        kind=generatedCollection listSurfaceId parentRelationId queryId
        readPermissionId scope=company|tenant) subtotals=firstDimension
        version=grouped-report/v1|grouped-report/v2|grouped-report/v3|grouped-report/v4|source-report/v1
        voidPapers(fieldId stateId via)) contractDigest predecessorDigest
        reportId revisionId) measure(body(dimensions(absentLabel bands(bandId
        from label through) fieldId kind=age|calendar|direct
        unit=day|month|week via) filters(fieldId
        kind=dateRange|equals|membership via) links(booked(permissionId)
        entityId listSurfaceId queryId raised readPermissionId required
        scope=company|tenant via) measures(contractDigest kind=approved|inline
        label measureId operator(fieldId
        kind=average|count|distinctCount|distinctTargets|max|min|sum via))
        operands(basis=civilDate|instant classification=internal|public
        collation=binary|unicodeCaseInsensitive currency(codes=CAD|EUR|USD
        currencyCode=CAD|USD fieldId kind=fixed|stored via) fieldId
        maximumLength precision presence=optional|required scale
        type=boolean|choice|date|decimal|instant|integer|quantity|text unitId
        via) outputs(kind=chart|csv|table measureId
        shape=bars|heat|line|stacked) source(entityId grain=line|record
        kind=generatedCollection listSurfaceId parentRelationId queryId
        readPermissionId scope=company|tenant) version=grouped-report/v2
        voidPapers(fieldId stateId via)) contractDigest measureId
        predecessorDigest revisionId status=approved|trial)`,
    },
  },
  open: {
    'surfaces.presentation.states':
      'a box or a button that is hidden or closed in some case',
    'surfaces.layouts.body.showWhen':
      'a box that is there for some answers only',
    'surfaces.layouts.body.parts':
      'what a part that an engine fills offers to do',
    'surfaces.popupActions':
      'a button of a page: what it asks, what it presses',
    'surfaces.composition.actions.inputs.eligibility':
      'which records can be chosen there',
    'surfaces.documentEditor.createValues': 'what it puts in by itself',
    'surfaces.documentEditor.lineCreateValues': 'what it puts in by itself',
    'surfaces.documentEditor.saveThen': 'an act it does after the save',
    ...Object.fromEntries(
      ['headerFields', 'lineFields'].flatMap((side) =>
        [
          ...['defaultFrom', 'defaultDaysFromToday', 'defaultNow', 'reference'],
          ...[
            'referenceFieldId',
            'sourceByHeader',
            'sourceFieldId',
            'tiers',
          ].map((key) => `presentation.${key}`),
        ].map((key) => [
          `surfaces.documentEditor.${side}.${key}`,
          'what the box starts with, and what if nothing is found',
        ]),
      ),
    ),
    'surfaces.list.rowActions': 'when a button of a row is there',
    ...Object.fromEntries(
      ['madePlan', 'ordersInto', 'expected', 'expectedPlan'].map((key) => [
        `surfaces.list.${key}`,
        'engine: what a plan needs before it makes something',
      ]),
    ),
    'surfaces.recordTemplateBinding': 'a template: its required values',
    'surfaces.recordImport': 'which boxes a file fills in',
  },
  states: () => ({}),
});

asksNothing(
  'menuCounts',
  'shows a number beside an entry of the menu, of what the person may read',
  'entry surface view zero',
  shows(['declareMenuCount'], ['declareMenuCount']),
);
asksNothing(
  'companyLook',
  'colours',
  `accent=blue|green|indigo|own|plum|rust|slate|teal brand
    corners=round|soft|square ground=grey|rose|sage|sky|warm|white
    labels=above|beside mode=dark|device|light rows=comfortable|compact`,
  shows(['declareCompanyLook']),
);
asksNothing(
  'firstPages',
  'which page a role sees first',
  'parts(kind=card|create|late|list|report sumField surface view) roleKey',
  shows(['declareFirstPage'], ['declareFirstPage']),
);
asksNothing(
  'recordCodes',
  'shows a code',
  'camera entityId',
  shows(['declareRecordCodes'], ['declareRecordCodes']),
);
asksNothing(
  'farDates',
  'warns about a date',
  'days entityId',
  shows(['declareFarDates'], ['declareFarDates']),
);
asksNothing(
  'changeHistories',
  'shows what changed',
  'entityId',
  shows(['declareChangeHistory'], ['declareChangeHistory']),
);
asksNothing(
  'newBeside',
  'a second way to an act that states itself',
  'asks at entityId',
  shows(['declareNewBeside'], ['declareNewBeside']),
);
asksNothing(
  'documentTemplateRevisions',
  'how a paper looks',
  `currencyFieldId
    documentKind=contract|customerStatement|invoice|label|purchaseOrder|quote|workOrder
    entityId format(currency=CAD|EUR|GBP|USD dateStyle=long|medium|short
    locale=en-CA|en-US|fr-CA numberGrouping
    pageSize=A4|LABEL_100X150|LABEL_100X50|LABEL_50X25|LABEL_57X32|LABEL_62X29|LETTER
    timeZone) headerQueryId identityFieldId label layout(columns(empty fieldId
    label via(partner queryId relationId)) currencyFieldId draw=bars|link|qr
    empty=leaveOut fieldId
    kind=code|field|heading|linkedTable|table|text|worked label leaveOut
    lines(columns(fieldId label via(partner queryId relationId)) leaveOut
    order(direction=ascending|descending fieldId) queryId relationId)
    order(direction=ascending|descending fieldId label via(partner queryId
    relationId)) parentRelationId queryId relationId sum(fieldId label) text
    via(partner queryId relationId)) pageNumbers revisionId
    statementSource(accountSurfaceId companies
    kind=frozenOpenItemStatement/v1) templateId`,
  shows(['addDocumentTemplateRevision'], ['retireDocumentTemplate']),
);
asksNothing(
  'documentTemplatePointers',
  'which paper is in use',
  'activeRevisionId templateId',
  shows(['addDocumentTemplateRevision'], ['retireDocumentTemplate']),
);
asksNothing(
  'assertions',
  'tests of the release',
  `assertionId
    evidenceKinds=agent|migration|provider|recovery|structure|userInterface
    expectedDiagnosticCode expectedOutcome=fails|succeeds
    invocation(kind=operationInvocation|queryInvocation operation@ref
    query@ref) kind=assertionDefinition lifecycle=active|retired`,
  OURS,
);
asksNothing(
  'capabilityRequirements',
  'which engines the release needs',
  `capabilityId capabilityVersion
    declaredEffects=appendFact|externalEffect|read|recordMutation
    kind=capabilityRequirement lifecycle=active|retired
    requiredProjections=agent|operation|policy|query|reporting|storage|surface|verification
    supportStatus=planned|preview|supported|unsupported`,
  OURS,
);
asksNothing(
  'documentCategories',
  'names of kinds of files',
  `categoryId contentTypes=application/pdf|image/jpeg|image/png
    documentExpiryDate entityId fieldId label maxBytes retentionClass
    visibility=customer|internal`,
  OURS,
);
asksNothing('impactAnalyses', 'what a release changed', '', OURS);
asksNothing(
  'package',
  'its name',
  `kind=packageDefinition lifecycle=active|retired namespace packageId
    provenance=firstParty|tenantAuthored version`,
  OURS,
);
asksNothing(
  'storageMappings',
  'where it is kept',
  `entity@ref kind=storageMappingDefinition lifecycle=active|retired
    promotion(capabilityId=northstar.storage:capability.promote-storage-class
    invariantVersion=northstar.storage-class-promotion-invariant/v1
    kind=storageClassPromotionReserve)
    storageClass=dedicatedTable|generatedTyped storageMappingId`,
  OURS,
);

registerConfigBlock({
  block: 'how it is written down',
  nature: OURS,
  reads: {},
  quiet: {
    'how it is written down': {
      '': `kind=applicationPackageRevision hashAlgorithm=sha256
        languageVersion=v0-experimental|v1|v2|v3|v4|v5|v6
        canonicalizationProfileVersion=northstar.canonical-json/v0-experimental
        normalizationProfileVersion=northstar.normalization/v0-experimental|northstar.normalization/v1|northstar.normalization/v2|northstar.normalization/v3|northstar.normalization/v4|northstar.normalization/v5|northstar.normalization/v6`,
    },
  },
  states: () => ({}),
});
for (const [place, because] of [
  ['recordCodes.makes', 'a code that makes a record: its required values'],
  ['documentCategories.required', 'a file that has to be there, and when'],
  ['documentCategories.maxCount', 'more files than this are refused'],
  ['catalogPricing', 'which list a price is read from, and what if none fits'],
  ['documentTemplateRevisions.layout.empty=stop', 'EMPTY'],
  ['documentTemplateRevisions.layout.columns.empty=stop', 'EMPTY'],
] as const)
  notKnownYet(
    place,
    because === 'EMPTY'
      ? 'a paper that is not made while a value is empty'
      : because,
  );
