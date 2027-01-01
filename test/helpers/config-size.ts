/**
 * SETUP-CHECK-1: the time of the check on one design, and on the same
 * company ten and more times over (every record type a company built, copied
 * under another name, beside our own). `config-size.ts <design.json>`
 */
import { readFileSync } from 'node:fs';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { conditionsCan } from '../../packages/canonical-model/src/config-condition.js';
import { met } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from './company-rule-fixture.js';

export function times(design: Row, many: number): Row {
  return Object.fromEntries(
    Object.entries(design).map(([section, value]) => {
      if (!Array.isArray(value)) return [section, value];
      const own = (value as Row[]).filter((row) =>
        JSON.stringify(row).includes('custom_'),
      );
      const more = Array.from({ length: many - 1 }, (_, at) =>
        (
          JSON.parse(
            JSON.stringify(own).replaceAll(
              'custom_',
              `custom_n${String(at + 2)}_`,
            ),
          ) as Row[]
        ).map((row) =>
          // A role and a program have names, not IDs with a prefix.
          typeof row.roleKey === 'string' && section === 'staffRoles'
            ? { ...row, roleKey: `${row.roleKey}-${String(at + 2)}` }
            : row,
        ),
      ).flat();
      return [section, [...(value as Row[]), ...more]];
    }),
  );
}

if (process.argv[1]?.endsWith('config-size.ts')) {
  const design = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Row;
  for (const many of [1, 2, 5, 10, 20]) {
    const large = times(design, many);
    const runs = Array.from({ length: many > 5 ? 3 : 7 }, () => {
      const from = performance.now();
      const report = checkConfig(large);
      return { ms: performance.now() - from, report };
    }).sort((a, b) => a.ms - b.ms);
    const { ms, report } = runs[runs.length >> 1]!;
    console.log(
      `${String(many)}x: ${String((large.entities as Row[]).length)} record types, ${String((large.operations as Row[]).length)} actions, ${ms.toFixed(0)} ms (median), ${String(report.asked)} questions, ${report.verdict}, ${String(report.findings.filter(({ answer }) => answer === 'doesNotHold').length)} do not hold`,
    );
  }
  // One condition on more and more values, each compared with two fixed ones.
  const node = { schemaVersion: 'v6' };
  for (const values of [2, 4, 6, 7, 8]) {
    const terms = Array.from({ length: values }, (_, at) =>
      ['greaterThan', 'lessThan'].map((operator, side) => ({
        ...node,
        kind: 'comparison',
        operator,
        left: {
          ...node,
          kind: 'field',
          fieldId: `x.y:field.f${String(at)}`,
          select: 'value',
        },
        right: {
          ...node,
          kind: 'literal',
          scalar: { kind: 'integer', value: side ? '10' : '100' },
        },
      })),
    ).flat();
    const from = performance.now();
    const answer = conditionsCan(
      [
        {
          predicate: {
            ...node,
            kind: 'any',
            terms: [{ ...node, kind: 'all', terms }],
          },
          strict: true,
        },
      ],
      () => ({ empty: true, filled: met('box') }),
    );
    console.log(
      `a condition on ${String(values)} values: ${String(answer.cases)} cases, ${answer.can}, ${(performance.now() - from).toFixed(0)} ms`,
    );
  }
}
