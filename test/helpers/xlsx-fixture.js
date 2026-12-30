"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.zip = zip;
exports.xlsx = xlsx;
exports.sheetData = sheetData;
// FILL-FROM-FILE s2a: builds small XLSX (and other ZIP) files at test time, so
// no binary fixture is committed and every test states the cells it reads.
const node_zlib_1 = require("node:zlib");
/** A ZIP package of exactly these parts, in order. */
function zip(parts) {
    const locals = [];
    const central = [];
    let offset = 0;
    for (const part of parts) {
        const raw = Buffer.isBuffer(part.data)
            ? part.data
            : Buffer.from(part.data, 'utf8');
        const body = part.stored ? raw : (0, node_zlib_1.deflateRawSync)(raw);
        const name = Buffer.from(part.name, 'utf8');
        const size = part.declaredSize ?? raw.length;
        const flags = part.encrypted ? 1 : 0;
        const method = part.stored ? 0 : 8;
        const crc = (0, node_zlib_1.crc32)(raw);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(flags, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(body.length, 18);
        local.writeUInt32LE(size, 22);
        local.writeUInt16LE(name.length, 26);
        const entry = Buffer.alloc(46);
        entry.writeUInt32LE(0x02014b50, 0);
        entry.writeUInt16LE(20, 4);
        entry.writeUInt16LE(20, 6);
        entry.writeUInt16LE(flags, 8);
        entry.writeUInt16LE(method, 10);
        entry.writeUInt32LE(crc, 16);
        entry.writeUInt32LE(body.length, 20);
        entry.writeUInt32LE(size, 24);
        entry.writeUInt16LE(name.length, 28);
        entry.writeUInt32LE(offset, 42);
        locals.push(local, name, body);
        central.push(entry, name);
        offset += local.length + name.length + body.length;
    }
    const directory = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(parts.length, 8);
    end.writeUInt16LE(parts.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
}
const escape = (text) => text
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
/** A minimal, valid XLSX workbook. */
function xlsx(spec) {
    const workbookType = spec.workbookType ??
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';
    const sheetTypes = spec.sheets
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${String(i + 1)}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
        .join('');
    const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${workbookType}"/>${sheetTypes}</Types>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const workbook = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${spec.date1904 ? '<workbookPr date1904="1"/>' : '<workbookPr/>'}<sheets>${spec.sheets
        .map((sheet, i) => `<sheet name="${escape(sheet.name)}" sheetId="${String(i + 1)}"${sheet.state ? ` state="${sheet.state}"` : ''} r:id="rIdS${String(i + 1)}"/>`)
        .join('')}</sheets></workbook>`;
    const workbookRels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${spec.sheets
        .map((_, i) => `<Relationship Id="rIdS${String(i + 1)}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${String(i + 1)}.xml"/>`)
        .join('')}<Relationship Id="rIdT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rIdY" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const strings = `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${(spec.strings ?? [])
        .map((s) => `<si><t xml:space="preserve">${escape(s)}</t></si>`)
        .join('')}</sst>`;
    const styles = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts>${(spec.numFmts ?? [])
        .map((f) => `<numFmt numFmtId="${String(f.id)}" formatCode="${escape(f.code).replace(/"/gu, '&quot;')}"/>`)
        .join('')}</numFmts><cellXfs>${(spec.cellXfs ?? [0])
        .map((id) => `<xf numFmtId="${String(id)}"/>`)
        .join('')}</cellXfs></styleSheet>`;
    return zip([
        { name: '[Content_Types].xml', data: types },
        { name: '_rels/.rels', data: rootRels },
        { name: 'xl/workbook.xml', data: workbook },
        { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
        { name: 'xl/sharedStrings.xml', data: strings },
        { name: 'xl/styles.xml', data: styles },
        ...spec.sheets.map((sheet, i) => ({
            name: `xl/worksheets/sheet${String(i + 1)}.xml`,
            data: `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${sheet.xml}</worksheet>`,
        })),
        ...(spec.extra ?? []),
    ]);
}
/** <sheetData> from rows of [ref, cell XML attributes and body]. */
function sheetData(rows) {
    return `<sheetData>${rows
        .map((row) => `<row r="${String(row.r)}"${row.hidden ? ' hidden="1"' : ''}>${row.cells.join('')}</row>`)
        .join('')}</sheetData>`;
}
