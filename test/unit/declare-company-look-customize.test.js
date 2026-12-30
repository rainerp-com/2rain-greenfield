"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SCREENS-UPGRADE-1: the look of a company's application, as the form, the
 * assistant, the approver, the compiler and the page see it; every accent is
 * measured in light and in dark.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const surface_assets_js_1 = require("../../apps/web/src/surface-assets.js");
const design_tokens_js_1 = require("../../apps/web/src/design-tokens.js");
const brand_colour_js_1 = require("../../packages/canonical-model/src/brand-colour.js");
const company_look_js_1 = require("../../packages/canonical-model/src/company-look.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const company_look_words_js_1 = require("../../packages/customization/src/company-look-words.js");
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const first_page_fixture_js_1 = require("../helpers/first-page-fixture.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const blue = {
    kind: 'declareCompanyLook',
    accent: 'blue',
    ground: 'grey',
    corners: 'round',
    rows: 'compact',
    mode: 'dark',
};
const standard = {
    kind: 'declareCompanyLook',
    accent: 'teal',
    ground: 'grey',
    corners: 'soft',
    rows: 'comfortable',
    mode: 'device',
};
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const apply = (...chain) => customization.applyCustomizationPatches(base, chain.map(parse));
const made = (...chain) => {
    const applied = apply(...chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
};
(0, node_test_1.default)('a look stands beside the design, and the standard one leaves the same bytes', () => {
    const { companyLook, ...rest } = made(blue);
    strict_1.default.deepEqual(companyLook, {
        schemaVersion: 'v6',
        accent: 'blue',
        ground: 'grey',
        corners: 'round',
        rows: 'compact',
        mode: 'dark',
    });
    // Any change marks the package as the company's own.
    const plain = made();
    plain.package.provenance = 'tenantAuthored';
    strict_1.default.equal(JSON.stringify(rest), JSON.stringify(plain));
    strict_1.default.equal(JSON.stringify(made(blue, standard)), JSON.stringify(plain));
    strict_1.default.equal((0, index_js_1.normalizeApplicationPackage)(made(blue)).companyLook !==
        undefined, true);
});
(0, node_test_1.default)('no change is refused, and so is a colour of its own', () => {
    for (const chain of [[standard], [blue, blue]]) {
        const same = apply(...chain);
        strict_1.default.equal(same.status, 'refused');
        strict_1.default.equal(same.code, 'CUSTOMIZE_COMPANY_LOOK_INVALID');
    }
    for (const wrong of [
        { ...blue, accent: '#1F5FBF' },
        { ...blue, accent: 'own' },
        { ...blue, brand: '#1F5FBF' },
        { ...blue, accent: 'own', brand: 'red' },
        { ...blue, ground: '#FFFFFF' },
        { ...blue, corners: '3px' },
        { ...blue, labels: 'left' },
        { ...blue, css: 'body{}' },
    ])
        strict_1.default.notEqual(customization.parseCustomizationPatch(wrong).status, 'parsed');
});
(0, node_test_1.default)('the approver reads what changes, by name', () => {
    const [sentence, ...more] = (0, company_look_words_js_1.companyLookSentences)(base, made(blue));
    strict_1.default.equal(more.length, 0);
    strict_1.default.match(sentence, /Colour from “Teal” to “Blue”/u);
    strict_1.default.match(sentence, /colours of a status stay/u);
    strict_1.default.deepEqual((0, company_look_words_js_1.companyLookSentences)(base, base), []);
});
(0, node_test_1.default)('field names stand beside their fields until somebody says above', () => {
    const beside = { ...blue, labels: 'beside' };
    strict_1.default.equal(made(beside).companyLook.labels, 'beside');
    // A change that does not speak of it leaves it where it is.
    const plum = { ...blue, accent: 'plum' };
    strict_1.default.equal(made(beside, plum).companyLook.labels, 'beside');
    const back = made(beside, { ...blue, labels: 'above' });
    strict_1.default.equal('labels' in back.companyLook, false);
    strict_1.default.equal(apply({ ...standard, labels: 'above' }).status, 'refused');
    strict_1.default.match((0, company_look_words_js_1.companyLookSentences)(made(blue), made(beside)).join(), /Field names from “Above the field” to “Beside the field”/u);
});
(0, node_test_1.default)('the compiled pages carry it, and an older reader refuses it', () => {
    const plain = (0, first_page_fixture_js_1.pageManifest)();
    strict_1.default.equal('companyLook' in plain.payload, false);
    const { payload, floor } = (0, first_page_fixture_js_1.pageManifest)(blue);
    strict_1.default.equal(payload.companyLook.accent, 'blue');
    strict_1.default.equal(floor, company_look_js_1.COMPANY_LOOK_SURFACE_READER);
});
const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
        const part = parseInt(hex.slice(at, at + 2), 16) / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (one, other) => {
    const [low, high] = [luminance(one), luminance(other)].sort((a, b) => a - b);
    return (high + 0.05) / (low + 0.05);
};
(0, node_test_1.default)('every accent reads well in light and in dark', () => {
    const chosen = company_look_js_1.LOOK_ACCENTS.filter((name) => name !== 'teal' && name !== 'own');
    const surfaces = [...design_tokens_js_1.DESIGN_TOKENS.matchAll(/--sheet:(#[0-9A-Fa-f]{6})/gu)];
    const [light, dark] = [surfaces[0][1], surfaces[1][1]];
    strict_1.default.ok(luminance(light) > 0.8 && luminance(dark) < 0.1);
    for (const name of chosen) {
        const both = [
            ...design_tokens_js_1.DESIGN_TOKENS.matchAll(new RegExp(`data-accent="${name}"\\][^{]*\\{([^}]*)\\}`, 'gu')),
        ].map((match) => match[1].match(/#[0-9A-F]{6}/gu));
        // Light, dark by the device, and dark by choice; both darks are the same.
        strict_1.default.equal(both.length, 3, name);
        strict_1.default.deepEqual(both[1], both[2]);
        for (const [at, colours] of both.slice(0, 2).entries()) {
            const [accent, hover, on, soft, text] = colours;
            const surface = at === 0 ? light : dark;
            const where = `${name}, ${at === 0 ? 'light' : 'dark'}`;
            for (const [a, b] of [
                [accent, on],
                [hover, on],
                [accent, surface],
                [text, soft],
                [text, surface],
            ])
                strict_1.default.ok(contrast(a, b) >= 4.5, `${where}: ${a} on ${b} is ${contrast(a, b).toFixed(2)}`);
        }
    }
});
(0, node_test_1.default)('any colour of its own gives words that read, in light and in dark', () => {
    const codes = ['#000000', '#FFFFFF', '#FFFF00', '#808080', '#0E6B75'];
    for (let at = 0; at < 4096; at += 7)
        codes.push(`#${[at >> 8, (at >> 4) & 15, at & 15].map((part) => (part * 17).toString(16).padStart(2, '0')).join('')}`.toUpperCase());
    for (const code of codes) {
        const { light, dark } = (0, brand_colour_js_1.brandColours)(code);
        for (const [mode, colours, sheet, hover] of [
            ['light', light, '#FFFFFF', '#EEF0F3'],
            ['dark', dark, '#17191D', '#24272C'],
        ])
            for (const [a, b] of [
                [colours.accent, colours.on],
                [colours.hover, colours.on],
                [colours.accent, sheet],
                [colours.text, colours.soft],
                [colours.text, sheet],
                [colours.text, hover],
            ])
                strict_1.default.ok(contrast(a, b) >= 4.5, `${code} ${mode}: ${a} on ${b} is ${contrast(a, b).toFixed(2)}`);
    }
    // One that reads already is used to the letter; a pale one is darkened.
    strict_1.default.equal((0, brand_colour_js_1.brandColours)('#1F5FBF').light.accent, '#1F5FBF');
    strict_1.default.notEqual((0, brand_colour_js_1.brandColours)('#FFD400').light.accent, '#FFD400');
});
(0, node_test_1.default)('a colour of its own is served from its own address, and no other is', () => {
    const href = (0, surface_assets_js_1.brandStylesheetHref)('#D4502A');
    strict_1.default.match(href, /^\/assets\/brand-d4502a-[0-9a-f]{20}\.css$/u);
    strict_1.default.match((0, surface_assets_js_1.staticAsset)(href).body.toString('utf8'), /^:root\[data-accent="own"\]\{--accent:#/u);
    strict_1.default.equal((0, surface_assets_js_1.staticAsset)(href.replace('d4502a', 'd4502b')), undefined);
    const own = { ...blue, accent: 'own', brand: '#ffd400' };
    strict_1.default.equal(made(own).companyLook.brand, '#FFD400');
    const said = (0, company_look_words_js_1.companyLookSentences)(base, made(own));
    strict_1.default.match(said[0], /to “Our own colour, #FFD400”/u);
    strict_1.default.match(said[1], /hard to read with #FFD400/u);
});
(0, node_test_1.default)('words stay readable on every background', () => {
    const token = (name) => [
        ...design_tokens_js_1.DESIGN_TOKENS.matchAll(new RegExp(`--${name}:(#[0-9A-Fa-f]{6})`, 'gu')),
    ].map((match) => match[1]);
    const inks = ['ink', 'ink-2', 'muted'].map((name) => token(name));
    const texts = company_look_js_1.LOOK_ACCENTS.filter((name) => name !== 'own').map((name) => name === 'teal'
        ? token('accent-text').slice(0, 2)
        : [
            ...design_tokens_js_1.DESIGN_TOKENS.matchAll(new RegExp(`data-accent="${name}"\\][^{]*\\{[^}]*--accent-text:(#[0-9A-F]{6})`, 'gu')),
        ].map((match) => match[1]));
    for (const name of company_look_js_1.LOOK_GROUNDS.filter((one) => one !== 'grey')) {
        const both = [
            ...design_tokens_js_1.DESIGN_TOKENS.matchAll(new RegExp(`data-ground="${name}"\\][^{]*\\{--paper:(#[0-9A-F]{6});--side:(#[0-9A-F]{6});`, 'gu')),
        ].map((match) => [match[1], match[2]]);
        strict_1.default.equal(both.length, 3, name);
        strict_1.default.deepEqual(both[1], both[2]);
        for (const at of [0, 1])
            for (const ground of both[at])
                for (const ink of [...inks, ...texts])
                    strict_1.default.ok(contrast(ink[at], ground) >= 4.5, `${name}: ${ink[at]} on ${ground} is ${contrast(ink[at], ground).toFixed(2)}`);
    }
});
(0, node_test_1.default)('the form and the assistant propose the same look', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(made(blue)));
    const [offer, ...more] = customization.changeKindOffers(index_js_2.companyLookKind, targets);
    strict_1.default.equal(more.length, 0);
    // The look it has now is the first choice of every list.
    strict_1.default.deepEqual(index_js_2.companyLookKind.builder.fields.flatMap((field) => field.options ? [field.options(offer)[0].value] : []), ['blue', 'grey', 'round', 'compact', 'dark', 'above']);
    const form = {
        accent: 'plum',
        // The colour box always sends something; it counts only for "own".
        brand: '#0e6b75',
        ground: blue.ground,
        corners: blue.corners,
        rows: blue.rows,
        mode: blue.mode,
        labels: 'above',
    };
    const input = customization.changeKindFormInput(index_js_2.companyLookKind, offer, form);
    strict_1.default.deepEqual(input, { ...blue, accent: 'plum', labels: 'above' });
    const [built] = customization.changeKindMembers(index_js_2.companyLookKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareCompanyLook'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-company-look',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Make everything plum', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
