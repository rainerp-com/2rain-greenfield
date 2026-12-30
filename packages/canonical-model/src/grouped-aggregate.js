export const GROUPED_AGGREGATE_PROFILE = 'northstar.query-aggregate-profile/v2';
export const GROUPED_RESULT_VERSION = 'northstar.grouped-query-result/v1';
function partitionFor(binding, fact) {
    if (!binding)
        return { kind: 'unitless' };
    if (binding.kind === 'fixed')
        return { kind: 'currency', code: binding.currencyCode };
    const code = binding.codes.find((candidate) => candidate === fact[binding.fieldId]);
    return code ? { kind: 'currency', code } : { kind: 'noCurrency' };
}
function scaled(value, scale) {
    if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value))
        throw new RangeError('Invalid report decimal');
    const [whole, fraction = ''] = value.split('.');
    if (fraction.length > scale && /[1-9]/u.test(fraction.slice(scale)))
        throw new RangeError('Invalid report scale');
    return BigInt(whole + fraction.slice(0, scale).padEnd(scale, '0'));
}
function decimal(value, scale) {
    const digits = (value < 0n ? -value : value)
        .toString()
        .padStart(scale + 1, '0');
    if (digits.length > 38)
        throw new RangeError('Report precision overflow');
    const sign = value < 0n ? '-' : '';
    return (sign +
        (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits));
}
/** Reference result for a complete, already-authorized set of single-record facts.
 * The provider compares SQL groups and partition totals against this contract.
 */
export function evaluateGroupedFacts(dimensions, measures, facts) {
    const binding = measures.find((m) => m.currency)?.currency;
    if (measures.some((m) => m.currency && JSON.stringify(m.currency) !== JSON.stringify(binding)))
        throw new RangeError('Incompatible currency bindings');
    const group = (keys, partition) => ({
        keys,
        partition,
        cells: measures.map(() => ({ sum: 0n, missing: 0 })),
    });
    const groups = new Map();
    const totals = new Map();
    const entry = (map, keys, partition) => {
        const id = JSON.stringify([partition, keys]);
        const row = map.get(id) ?? group(keys, partition);
        map.set(id, row);
        return row;
    };
    if (binding?.kind !== 'stored')
        entry(totals, [], partitionFor(binding, {}));
    for (const fact of facts) {
        const partition = partitionFor(binding, fact);
        const rows = [
            entry(groups, dimensions.map((id) => fact[id] ?? null), partition),
            entry(totals, [], partition),
        ];
        for (const [i, m] of measures.entries()) {
            const value = m.operator === 'count' ? '1' : fact[m.fieldId];
            for (const row of rows) {
                if (value == null)
                    row.cells[i].missing++;
                else
                    row.cells[i].sum += scaled(value, m.scale);
            }
        }
    }
    const render = (map) => [...map.values()].map(({ keys, partition, cells }) => ({
        keys,
        partition,
        cells: cells.map((cell, i) => ({
            measureId: measures[i].id,
            value: decimal(cell.sum, measures[i].scale),
            ...(measures[i].unitId && { unitId: measures[i].unitId }),
            recordsWithoutMeasure: cell.missing,
        })),
    }));
    return {
        schemaVersion: GROUPED_RESULT_VERSION,
        groups: render(groups),
        totals: render(totals),
    };
}
