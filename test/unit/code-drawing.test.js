"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SCAN-1: a drawn code says exactly the text it was made of. The numbers of the
 * standards are compared with their published examples; every drawing is read
 * back here by a reader of its own that shares nothing with the drawing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const code_drawing_js_1 = require("../../packages/canonical-model/src/code-drawing.js");
const paper_code_js_1 = require("../../packages/postgres-provider/src/paper-code.js");
(0, node_test_1.default)('the check bytes and the check bits are those of the standard', () => {
    // "HELLO WORLD", version 1, level M: the example every text on QR codes has.
    strict_1.default.deepEqual((0, code_drawing_js_1.qrCheckBytes)([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
    strict_1.default.deepEqual(Array.from({ length: 8 }, (_, mask) => (0, code_drawing_js_1.qrFormatBits)(mask).toString(2).padStart(15, '0')), [
        '101010000010010',
        '101000100100101',
        '101111001111100',
        '101101101001011',
        '100010111111001',
        '100000011001110',
        '100111110010111',
        '100101010100000',
    ]);
    strict_1.default.equal((0, code_drawing_js_1.qrVersionBits)(7).toString(2).padStart(18, '0'), '000111110010010100');
    strict_1.default.equal((0, code_drawing_js_1.qrVersionBits)(10).toString(2).padStart(18, '0'), '001010010011010011');
});
/** Reads a QR code of level M in bytes, or fails; no error is corrected: every
 * check must hold as it stands. */
function readQr(squares) {
    const size = squares.length;
    const version = (size - 17) / 4;
    const dark = (row, column) => squares[row][column];
    // The large corners, ring by ring.
    for (const [top, left] of [
        [0, 0],
        [0, size - 7],
        [size - 7, 0],
    ])
        for (let r = 0; r < 7; r++)
            for (let c = 0; c < 7; c++) {
                const edge = r === 0 || c === 0 || r === 6 || c === 6;
                const heart = r > 1 && r < 5 && c > 1 && c < 5;
                strict_1.default.equal(dark(top + r, left + c), edge || heart);
            }
    // The format, from beside the first corner and again from the two others.
    let near = '';
    for (let c = 0; c < 9; c++)
        if (c !== 6)
            near += dark(8, c) ? '1' : '0';
    for (let r = 7; r >= 0; r--)
        if (r !== 6)
            near += dark(r, 8) ? '1' : '0';
    let far = '';
    for (let r = size - 1; r >= size - 7; r--)
        far += dark(r, 8) ? '1' : '0';
    for (let c = size - 8; c < size; c++)
        far += dark(8, c) ? '1' : '0';
    strict_1.default.equal(near, far);
    strict_1.default.ok(dark(size - 8, 8), 'the square that is always dark');
    const format = Number.parseInt(near, 2) ^ 0b101010000010010;
    strict_1.default.equal(format >> 13, 0, 'level M');
    const mask = (format >> 10) & 7;
    const middles = [
        [],
        [],
        [6, 18],
        [6, 22],
        [6, 26],
        [6, 30],
        [6, 34],
        [6, 22, 38],
        [6, 24, 42],
        [6, 26, 46],
        [6, 28, 50],
    ][version];
    const own = (r, c) => {
        if (r === 6 || c === 6)
            return true;
        if (r < 9 && (c < 9 || c >= size - 8))
            return true;
        if (r >= size - 8 && c < 9)
            return true;
        if (version >= 7 && r < 6 && c >= size - 11)
            return true;
        if (version >= 7 && c < 6 && r >= size - 11)
            return true;
        return middles.some((y) => middles.some((x) => Math.abs(r - y) <= 2 &&
            Math.abs(c - x) <= 2 &&
            !(y < 9 && x < 9) &&
            !(y < 9 && x > size - 10) &&
            !(y > size - 10 && x < 9)));
    };
    const flips = (i, j) => [
        (i + j) % 2,
        i % 2,
        j % 3,
        (i + j) % 3,
        (Math.floor(i / 2) + Math.floor(j / 3)) % 2,
        ((i * j) % 2) + ((i * j) % 3),
        (((i * j) % 2) + ((i * j) % 3)) % 2,
        (((i + j) % 2) + ((i * j) % 3)) % 2,
    ][mask] === 0;
    const columns = Array.from({ length: size }, (_, c) => size - 1 - c).filter((c) => c !== 6);
    let bits = '';
    for (let pair = 0; pair < columns.length; pair += 2)
        for (let step = 0; step < size; step++) {
            const r = (pair / 2) % 2 ? step : size - 1 - step;
            for (const c of [columns[pair], columns[pair + 1]])
                if (!own(r, c))
                    bits += dark(r, c) !== flips(r, c) ? '1' : '0';
        }
    const words = bits.match(/.{8}/gu).map((byte) => Number.parseInt(byte, 2));
    // [check bytes, the data bytes of each block]
    const [check, lengths] = [
        [0, []],
        [10, [16]],
        [16, [28]],
        [26, [44]],
        [18, [32, 32]],
        [24, [43, 43]],
        [16, [27, 27, 27, 27]],
        [18, [31, 31, 31, 31]],
        [22, [38, 38, 39, 39]],
        [22, [36, 36, 36, 37, 37]],
        [26, [43, 43, 43, 43, 44]],
    ][version];
    const parts = lengths.map(() => []);
    let at = 0;
    for (let n = 0; n < Math.max(...lengths); n++)
        lengths.forEach((length, block) => {
            if (n < length)
                parts[block].push(words[at++]);
        });
    const data = parts.map((part) => [...part]);
    for (let n = 0; n < check; n++)
        for (const part of parts)
            part.push(words[at++]);
    // A block is whole when it is nought at every power the check stands on.
    const multiply = (a, b) => {
        let product = 0;
        for (let x = a, y = b; y; y >>= 1, x = x << 1 > 255 ? (x << 1) ^ 285 : x << 1)
            if (y & 1)
                product ^= x;
        return product;
    };
    for (const part of parts)
        for (let power = 0, root = 1; power < check; power++) {
            strict_1.default.equal(part.reduce((sum, word) => multiply(sum, root) ^ word, 0), 0, `version ${String(version)}, power ${String(power)}`);
            root = multiply(root, 2);
        }
    const said = data
        .flat()
        .map((word) => word.toString(2).padStart(8, '0'))
        .join('');
    strict_1.default.equal(said.slice(0, 4), '0100', 'bytes');
    const long = version >= 10 ? 16 : 8;
    const count = Number.parseInt(said.slice(4, 4 + long), 2);
    return new TextDecoder().decode(Uint8Array.from({ length: count }, (_, n) => Number.parseInt(said.slice(4 + long + n * 8, 12 + long + n * 8), 2)));
}
(0, node_test_1.default)('a QR code reads as its text, at every size it can have', () => {
    const sizes = new Set();
    for (let length = 1; length <= 213; length++) {
        const text = Array.from({ length }, (_, n) => String.fromCharCode(33 + ((n * 7 + length) % 90))).join('');
        const drawn = (0, code_drawing_js_1.qrSquares)(text);
        sizes.add((drawn.length - 17) / 4);
        strict_1.default.equal(readQr(drawn), text);
    }
    strict_1.default.deepEqual([...sizes], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const text of ['KT-100', '5901234123457', 'Krähe n° 7', '釜-12'])
        strict_1.default.equal(readQr((0, code_drawing_js_1.qrSquares)(text)), text);
    strict_1.default.equal((0, code_drawing_js_1.qrSquares)('x'.repeat(214)), null);
});
(0, node_test_1.default)('a label for a phone says our address and the code, however it is written', () => {
    for (const code of ['KT-100', 'Krähe n° 7', 'A&B=1 #2/3%']) {
        const says = (0, paper_code_js_1.codeAddress)('https://tea.example', code);
        const { text, dark, wide } = (0, paper_code_js_1.drawnCode)('qr', code, says);
        // Beside it stands the code alone.
        strict_1.default.equal(text, code);
        const side = wide - 2 * code_drawing_js_1.QR_BORDER;
        const squares = Array.from({ length: side }, () => Array.from({ length: side }, () => false));
        for (const [left, top, run] of dark)
            squares[top - code_drawing_js_1.QR_BORDER].fill(true, left - code_drawing_js_1.QR_BORDER, left - code_drawing_js_1.QR_BORDER + run);
        const read = new URL(readQr(squares));
        strict_1.default.equal(read.origin, 'https://tea.example');
        strict_1.default.equal(read.searchParams.get('code'), code);
        strict_1.default.equal([...read.searchParams].length, 1);
    }
});
/** Reads bars by their widths, with the check. */
function readBars(text) {
    const { bars, width } = (0, code_drawing_js_1.code128Bars)(text);
    const signs = (0, code_drawing_js_1.code128Signs)(text);
    // Each sign is eleven wide and the stop thirteen, and no bar touches another.
    strict_1.default.equal(width, signs.length * 11 + 13);
    bars.forEach(({ at, wide }, index) => {
        strict_1.default.ok(wide >= 1 && wide <= 4);
        if (index)
            strict_1.default.ok(at > bars[index - 1].at + bars[index - 1].wide);
    });
    strict_1.default.equal(bars.at(-1).at + bars.at(-1).wide, width);
    const check = signs.at(-1);
    const rest = signs.slice(0, -1);
    strict_1.default.equal(rest.reduce((sum, sign, place) => sum + sign * (place || 1), 0) % 103, check);
    let pairs = rest[0] === 105;
    strict_1.default.ok(pairs || rest[0] === 104);
    let said = '';
    for (const sign of rest.slice(1))
        if (pairs && sign === 100)
            pairs = false;
        else if (!pairs && sign === 99)
            pairs = true;
        else
            said += pairs
                ? String(sign).padStart(2, '0')
                : String.fromCharCode(sign + 32);
    return said;
}
(0, node_test_1.default)('bars read as their text, and digits take half the room', () => {
    // The example of the standard texts, "PJJ123C": its check is 54 with a start
    // in A (103), so 55 with one in B.
    strict_1.default.deepEqual((0, code_drawing_js_1.code128Signs)('PJJ123C'), [104, 48, 42, 42, 17, 18, 19, 35, 55]);
    // The widths of a start in B and of a P, and of the stop.
    const { bars } = (0, code_drawing_js_1.code128Bars)('P');
    strict_1.default.deepEqual(bars.slice(0, 3).map(({ at, wide }) => [at, wide]), [
        [0, 2],
        [3, 1],
        [6, 1],
    ]);
    for (const text of [
        'KT-100',
        '5901234123457',
        '12',
        '1234',
        'A1234',
        'A12345',
        'A123456B',
        '1234567A89',
        'k7#~ x',
        '00000000000000000000',
    ])
        strict_1.default.equal(readBars(text), text);
    strict_1.default.ok((0, code_drawing_js_1.code128Bars)('123456789012').width < (0, code_drawing_js_1.code128Bars)('ABCDEFGH').width);
    // What bars cannot say is refused, never changed.
    for (const text of ['', 'Krähe', 'a\tb'])
        strict_1.default.equal((0, code_drawing_js_1.code128Bars)(text), null);
});
(0, node_test_1.default)('no two signs of the bars look alike, and each is eleven wide', () => {
    const seen = new Set();
    for (let sign = 32; sign < 127; sign++) {
        const { bars } = (0, code_drawing_js_1.code128Bars)(String.fromCharCode(sign));
        // The second sign: bars four, five and six.
        const own = bars.slice(3, 7).map(({ at }) => at);
        seen.add(bars
            .slice(3, 6)
            .map(({ at, wide }) => `${String(at)}/${String(wide)}`)
            .join(' '));
        strict_1.default.equal(own[0], 11);
        strict_1.default.equal(own[3], 22);
    }
    strict_1.default.equal(seen.size, 95);
});
