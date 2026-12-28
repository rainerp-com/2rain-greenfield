import type { SurfaceList } from '../../canonical-model/src/index.js';

/**
 * The figures argument a declared List sends -- the declaration in the list
 * argument's own shape, band labels left out -- with a view's band as `keep`.
 * Inferred rather than annotated, so it stays a plain JSON argument value.
 */
export function figuresArgument(
  list: SurfaceList,
  band: SurfaceList['views'][number]['band'],
) {
  const figures = list.figures;
  if (!figures) return undefined;
  const within = (
    value: NonNullable<
      NonNullable<SurfaceList['figures']>['latest']
    >[number]['within'],
  ) =>
    Object.freeze({
      fieldId: value.field,
      queryId: value.query.targetId,
      ...('relation' in value
        ? { relationId: value.relation }
        : { referenceFieldId: value.reference }),
      values: Object.freeze([...value.values]),
    });
  const operand = (value: { figure: string } | { field: string }) =>
    Object.freeze(
      'figure' in value ? { figureId: value.figure } : { fieldId: value.field },
    );
  const threshold = (
    value: { field: string } | { figure: string } | { value: string },
  ) =>
    Object.freeze(
      'field' in value
        ? { fieldId: value.field }
        : 'figure' in value
          ? { figureId: value.figure }
          : { value: value.value },
    );
  type Choice = NonNullable<NonNullable<SurfaceList['figures']>['choices']>;
  const taken = (value: NonNullable<Choice[number]['otherwise']>) =>
    Object.freeze(
      'percent' in value
        ? {
            percent: Object.freeze({
              company: Object.freeze({
                fieldId: value.percent.company.field,
                queryId: value.percent.company.query.targetId,
              }),
              of: operand(value.percent.of),
            }),
          }
        : operand(value),
    );
  return Object.freeze({
    ...(figures.bands
      ? {
          bands: Object.freeze(
            figures.bands.map((entry) =>
              Object.freeze({
                cases: Object.freeze(
                  entry.cases.map((value) =>
                    Object.freeze({
                      value: value.value,
                      ...(value.below ? { below: threshold(value.below) } : {}),
                      ...(value.atMost
                        ? { atMost: threshold(value.atMost) }
                        : {}),
                      ...(value.when
                        ? {
                            when: Object.freeze({
                              fieldId: value.when.field,
                              values: Object.freeze([...value.when.values]),
                            }),
                          }
                        : {}),
                    }),
                  ),
                ),
                figureId: entry.figureId,
                of: entry.of,
                otherwise: entry.otherwise.value,
              }),
            ),
          ),
        }
      : {}),
    ...(figures.choices
      ? {
          choices: Object.freeze(
            figures.choices.map((entry) =>
              Object.freeze({
                byFieldId: entry.by,
                cases: Object.freeze(
                  entry.cases.map((value) =>
                    Object.freeze({
                      ...(value.value ? { value: taken(value.value) } : {}),
                      values: Object.freeze([...value.values]),
                    }),
                  ),
                ),
                figureId: entry.figureId,
                ...(entry.otherwise
                  ? { otherwise: taken(entry.otherwise) }
                  : {}),
              }),
            ),
          ),
        }
      : {}),
    ...(band
      ? {
          keep: Object.freeze({
            figureId: band.figure,
            values: Object.freeze([...band.values]),
          }),
        }
      : {}),
    ...(figures.latest
      ? {
          latest: Object.freeze(
            figures.latest.map((entry) =>
              Object.freeze({
                byFieldId: entry.by,
                figureId: entry.figureId,
                label: Object.freeze({
                  fieldId: entry.label.field,
                  queryId: entry.label.query.targetId,
                }),
                rows: Object.freeze({
                  matchFieldId: entry.rows.match,
                  queryId: entry.rows.query.targetId,
                }),
                valueFieldId: entry.value,
                within: within(entry.within),
              }),
            ),
          ),
        }
      : {}),
    sums: Object.freeze(
      figures.sums.map((entry) =>
        Object.freeze({
          figureId: entry.figureId,
          ...(entry.related
            ? {
                related: Object.freeze({
                  fieldId: entry.related.quantity,
                  queryId: entry.related.query.targetId,
                  relationId: entry.related.relation,
                }),
              }
            : {}),
          rows: Object.freeze({
            matchFieldId: entry.rows.match,
            // BOM-5: the rows hold the listed record through a link.
            ...(entry.rows.relation
              ? { matchThrough: 'relation' as const }
              : {}),
            queryId: entry.rows.query.targetId,
            ...(entry.rows.quantity
              ? { quantityFieldId: entry.rows.quantity }
              : {}),
          }),
          ...(entry.settled ? { settledFieldId: entry.settled } : {}),
          ...(entry.settledStock
            ? { settledStockOperationId: entry.settledStock }
            : {}),
          sum: entry.sum,
          ...(entry.within ? { within: within(entry.within) } : {}),
        }),
      ),
    ),
    ...(figures.totals
      ? {
          totals: Object.freeze(
            figures.totals.map((entry) =>
              Object.freeze({
                figureId: entry.figureId,
                ...(entry.floor ? { floor: entry.floor } : {}),
                minus: Object.freeze(entry.minus.map(operand)),
                plus: Object.freeze(entry.plus.map(operand)),
              }),
            ),
          ),
        }
      : {}),
  });
}
