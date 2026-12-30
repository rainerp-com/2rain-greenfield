"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.documentPdfText = documentPdfText;
const node_zlib_1 = require("node:zlib");
// The renderer uses PDFKit's built-in WinAnsi fonts and writes its page streams
// uncompressed, so the platform's own PDFs never carry a banned name by chance.
// A Flate stream is still read, for a PDF that did not come from the renderer.
function documentPdfText(bytes) {
    const pdf = bytes.toString('latin1');
    return [...pdf.matchAll(/<<[^<>]*?\/Length (\d+)[^<>]*?>>\r?\nstream\r?\n/gu)]
        .flatMap((match) => {
        const start = match.index + match[0].length;
        const raw = bytes.subarray(start, start + Number(match[1]));
        const stream = (/\/Filter \/FlateDecode/u.test(match[0]) ? (0, node_zlib_1.inflateSync)(raw) : raw).toString('latin1');
        return [...stream.matchAll(/\[([^[\]]*)\]\s+TJ\b/gu)].map((text) => [...text[1].matchAll(/<([a-f0-9]+)>/giu)]
            .map((part) => Buffer.from(part[1], 'hex').toString('latin1'))
            .join(''));
    })
        .join('\n');
}
