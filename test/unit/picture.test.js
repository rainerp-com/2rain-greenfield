"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CODE-SCREEN-1: what a company's own drawing may be made of. Each threat of
 * the packet's record has a planted example here; the walls of the sandbox are
 * in `test/unit/drawing-block.test.ts`, and what a browser makes of it in
 * `apps/web/test/browser/drawing.spec.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const picture_js_1 = require("../../packages/canonical-model/src/picture.js");
const ROWS = new Map([
    ['m-1', 'Loader 1'],
    ['m-2', 'A "2" <b>'],
]);
const page = (...children) => {
    const picture = { children };
    strict_1.default.deepEqual((0, picture_js_1.pictureFaults)(picture), []);
    return (0, picture_js_1.writePicture)(picture, ROWS, (id) => `/?record=${id}&surface=x`);
};
const faults = (...children) => (0, picture_js_1.pictureFaults)({ children });
(0, node_test_1.default)('a drawing is written by the platform: parts, styles as classes, and a link with its record’s own name', () => {
    const drawn = page({
        tag: 'svg',
        attributes: { viewBox: '0 0 10 10' },
        children: [
            {
                tag: 'g',
                record: 'm-1',
                children: [
                    { tag: 'rect', attributes: { width: '4', height: '4' } },
                    { tag: 'text', style: { fill: '#123' }, children: ['L-3'] },
                ],
            },
        ],
    });
    strict_1.default.equal(drawn.html, '<svg viewBox="0 0 10 10"><a href="/?record=m-1&amp;surface=x" target="_top" title="Loader 1" aria-label="Loader 1"><g><rect width="4" height="4"></rect><text class="s0">L-3</text></g></a></svg>');
    strict_1.default.equal(drawn.css, '.s0{fill:#123}');
    strict_1.default.deepEqual(drawn.links, ['m-1']);
    // In a list or a table the link stands inside, where a browser leaves it.
    strict_1.default.equal(page({
        tag: 'ul',
        children: [{ tag: 'li', record: 'm-2', children: ['x'] }],
    }).html, '<ul><li><a class="on" href="/?record=m-2&amp;surface=x" target="_top" title="A &quot;2&quot; &lt;b&gt;" aria-label="A &quot;2&quot; &lt;b&gt;">x</a></li></ul>');
});
(0, node_test_1.default)("a customer's name never becomes markup, and never turns the words around it", () => {
    const name = 'x</style><meta http-equiv=refresh content="0"></text></svg><script src="//out.example"></script>"\'&\u202E\u0000\u200B\uFEFF';
    const drawn = page({ tag: 'div', attributes: { 'aria-label': name }, children: [name] }, { tag: 'svg', children: [{ tag: 'text', children: [name] }] });
    strict_1.default.doesNotMatch(drawn.html, /<(?!\/?(?:div|svg|text)[ >])/u);
    // eslint-disable-next-line no-control-regex
    strict_1.default.doesNotMatch(drawn.html, /[\u202E\u0000\u200B\uFEFF]/u);
    strict_1.default.equal(drawn.html.split('<').length, 7);
});
(0, node_test_1.default)('a part, attribute or place outside the lists refuses the whole drawing', () => {
    for (const tag of [
        ...['a', 'script', 'style', 'title', 'textarea', 'template', 'noscript'],
        ...['iframe', 'xmp', 'use', 'image', 'img', 'foreignObject', 'animate'],
        ...['set', 'meta', 'link', 'base', 'details', 'dialog', 'video', 'form'],
        ...['input', 'button', 'object', 'embed', 'math', 'filter', 'pattern'],
        ...['SCRIPT', 'Div', 'div onclick=x', 'constructor', '__proto__', '#text'],
    ])
        for (const found of [
            faults({ tag, children: ['kept'] }),
            faults({ tag: 'svg', children: [{ tag }] }),
        ]) {
            strict_1.default.equal(found.length, 1, `a part let through: ${tag}`);
            // A fault names the part, and never a text of the drawing.
            strict_1.default.doesNotMatch(found[0], /kept/u);
        }
    // A browser would move these: a link could end up around another shape.
    for (const [outer, inner] of [
        ['p', 'div'],
        ['p', 'p'],
        ['h1', 'h2'],
        ['span', 'div'],
        ['table', 'tr'],
        ['table', 'div'],
        ['tr', 'div'],
        ['ul', 'div'],
        ['svg', 'p'],
        ['svg', 'svg'],
        ['g', 'div'],
        ['text', 'g'],
        ['rect', 'g'],
        ['br', 'span'],
        ['div', 'li'],
        ['div', 'td'],
        ['div', 'g'],
    ])
        strict_1.default.match(faults(outer === 'g' || outer === 'text' || outer === 'rect'
            ? {
                tag: 'svg',
                children: [{ tag: outer, children: [{ tag: inner }] }],
            }
            : outer === 'tr'
                ? {
                    tag: 'table',
                    children: [
                        {
                            tag: 'tbody',
                            children: [{ tag: 'tr', children: [{ tag: inner }] }],
                        },
                    ],
                }
                : { tag: outer, children: [{ tag: inner }] }).join(), new RegExp(`has <${inner}> in <${outer}>`, 'u'), `${inner} in ${outer}`);
    strict_1.default.match(faults({ tag: 'table', children: ['x'] }).join(), /a text right in/u);
    for (const name of [
        ...['href', 'xlink:href', 'src', 'srcset', 'onclick', 'onload', 'style'],
        ...['class', 'id', 'name', 'target', 'ping', 'download', 'usemap'],
        ...['accesskey', 'autofocus', 'tabindex', 'contenteditable', 'popover'],
        ...['title', 'data-x', 'x onclick', 'constructor', 'fill', 'width'],
    ])
        strict_1.default.equal(faults({ tag: 'div', attributes: { [name]: '1' } }).length, 1, `an attribute let through: ${name}`);
    for (const [name, value] of [
        ['transform', 'url(x)'],
        ['transform', 'rotate(1) x'],
        ['d', 'M0 0"'],
        ['points', '1,2;'],
        ['viewBox', '0 0 url(x)'],
        ['width', '100vw'],
        ['role', 'alert'],
    ])
        strict_1.default.equal(faults({ tag: 'svg', attributes: { [name]: value } }).length, 1, `${name}=${value}`);
});
(0, node_test_1.default)('a link is a record of the rows; another is left off and the shape stays; links do not nest', () => {
    for (const record of [
        'm-3',
        'https://out.example/',
        'javascript:alert(1)',
        '',
        'm-1 ',
    ]) {
        const drawn = page({ tag: 'p', record, children: ['open'] });
        strict_1.default.equal(drawn.html, '<p>open</p>', `a link nobody was handed: ${record}`);
        strict_1.default.deepEqual([drawn.links, drawn.linksLeftOff], [[], 1]);
    }
    strict_1.default.deepEqual(faults({
        tag: 'div',
        record: 'm-1',
        children: [{ tag: 'p', children: [{ tag: 'span', record: 'm-2' }] }],
    }), ['has a link inside a link']);
    strict_1.default.deepEqual(faults({ tag: 'ul', record: 'm-1' }), [
        'has a record on <ul>',
    ]);
});
(0, node_test_1.default)('a style is written anew from numbers, colours and known words; nothing else stands in it', () => {
    for (const value of [
        ...['url(https://out.example/a.png)', 'URL(//out.example)', 'u\\72l(x)'],
        ...[
            'url (x)',
            'image-set("a.png" 1x)',
            'src(x)',
            'attr(title)',
            'var(--x)',
        ],
        ...['env(x)', 'element(x)', 'paint(x)', 'expression(x)', 'red;color:blue'],
        ...['red}body{color:red', '"x"', "'x'", '/* x */', '1/**/2', '1/*', 'a:b'],
        ...['red !important', '@import x', 'calc((1px)', 'calc(1px))', '(1px)'],
        ...['calc()', '<x>', '', ' ', 'fixed', 'sticky', 'red1', '1vw', '100vh'],
        ...[
            '--x',
            'infinite',
            'out.example',
            '#ggg',
            '#12345',
            'r\u0131ght',
            '1e9',
        ],
        'x'.repeat(401),
        'calc('.repeat(9) + '1' + ')'.repeat(9),
    ])
        strict_1.default.equal((0, picture_js_1.pictureValue)(value), null, `a style let through: ${value}`);
    for (const [value, written] of [
        ['#0A7', '#0a7'],
        ['rgb(1 2 3 / 50%)', 'rgb(1 2 3 / 50%)'],
        ['calc(100%  -  (2 * 1rem))', 'calc(100% - (2 * 1rem))'],
        [
            ' linear-gradient(90deg, #fff, Red 20%) ',
            'linear-gradient(90deg, #fff, red 20%)',
        ],
        [
            'repeat(auto-fit, minmax(8rem, 1fr))',
            'repeat(auto-fit, minmax(8rem, 1fr))',
        ],
        ['color .2s ease-in', 'color .2s ease-in'],
        ['translateX(-4px)', 'translatex(-4px)'],
        ['1 / 3', '1 / 3'],
    ])
        strict_1.default.equal((0, picture_js_1.pictureValue)(value), written);
    strict_1.default.equal(faults({
        tag: 'div',
        style: { behavior: 'red', content: 'none', filter: 'none', '--x': 'red' },
    }).length, 4);
    // Nothing moves on its own, and nothing moves for long.
    strict_1.default.equal(faults({ tag: 'div', style: { transition: 'all 9s' } }).length, 1);
    // Nor so many rows, columns or so wide a shadow that a browser stands still.
    for (const [style, some] of [
        [{ 'grid-template-rows': 'repeat(9999999, 1px)' }, 1],
        [{ 'grid-template-rows': 'repeat(calc(900 * 900), 1px)' }, 1],
        [{ 'grid-template-rows': 'repeat(500, 1px 1px 1px)' }, 1],
        [{ 'grid-template-columns': 'repeat(101, 1px)' }, 1],
        [{ 'grid-row': 'calc(900 * 900)' }, 1],
        [{ 'column-count': '101' }, 1],
        [{ 'grid-row': '1 / span 9999' }, 1],
        [{ 'box-shadow': '0 0 9000px red' }, 1],
        [{ 'grid-template-columns': 'repeat(12, minmax(2000px, 1fr))' }, 0],
        [{ 'grid-template-columns': 'calc(100% / 3) repeat(3, 1fr 2rem)' }, 0],
        [{ 'column-gap': 'calc(1rem + 2px)' }, 0],
        [{ 'grid-row': '900', 'box-shadow': '0 2px 8px #998877' }, 0],
    ])
        strict_1.default.equal(faults({ tag: 'div', style }).length, some, JSON.stringify(style));
});
(0, node_test_1.default)('a long value is judged in time that grows with its length alone', () => {
    const started = process.hrtime.bigint();
    for (const value of ['a-'.repeat(200), '1'.repeat(400), ' '.repeat(400)])
        for (let at = 0; at < 200; at += 1)
            (0, picture_js_1.pictureValue)(value);
    for (const [name, value] of [
        ['transform', 'rotate(1) '.repeat(4000)],
        ['d', `${'M0 '.repeat(9000)}!`],
        ['lang', `aa${'-aaaaaaaa'.repeat(5000)}`],
    ])
        strict_1.default.equal(faults({ tag: 'svg', attributes: { [name]: value } }).length, 1);
    strict_1.default.ok(Number(process.hrtime.bigint() - started) / 1e6 < 2_000);
});
(0, node_test_1.default)('a rule counts for a class, on hover, in the dark, on a phone, a wall and paper, and wins over the part', () => {
    const { css, html } = (0, picture_js_1.writePicture)({
        children: [{ tag: 'p', class: 'free', style: { color: 'red' } }],
        rules: [
            { class: 'free', style: { color: 'green' } },
            { class: 'free', when: 'hover', style: { color: 'blue' } },
            { class: 'free', when: 'dark', style: { color: 'white' } },
        ],
    }, ROWS, () => '');
    strict_1.default.equal(html, '<p class="s0 u-free"></p>');
    strict_1.default.equal(css, [
        '.s0{color:red}',
        '.u-free{color:green}',
        '.u-free:hover,.u-free:focus-within,a:focus-visible>.u-free{color:blue}',
        '@media (prefers-color-scheme: dark){.u-free{color:white}}',
    ].join('\n'));
    strict_1.default.equal((0, picture_js_1.pictureFaults)({
        children: [],
        rules: [{ class: 'a,body', style: { color: 'red' } }],
    }).length, 1);
});
(0, node_test_1.default)('more than a drawing may be is refused whole, in words; so is what is no drawing', () => {
    let deep = 'x';
    for (let at = 0; at < 50_000; at += 1)
        deep = { tag: 'div', children: [deep] };
    strict_1.default.match((0, picture_js_1.pictureProblem)({ children: [deep] }), /nested more than 32/u);
    strict_1.default.match((0, picture_js_1.pictureProblem)({
        children: Array.from({ length: picture_js_1.PICTURE_LIMITS.nodes + 1 }, () => 'x'),
    }), /more than 5000 parts/u);
    for (const value of [
        null,
        [],
        '<p>x</p>',
        {},
        { children: 'x' },
        { children: [null] },
        { children: [1] },
        { children: [{ children: [] }] },
        { children: [{ tag: 'p', html: '<b>' }] },
        { children: [{ tag: 'p', style: { color: 1 } }] },
        { children: [], html: '<b>' },
        { children: [], rules: [{ class: 'a', when: 'x', style: {} }] },
        { children: [], rules: [{ class: 'a', when: 'toString', style: {} }] },
        { children: ['\ud800'] },
    ])
        strict_1.default.notEqual((0, picture_js_1.pictureProblem)(value), null, JSON.stringify(value));
});
(0, node_test_1.default)('whoever writes a drawing with faults gets nothing', () => {
    for (const node of [
        { tag: 'script', children: ['x'] },
        { tag: 'p', children: [{ tag: 'div' }] },
        { tag: 'p', attributes: { onclick: 'x' } },
        { tag: 'p', style: { color: 'url(x)' } },
    ])
        strict_1.default.throws(() => (0, picture_js_1.writePicture)({ children: [node] }, ROWS, () => ''));
});
