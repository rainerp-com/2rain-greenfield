"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.textPdf = textPdf;
/** A classic one-revision PDF, one line of text on each page. */
function textPdf(pages) {
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        `<< /Type /Pages /Count ${String(pages.length)} /Kids [${pages.map((_, i) => `${String(i * 2 + 4)} 0 R`).join(' ')}] >>`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    pages.forEach((text, i) => {
        const content = `BT /F1 12 Tf 20 100 Td (${text.replace(/[()\\]/gu, '\\$&')}) Tj ET`;
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${String(i * 2 + 5)} 0 R >>`, `<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`);
    });
    let source = '%PDF-1.4\n';
    const offsets = ['0000000000 65535 f '];
    objects.forEach((object, i) => {
        offsets.push(`${String(source.length).padStart(10, '0')} 00000 n `);
        source += `${String(i + 1)} 0 obj\n${object}\nendobj\n`;
    });
    return Buffer.from(`${source}xref\n0 ${String(offsets.length)}\n${offsets.join('\n')}\ntrailer\n<< /Size ${String(offsets.length)} /Root 1 0 R >>\nstartxref\n${String(source.length)}\n%%EOF\n`, 'latin1');
}
