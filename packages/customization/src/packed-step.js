import { deserialize, serialize } from 'node:v8';
import { promisify } from 'node:util';
import { constants, inflateRaw, deflateRaw } from 'node:zlib';
const deflate = promisify(deflateRaw);
const inflate = promisify(inflateRaw);
/**
 * APP-SIZE-1, cure 2: a compiled step as bytes. A step of a large design is
 * tens of megabytes of text that says the same things again and again, and
 * packs about fifteen times smaller. Its release's base64 is packed as the
 * bytes it stands for. Packing and unpacking run beside the main thread.
 */
export async function packStep(step) {
    return deflate(serialize(mapBase64(step, toBytes)), {
        level: constants.Z_BEST_SPEED,
    });
}
export async function unpackStep(packed) {
    return mapBase64(deserialize(await inflate(packed)), toText);
}
/** Every key in its own place, so that the step reads the same in every way. */
function mapBase64(step, map) {
    const keyed = (value) => Object.fromEntries(Object.entries(value).map(([key, entry]) => [
        key,
        key.endsWith('Base64') ? map(entry) : entry,
    ]));
    const { artifacts } = step.release;
    return {
        ...step,
        release: {
            ...keyed(step.release),
            ...(Array.isArray(artifacts) && {
                artifacts: artifacts.map((artifact) => keyed(artifact)),
            }),
        },
    };
}
function toBytes(value) {
    if (typeof value !== 'string')
        return value;
    const bytes = Buffer.from(value, 'base64');
    // Only what comes back as the same text is packed as bytes.
    return bytes.toString('base64') === value ? new Uint8Array(bytes) : value;
}
const toText = (value) => value instanceof Uint8Array
    ? Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64')
    : value;
