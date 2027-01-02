import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { parentPort, workerData } from 'node:worker_threads';
import type * as QuickJS from 'quickjs-emscripten';
import type { DocumentPdfInput } from './document-pdf.js';

const data = workerData as {
  engine: string;
  pdfkit: string;
  input: DocumentPdfInput | null;
  /** The width and height of a label, in points. */
  sheet: readonly [number, number] | null;
  outputLimit: number;
};

const { newQuickJSWASMModule, newVariant, RELEASE_SYNC }: typeof QuickJS =
  await import(data.engine);
const pages = 1024;
const memory = new WebAssembly.Memory({ initial: pages, maximum: pages });
const isolate = await newQuickJSWASMModule(
  newVariant(RELEASE_SYNC, { wasmMemory: memory }),
);
if (isolate.getWasmMemory() !== memory)
  throw new Error('Wasm memory ceiling unavailable');
const runtime = isolate.newRuntime();
runtime.setMemoryLimit(48 * 1024 * 1024);
runtime.setMaxStackSize(512 * 1024);
const guest = runtime.newContext();
const pdfkit = await readFile(data.pdfkit, 'utf8');
const deadline = performance.now() + 4_000;
runtime.setInterruptHandler(() => performance.now() >= deadline);

const noNetworkProbe = `
  (() => {
    const attempts = [
      () => fetch('http://127.0.0.1/'),
      () => new WebSocket('ws://127.0.0.1/'),
      () => require('node:net'),
      () => process.getBuiltinModule('node:net'),
    ];
    return JSON.stringify(attempts.map((invoke) => {
      try { invoke(); return false; } catch (error) { return error instanceof ReferenceError; }
    }));
  })()
`;

try {
  // Provision neither host globals nor callbacks. These shims run within Wasm.
  const source = `
    const jobs = [];
    globalThis.setTimeout = (fn) => { jobs.push(fn); return fn; };
    globalThis.clearTimeout = (fn) => {
      const i = jobs.indexOf(fn);
      if (i >= 0) jobs.splice(i, 1);
    };
    globalThis.TextEncoder = class {
      encode(text) { return Uint8Array.from(unescape(encodeURIComponent(text)), c => c.charCodeAt(0)); }
    };
    globalThis.TextDecoder = class {
      decode(bytes) { return decodeURIComponent(escape(Array.from(bytes, c => String.fromCharCode(c)).join(''))); }
    };
    ${pdfkit}
    ${data.input === null ? noNetworkProbe : renderSource(data.input, data.outputLimit, data.sheet)}
  `;
  const result = guest.evalCode(source, 'document-pdf.js', { type: 'global' });
  if (result.error) {
    result.error.dispose();
    throw new Error('PDF guest refused');
  }
  try {
    const value = JSON.parse(guest.getString(result.value)) as unknown;
    if (data.input === null || value === 'full') {
      parentPort!.postMessage(value);
    } else {
      if (
        !Array.isArray(value) ||
        value.some((part) => typeof part !== 'string')
      )
        throw new Error('PDF guest result');
      const bytes = Buffer.concat(
        value.map((part: string) => Buffer.from(part, 'base64')),
      );
      if (!bytes.length || bytes.length > data.outputLimit)
        throw new Error('PDF byte limit');
      parentPort!.postMessage(bytes);
    }
  } finally {
    result.value.dispose();
  }
} finally {
  guest.dispose();
  runtime.dispose();
}

function renderSource(
  input: DocumentPdfInput,
  outputLimit: number,
  sheet: readonly [number, number] | null,
): string {
  return `
    (() => {
      let input = JSON.parse(${JSON.stringify(JSON.stringify(input))});
      const pdf = new PDFDocument({
        size: ${sheet ? JSON.stringify(sheet) : 'input.paper'}, margin: ${sheet ? '0' : '46'}, bufferPages: true, autoFirstPage: false,
        // Platform PDFs must pass the upload scan whatever their bytes are: compressed
        // streams can contain a banned name by chance, and a literal title would too.
        compress: false,
        info: { CreationDate: new Date(0), ModDate: new Date(0), Title: typeof input.name === 'string' ? input.name.split('/').join('-') : input.name },
      });
      const chunks = [];
      let bytes = 0;
      let ended = false;
      pdf.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > ${outputLimit}) throw new Error('PDF byte limit');
        chunks.push(chunk.toString('base64'));
      });
      pdf.on('end', () => { ended = true; });

      let y;
      let pages = 0;
      pdf.on('pageAdded', () => {
        if (++pages > ${sheet ? '50' : String(20 * (input.papers?.length ?? 1))}) throw new Error('PDF page limit');
      });
      function page() {
        pdf.addPage({ size: input.paper, margin: 46 });
        y = 46;
      }
      // SCAN-1: a code. Its places are whole steps, and one step is drawn \`step\`
      // points wide; under a quarter of a millimetre no scanner reads it.
      const smallest = 0.7;
      class Full extends Error {}
      function code(block, left, top, step, tall) {
        if (step < smallest) throw new Full();
        pdf.save();
        pdf.translate(left, top).scale(step, block.draw === 'qr' ? step : 1);
        for (const [x, y, wide] of block.dark) pdf.rect(x, y, wide, block.draw === 'qr' ? 1 : tall);
        pdf.fill('#000000');
        pdf.restore();
      }
      // One label: the QR code on the left, the words beside it, bars below.
      // The words are made smaller until they fit, never cut.
      function label(blocks) {
        pdf.addPage();
        const edge = 5;
        const wide = pdf.page.width - 2 * edge;
        let high = pdf.page.height - 2 * edge;
        const qr = blocks.find((block) => block.kind === 'code' && block.draw === 'qr');
        const bars = blocks.find((block) => block.kind === 'code' && block.draw === 'bars');
        const words = blocks.filter((block) => block.kind !== 'code');
        const said = (qr || bars) ? 8 : 0;
        if (bars) {
          const tall = Math.min(72, Math.max(16, high * 0.32));
          const step = Math.min(2, wide / bars.wide);
          const top = edge + high - tall - said;
          code(bars, edge + (wide - bars.wide * step) / 2, top, step, tall);
          font(6, false, '#000000');
          pdf.text(bars.text, edge, top + tall + 2, { width: wide, align: 'center', lineBreak: false });
          high -= tall + said + 4;
        }
        let left = edge;
        if (qr) {
          const under = bars ? 0 : said;
          const side = Math.min(high - under, words.length ? wide * 0.5 : wide);
          code(qr, left, edge, side / qr.wide, 0);
          if (under) {
            font(6, false, '#000000');
            if (pdf.widthOfString(qr.text) > side) font(4, false, '#000000');
            if (pdf.widthOfString(qr.text) > wide) throw new Full();
            pdf.text(qr.text, left, edge + side + 1, { lineBreak: false });
          }
          left += side + 2;
        }
        const room = edge + wide - left;
        const heightAt = (size) => words.reduce((sum, block) => {
          font(block.kind === 'heading' ? size + 1 : size, block.kind === 'heading', input.ink);
          return sum + pdf.heightOfString(block.text, { width: room }) + 1;
        }, 0);
        const widest = (size) => Math.max(0, ...words.flatMap((block) => {
          font(block.kind === 'heading' ? size + 1 : size, block.kind === 'heading', input.ink);
          return block.text.split(/[ \\n]+/).map((word) => pdf.widthOfString(word));
        }));
        let size = Math.min(14, Math.max(8, pdf.page.height / 9));
        while (heightAt(size) > high || widest(size) > room) {
          size -= 0.5;
          if (size < 5) throw new Full();
        }
        let at = edge;
        for (const block of words) {
          const heavy = block.kind === 'heading';
          font(heavy ? size + 1 : size, heavy, input.ink);
          pdf.text(block.text, left, at, { width: room });
          at += pdf.heightOfString(block.text, { width: room }) + 1;
        }
      }
      const finish = () => {
        pdf.end();
        for (let count = 0; jobs.length; count++) {
          if (count >= 8192) throw new Error('PDF job limit');
          jobs.shift()();
        }
        if (!ended) throw new Error('PDF stream did not complete');
        return JSON.stringify(chunks);
      };
      if (input.labels) {
        try {
          input.labels.forEach(label);
        } catch (error) {
          if (error instanceof Full) return JSON.stringify('full');
          throw error;
        }
        return finish();
      }
      let width;
      let bottom;
      function font(size, bold, color) {
        pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
      }
      function text(value, size, bold, color) {
        font(size, bold, color);
        const height = pdf.heightOfString(value, { width });
        if (height > bottom - 46) throw new Error('Text exceeds a full page');
        if (y + height > bottom) page();
        pdf.text(value, 46, y, { width });
        y += height + 8;
      }
      function table(block) {
        const gap = 8;
        const column = (width - gap * (block.columns.length - 1)) / block.columns.length;
        function height(values) {
          return Math.max(...values.map((value) => pdf.heightOfString(value, { width: column })));
        }
        // Body cells in one table have one font, size and column width.
        // Ask the renderer once per recurring value. Bound the cache per
        // table and never reuse a measurement for the bold headings.
        const measured = new Map();
        function bodyHeight(value) {
          const known = measured.get(value);
          if (known !== undefined) return known;
          const tall = pdf.heightOfString(value, { width: column });
          if (measured.size < 256) measured.set(value, tall);
          return tall;
        }
        function cells(values, height, bold) {
          font(10, bold, bold ? input.accent : input.ink);
          values.forEach((value, index) => {
            // One measured line of ordinary text needs no second wrap.
            // Draw all other cells with the original line breaker.
            const one = !bold && measured.has(value) &&
              measured.get(value) < pdf.currentLineHeight(true) + 0.001 &&
              /^[ -~]+$/.test(value);
            pdf.text(value, 46 + index * (column + gap), y, one ? { lineBreak: false } : { width: column });
          });
          y += height + 6;
        }
        font(10, true, input.accent);
        const headerHeight = height(block.columns);
        if (y + headerHeight + 42 > bottom) page();
        text(block.title, 13, true, input.accent);
        cells(block.columns, headerHeight, true);
        if (block.under || block.total) return grouped(block);
        for (const row of block.rows) {
          font(10, false, input.ink);
          const rowHeight = Math.max(...row.map(bodyHeight));
          if (rowHeight + headerHeight + 12 > bottom - 46) throw new Error('Table row exceeds a page');
          if (y + rowHeight > bottom) {
            page();
            cells(block.columns, headerHeight, true);
          }
          cells(row, rowHeight, false);
        }
      }
      // Rows with their own rows under them, and a sum in the last row. On a new
      // page each row stands under the headings of its own table.
      function grouped(block) {
        const gap = 8;
        function measure(values, left, size, heavy) {
          const column = (width - left - gap * (values.length - 1)) / values.length;
          font(size, heavy, input.ink);
          return { column, tall: Math.max(...values.map((value) => pdf.heightOfString(value, { width: column }))) };
        }
        function put(values, left, size, heavy, color) {
          const { column, tall } = measure(values, left, size, heavy);
          font(size, heavy, color);
          values.forEach((value, index) => {
            pdf.text(value, 46 + left + index * (column + gap), y, { width: column });
          });
          y += tall + 6;
        }
        const outer = () => put(block.columns, 0, 10, true, input.accent);
        const inner = () => put(block.under.columns, 14, 9, true, input.accent);
        const outerTall = measure(block.columns, 0, 10, true).tall + 6;
        const innerTall = block.under ? measure(block.under.columns, 14, 9, true).tall + 6 : 0;
        // \`keep\` is what must stand on the same page below the row.
        function row(values, left, size, heavy, color, keep, headings) {
          const { tall } = measure(values, left, size, heavy);
          const above = headings === outer ? outerTall : innerTall;
          if (above + tall + 6 + keep > bottom - 46) throw new Error('Table row exceeds a page');
          if (y + tall + keep > bottom) {
            page();
            headings();
          }
          put(values, left, size, heavy, color);
        }
        block.rows.forEach((values, index) => {
          const under = block.under ? block.under.rows[index] : [];
          const first = under.length ? innerTall + measure(under[0], 14, 9, false).tall + 12 : 0;
          row(values, 0, 10, Boolean(block.under), input.ink, first, outer);
          if (!under.length) return;
          inner();
          for (const line of under) row(line, 14, 9, false, input.ink, 0, inner);
          y += 4;
        });
        if (block.total) row(block.total, 0, 10, true, input.accent, 0, outer);
      }
      // Of each paper: its first page, the one after its last, and itself.
      const sheets = [];
      for (const one of input.papers ?? [input]) {
        input = one;
        const first = pages;
        page();
        width = pdf.page.width - 92;
        bottom = pdf.page.height - 60;
        if (input.logoDataUri) {
          pdf.image(input.logoDataUri, 46, y, { fit: [140, 48] });
          y += 54;
        }
        text(input.name, 20, true, input.ink);
        if (input.identity) text(input.identity, 12, true, input.accent);
      for (const block of input.blocks) {
        if (block.kind === 'table') table(block);
        else if (block.kind === 'code') {
          const step = Math.min(block.draw === 'qr' ? 2.4 : 1.4, (block.draw === 'qr' ? 130 : width) / block.wide);
          const tall = block.draw === 'qr' ? block.wide * step : 40;
          if (step < smallest) return JSON.stringify('full');
          if (y + tall + 14 > bottom) page();
          code(block, 46, y, step, tall);
          y += tall + 2;
          text(block.text, 8, false, '#000000');
        }
        else if (block.kind === 'heading') text(block.text, 14, true, input.accent);
        else text(block.text, 11, false, input.ink);
      }
        sheets.push([first, pages, input]);
      }
      for (const [first, after, one] of sheets) {
        if (!one.pageNumbers) continue;
        for (let index = first; index < after; index++) {
          pdf.switchToPage(index);
          font(9, false, one.ink);
          pdf.text(String(index + 1 - first) + ' / ' + String(after - first), 46, pdf.page.height - 58,
            { width, align: 'right', lineBreak: false });
        }
      }
      return finish();
    })()
  `;
}
