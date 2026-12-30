// Minimal ZIP: stored entries only (method 0), fixed DOS timestamp, so the
// same inputs give the same bytes. The reader accepts what the writer makes.
//
// RB-2a (REPORT-BUILDER design read, amendment 1): every caller passes its own
// entry-name rule. The signature receipt bundle keeps its flat-name rule in
// `postgres-provider/src/stored-zip.ts`; the XLSX writer passes a rule that
// admits the `[Content_Types].xml` and `_rels/` parts. Neither widens the other.
import { crc32 } from 'node:zlib';
const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const DOS_TIME = 0; // 00:00:00
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
const MAX_ENTRIES = 64;
export function writeStoredZipEntries(entries, nameRule) {
    const parts = [];
    const central = [];
    let offset = 0;
    const names = new Set();
    for (const { name, data } of entries) {
        if (!nameRule.test(name) || names.has(name))
            throw new Error('ZIP entry name.');
        names.add(name);
        const nameBytes = Buffer.from(name, 'ascii');
        const crc = crc32(data);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(LOCAL, 0);
        local.writeUInt16LE(20, 4); // version needed
        local.writeUInt16LE(0, 6); // flags
        local.writeUInt16LE(0, 8); // stored
        local.writeUInt16LE(DOS_TIME, 10);
        local.writeUInt16LE(DOS_DATE, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBytes.length, 26);
        local.writeUInt16LE(0, 28);
        const header = Buffer.alloc(46);
        header.writeUInt32LE(CENTRAL, 0);
        header.writeUInt16LE(20, 4); // version made by
        header.writeUInt16LE(20, 6);
        header.writeUInt16LE(0, 8);
        header.writeUInt16LE(0, 10);
        header.writeUInt16LE(DOS_TIME, 12);
        header.writeUInt16LE(DOS_DATE, 14);
        header.writeUInt32LE(crc, 16);
        header.writeUInt32LE(data.length, 20);
        header.writeUInt32LE(data.length, 24);
        header.writeUInt16LE(nameBytes.length, 28);
        header.writeUInt32LE(offset, 42);
        central.push(header, nameBytes);
        parts.push(local, nameBytes, data);
        offset += local.length + nameBytes.length + data.length;
    }
    const centralBytes = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(END, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralBytes.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...parts, centralBytes, end]);
}
export function readStoredZipEntries(zip, nameRule) {
    const bad = () => new Error('Not a stored ZIP written by this tool.');
    if (zip.length < 22)
        throw bad();
    const endAt = zip.length - 22;
    if (zip.readUInt32LE(endAt) !== END || zip.readUInt16LE(endAt + 20) !== 0)
        throw bad();
    const count = zip.readUInt16LE(endAt + 10);
    const size = zip.readUInt32LE(endAt + 12);
    let at = zip.readUInt32LE(endAt + 16);
    if (count > MAX_ENTRIES || at + size !== endAt)
        throw bad();
    const entries = [];
    const names = new Set();
    for (let i = 0; i < count; i += 1) {
        if (at + 46 > endAt || zip.readUInt32LE(at) !== CENTRAL)
            throw bad();
        if (zip.readUInt16LE(at + 10) !== 0)
            throw bad();
        const crc = zip.readUInt32LE(at + 16);
        const length = zip.readUInt32LE(at + 24);
        const nameLength = zip.readUInt16LE(at + 28);
        const extra = zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
        const local = zip.readUInt32LE(at + 42);
        const name = zip.toString('ascii', at + 46, at + 46 + nameLength);
        at += 46 + nameLength + extra;
        if (!nameRule.test(name) || names.has(name))
            throw bad();
        names.add(name);
        if (local + 30 > endAt || zip.readUInt32LE(local) !== LOCAL)
            throw bad();
        if (zip.readUInt16LE(local + 8) !== 0)
            throw bad();
        const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
        if (start + length > endAt)
            throw bad();
        const data = Buffer.from(zip.subarray(start, start + length));
        if (crc32(data) !== crc)
            throw bad();
        entries.push({ name, data });
    }
    if (at !== endAt)
        throw bad();
    return entries;
}
