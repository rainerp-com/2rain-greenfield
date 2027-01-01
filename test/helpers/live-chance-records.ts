/**
 * CHANGE-1: designs made by chance on a live company, with records. The same
 * steps are taken beside it without a database (`live-company.ts`): after each
 * one the live design is that one to the byte, whatever was saved can be read
 * as far as its box stands, and a record can be made, edited and moved on.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPANY, NS } from '../agent/agent-world.js';
import { added, another, chance, same } from './live-chance.js';
import { company } from './live-company.js';
import type { Json } from './record-follows-fixture.js';
import type { Company } from './taken-back-world.js';

interface Saved {
  readonly entity: string;
  readonly id: string;
  readonly values: Record<string, string>;
}
const local = (id: string) => id.slice(id.indexOf('.', id.indexOf(':')) + 1);
const pretty = (design: unknown) => JSON.stringify(design, null, 1);

export async function recordsByChance(
  seed: number,
  real: Company,
): Promise<{ readonly live: number; readonly endings: number }> {
  const by = chance(seed);
  const beside = company();
  /** The change of the company for each step beside it. */
  const patches = new Map<string, string>();
  const saved: Saved[] = [];
  let endings = 0;
  let texts = 36;
  const steps = 5 + by.below(4);
  const rows = (table: string) => beside.rows(table);
  const boxesOf = (entity: string) =>
    rows('fields').filter(
      ({ entity: at, lifecycle }) =>
        (at as Json).targetId === entity && lifecycle !== 'retired',
    );
  const valueOf = (field: Json): string => {
    const { kind, options } = field.fieldType as {
      kind: string;
      options?: readonly { optionId: string; lifecycle?: string }[];
    };
    return options
      ? options[0]!.optionId
      : kind === 'integerFieldType'
        ? '7'
        : kind === 'dateFieldType'
          ? '2026-11-03'
          : // A number that is typed again is on one record alone; a rule can
            // want three letters at most.
            (texts += 1).toString(36);
  };

  for (let tries = 0; beside.chain.length < steps && tries < 120; tries += 1) {
    let sent: Json | null;
    if (beside.chain.length > 1 && by.may(0.55)) {
      const at = by.one(beside.chain);
      const change = at.change as unknown as Json;
      const parts =
        change.kind === 'changeSet' ? (change.patches as Json[]) : [];
      const member =
        parts.length && by.may(0.6) ? by.below(parts.length) : undefined;
      const part = member === undefined ? change : parts[member]!;
      const form =
        (member !== undefined || !parts.length) && by.may(0.3)
          ? another(by, part, beside)
          : null;
      sent = {
        kind: 'declareLiveChange',
        of: at.id,
        ...(member !== undefined && { member }),
        ...(form && { instead: form }),
        old: by.one(['newOnly', 'whenEdited']),
      };
    } else sent = added(by, beside);
    if (!sent) continue;
    if (beside.save(sent) !== 'live') continue;
    beside.undo();
    const story = `design ${String(seed)}, step ${String(beside.chain.length + 1)}: ${JSON.stringify(sent).slice(0, 300)}`;
    const drafted = await real.draft(
      sent.kind === 'declareLiveChange'
        ? { ...sent, of: patches.get(String(sent.of))! }
        : sent,
    );
    // What only the records know: a number that is given is not given again.
    if (/the numbers cannot start (?:at|there)/u.test(drafted)) continue;
    assert.match(drafted, /^[0-9a-f-]{36}$/u, `${story}: ${drafted}`);
    await real.publish(drafted, story);
    if (sent.kind === 'declareLiveChange') endings += 1;
    // Beside it the change is made as the service recorded it: some things the
    // server writes into it. What an ending does is worked out there again.
    const { patchId } = (await real.service.status()).activeChain.at(-1)!;
    const {
      difference: _difference,
      leaves: _leaves,
      ...change
    } = await real.recorded(patchId);
    void [_difference, _leaves];
    if (sent.kind === 'declareLiveChange') {
      // The second design owns different IDs. Let its replay find its
      // own companions, just as it finds the difference and leaves.
      delete change.with;
      delete change.names;
    }
    assert.equal(
      beside.save({ ...change, ...(sent.of !== undefined && { of: sent.of }) }),
      'live',
      story,
    );
    patches.set(beside.chain.at(-1)!.id, patchId);
    same(
      story,
      pretty(await real.design()),
      pretty(JSON.parse(new TextDecoder().decode(beside.stored()))),
    );

    // What was saved is there, as far as its box stands.
    const types = rows('entities').filter(
      ({ entityId, lifecycle, companyOwnership }) =>
        String(entityId).includes('custom_') &&
        lifecycle !== 'retired' &&
        companyOwnership === 'entityOwned' &&
        !rows('relations').some(
          ({ ownership, sourceEntity }) =>
            ownership === 'parentScopedChild' &&
            (sourceEntity as Json).targetId === entityId,
        ),
    );
    for (const one of saved) {
      if (!types.some(({ entityId }) => entityId === one.entity)) continue;
      const { values } = await real.read(
        one.id,
        local(one.entity).replace(/^custom_/u, ''),
      );
      const shown = new Set(boxesOf(one.entity).map(({ fieldId }) => fieldId));
      for (const [field, value] of Object.entries(one.values))
        if (shown.has(field))
          assert.equal(String(values[field]), value, `${story}: ${field}`);
    }
    // And a new one is made of each type, with all that it asks for.
    for (const { entityId } of types) {
      const entity = String(entityId);
      const values = Object.fromEntries(
        boxesOf(entity)
          .filter(({ numbering }) => !numbering)
          .map((field) => [String(field.fieldId), valueOf(field)]),
      );
      const id = randomUUID();
      const made = await real.world.invoke(`${local(entity)}_create`, {
        recordId: id,
        legalEntityId: COMPANY,
        values,
        relations: {},
      });
      assert.equal(
        made.outcome,
        'succeeded',
        `${story}: ${JSON.stringify(made)}`,
      );
      saved.push({ entity, id, values });
    }
    // An old one is edited; where it lacks a must it is told which.
    const old = saved.find(({ entity }) =>
      types.some(({ entityId }) => entityId === entity),
    );
    if (old) {
      const type = local(old.entity).replace(/^custom_/u, '');
      const name = `${NS}:field.custom_${type}_name`;
      const edited = await real.edit(old.id, { name: 'edited' }, type);
      if (edited === 'saved') old.values[name] = 'edited';
      else assert.match(edited, /must be filled in now|is too long/u, story);
    }
  }
  return { live: beside.chain.length, endings };
}
