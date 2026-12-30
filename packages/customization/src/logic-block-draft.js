import { AuthoredLogicBlockSchema, CalculationDefinitionSchema, QueryDefinitionSchema, LOGIC_BLOCK_SCALAR_TYPES, } from '../../canonical-model/src/logic-block.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
function portLines(ports, indent = '') {
    return ports.flatMap((port) => [
        `${indent}${port.key} | ${port.type}${'optional' in port && port.optional ? '?' : ''} | ${port.label}`,
        ...(port.type === 'rows' ? portLines(port.columns, '  ') : []),
    ]);
}
export function logicBlockForm(block) {
    return {
        id: block.logicBlockId,
        label: block.label,
        description: block.description,
        inputs: portLines(block.inputs).join('\n'),
        outputs: portLines(block.outputs).join('\n'),
        body: block.body,
        examples: block.examples
            .map(({ label, input, output }) => `${label} | ${canonicalize(input)} | ${canonicalize(output)}`)
            .join('\n'),
        uses: block.uses ? JSON.stringify(block.uses, null, 2) : '',
        draws: block.draws ? JSON.stringify(block.draws, null, 2) : '',
        looksUp: block.looksUp ? JSON.stringify(block.looksUp, null, 2) : '',
    };
}
function parsePorts(text, side) {
    const ports = [];
    for (const [index, raw] of text.split(/\r?\n/u).entries()) {
        if (!raw.trim())
            continue;
        const parts = raw.split('|').map((part) => part.trim());
        const [key, written, label] = parts;
        // SANDBOXED-LOGIC-2 (owner ruling 1): `integer?` is an optional input,
        // null when its field is empty.
        const optional = written?.endsWith('?') ?? false;
        const type = optional ? written.slice(0, -1) : written;
        if (parts.length !== 3 || !key || !type || !label)
            throw new Error(`${side} line ${String(index + 1)}: write key | type | Label.`);
        const column = /^\s/u.test(raw);
        if (column) {
            const parent = ports.at(-1);
            if (parent?.type !== 'rows' || type === 'rows')
                throw new Error(`${side} line ${String(index + 1)}: an indented column belongs under a rows line.`);
            parent.columns.push({
                key,
                label,
                type: type,
                ...(optional ? { optional: true } : {}),
            });
        }
        else if (type === 'rows') {
            ports.push({ key, label, type: 'rows', columns: [] });
        }
        else if (type === 'picture' && side === 'Outputs') {
            ports.push({ key, label, type });
        }
        else if (LOGIC_BLOCK_SCALAR_TYPES.includes(type)) {
            ports.push({
                key,
                label,
                type: type,
                ...(optional ? { optional: true } : {}),
            });
        }
        else {
            throw new Error(`${side} line ${String(index + 1)}: the type is one of ${LOGIC_BLOCK_SCALAR_TYPES.join(', ')} or rows.`);
        }
    }
    return ports;
}
function parseExamples(text) {
    return text
        .split(/\r?\n/u)
        .filter((line) => line.trim())
        .map((line, index) => {
        const bar = line.indexOf('|');
        const label = line.slice(0, bar).trim();
        const rest = line.slice(bar + 1);
        for (let at = rest.indexOf('|'); at >= 0; at = rest.indexOf('|', at + 1)) {
            try {
                const input = JSON.parse(rest.slice(0, at));
                const output = JSON.parse(rest.slice(at + 1));
                if (bar > 0)
                    return { label, input, output };
            }
            catch {
                // Try the next bar: a text value may contain one.
            }
        }
        throw new Error(`Example ${String(index + 1)}: write Label | {inputs} | {expected outputs}.`);
    });
}
function parseJson(text, name, problem) {
    if (!text.trim())
        return {};
    try {
        return { [name]: JSON.parse(text) };
    }
    catch {
        throw new Error(problem);
    }
}
/** The member, or a sentence the form shows the owner. */
export function logicBlockFromForm(form) {
    try {
        const lookUp = parseJson(form.looksUp ?? '', 'looksUp', 'What it looks up: write one JSON object.');
        const view = parseJson(form.draws ?? '', 'draws', 'The view it draws: write it as JSON.');
        const parsed = ('looksUp' in lookUp
            ? QueryDefinitionSchema
            : 'draws' in view
                ? AuthoredLogicBlockSchema
                : CalculationDefinitionSchema).safeParse({
            logicBlockId: (form.id ?? '').trim(),
            label: form.label ?? '',
            description: form.description ?? '',
            inputs: parsePorts(form.inputs ?? '', 'Inputs'),
            outputs: parsePorts(form.outputs ?? '', 'Outputs'),
            body: form.body ?? '',
            examples: parseExamples(form.examples ?? ''),
            ...parseJson(form.uses ?? '', 'uses', 'Where it is used: write a JSON list of uses.'),
            ...view,
            ...lookUp,
        });
        if (!parsed.success)
            return parsed.error.issues
                .slice(0, 3)
                .map((issue) => `${issue.path.join(' ') || 'The calculation'}: ${issue.message}`)
                .join(' ');
        return { kind: 'saveLogicBlock', block: parsed.data };
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}
