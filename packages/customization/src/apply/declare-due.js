import { dueAgainProblem, nameLocal, } from '../../../canonical-model/src/due-again.js';
import { isTenantId, list, localOf, refusal, } from './shared.js';
/**
 * SERVICE-DUE-1: one `dueRules` entry, changed or taken off by its name. No
 * permission, action, stored value or schedule is written. What is missing is
 * said here in the form's words; what does not hold together is said by the
 * canonical binder, which the compiler calls too.
 */
export function applyDue(authored, patch) {
    const fail = (sentence) => refusal('CUSTOMIZE_DUE_INVALID', sentence);
    const entity = list(authored, 'entities').find((row) => row.entityId === patch.entity && row.lifecycle !== 'retired');
    if (!entity || !isTenantId(patch.entity))
        return fail('Choose a record type you built.');
    const id = `${patch.entity.split(':')[0]}:due.${localOf(patch.entity)}_${nameLocal(patch.label)}`;
    const rules = (authored.dueRules ?? []);
    const known = rules.findIndex((rule) => rule.id === id);
    if (patch.remove) {
        if (known < 0)
            return fail(`${String(entity.label)} has nothing due called “${patch.label}”.`);
        rules.splice(known, 1);
        if (rules.length === 0)
            delete authored.dueRules;
        return null;
    }
    const timed = patch.every !== undefined ||
        patch.everyField !== undefined ||
        patch.unit !== undefined;
    const used = patch.meter !== undefined ||
        patch.useAmount !== undefined ||
        patch.useField !== undefined;
    if (!timed && !used)
        return fail('Say after how many days or months, or after how much use, it is due again.');
    if (timed) {
        if ((patch.every === undefined) === (patch.everyField === undefined))
            return fail('Give the days or months as a number or choose the field that holds it, one of the two.');
        if (patch.every !== undefined && Number(patch.every) < 1)
            return fail('It is due again after at least one day or month.');
        if (patch.unit === undefined)
            return fail('Choose days or months.');
        if (patch.soonDays !== undefined && Number(patch.soonDays) > 3650)
            return fail('Due soon starts at most 3650 days before.');
    }
    if (used) {
        if (patch.meter === undefined)
            return fail('Choose the meter the use is counted on.');
        if ((patch.useAmount === undefined) === (patch.useField === undefined))
            return fail('Give the amount of use as a number or choose the field that holds it, one of the two.');
        if (patch.useAmount !== undefined && Number(patch.useAmount) <= 0)
            return fail('The amount of use is more than zero.');
    }
    if (patch.startReading !== undefined && patch.startDay === undefined)
        return fail('Choose the date that goes with the reading when last done.');
    if (!patch.doneStates?.length || patch.doneDay === undefined)
        return fail('Choose the stages that mean it is done, and the date it was done.');
    const rule = {
        id,
        entityId: patch.entity,
        label: patch.label,
        ...(patch.about === undefined ? {} : { aboutRelationId: patch.about }),
        ...(timed
            ? {
                time: {
                    unit: patch.unit,
                    ...(patch.every === undefined
                        ? { countFieldId: patch.everyField }
                        : { count: Number(patch.every) }),
                    soonDays: Number(patch.soonDays ?? '0'),
                },
            }
            : {}),
        ...(used
            ? {
                use: {
                    meter: patch.meter,
                    ...(patch.useAmount === undefined
                        ? { amountFieldId: patch.useField }
                        : { amount: patch.useAmount }),
                    soon: patch.useSoon ?? '0',
                },
            }
            : {}),
        ...(patch.startDay === undefined
            ? {}
            : {
                start: {
                    dayFieldId: patch.startDay,
                    ...(patch.startReading === undefined
                        ? {}
                        : { readingFieldId: patch.startReading }),
                },
            }),
        done: {
            relationId: patch.followUp,
            stateIds: [...patch.doneStates],
            dayFieldId: patch.doneDay,
        },
    };
    if (known < 0)
        rules.push(rule);
    else
        rules[known] = rule;
    authored.dueRules = rules;
    const problem = dueAgainProblem(authored);
    return problem && fail(problem.message);
}
