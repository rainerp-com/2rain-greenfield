import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { brandColours, } from '../../../packages/canonical-model/src/brand-colour.js';
import { brotliCompressSync, constants as zlibConstants, gzipSync, } from 'node:zlib';
const FONT_FAMILIES = [
    ['inter', 'Inter', [400, 500, 600]],
    ['ibm-plex-serif', 'IBM Plex Serif', [500]],
    ['ibm-plex-mono', 'IBM Plex Mono', [400, 500]],
];
const FONT_SUBSETS = ['latin', 'latin-ext'];
const assets = new Map();
/** The route of `body` under `name`, registered for serving. */
export function registerStaticAsset(name, extension, contentType, body, compress) {
    const hash = createHash('sha256').update(body).digest('hex').slice(0, 20);
    const href = `/assets/${name}-${hash}.${extension}`;
    assets.set(href, Object.freeze({
        body,
        contentType,
        encodings: compress
            ? Object.freeze({
                br: brotliCompressSync(body, {
                    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11 },
                }),
                gzip: gzipSync(body, { level: 9 }),
            })
            : Object.freeze({}),
    }));
    return href;
}
export function staticAsset(pathname) {
    return assets.get(pathname) ?? brandAsset(pathname);
}
/**
 * SCREENS-UPGRADE-1: a company's own colour as a stylesheet. It is worked out
 * from the code in its own address, so every server answers it without having
 * drawn the page, and nothing is kept: an address whose hash is not that of
 * the sheet it names is unknown. The standard tokens stay in design-tokens.ts.
 */
const brandSheet = (brand) => {
    const { light, dark } = brandColours(brand);
    const rule = (colours) => `{--accent:${colours.accent};--accent-hover:${colours.hover};--on-accent:${colours.on};--accent-soft:${colours.soft};--accent-text:${colours.text};}`;
    const root = ':root[data-accent="own"]';
    return `${root}${rule(light)}\n@media (prefers-color-scheme:dark){${root}:not([data-theme="light"])${rule(dark)}}\n${root}[data-theme="dark"]${rule(dark)}\n`;
};
export function brandStylesheetHref(brand) {
    const hash = createHash('sha256').update(brandSheet(brand)).digest('hex');
    return `/assets/brand-${brand.slice(1).toLowerCase()}-${hash.slice(0, 20)}.css`;
}
function brandAsset(pathname) {
    const code = /^\/assets\/brand-([0-9a-f]{6})-[0-9a-f]{20}\.css$/u.exec(pathname)?.[1];
    const brand = code && `#${code.toUpperCase()}`;
    return brand && brandStylesheetHref(brand) === pathname
        ? {
            body: Buffer.from(brandSheet(brand), 'utf8'),
            contentType: 'text/css; charset=utf-8',
            encodings: {},
        }
        : undefined;
}
function fontFaces() {
    const require = createRequire(import.meta.url);
    const faces = [];
    for (const [packageName, family, weights] of FONT_FAMILIES) {
        for (const weight of weights) {
            const cssPath = require.resolve(`@fontsource/${packageName}/${String(weight)}.css`);
            const css = readFileSync(cssPath, 'utf8');
            for (const subset of FONT_SUBSETS) {
                const file = `${packageName}-${subset}-${String(weight)}-normal`;
                const range = new RegExp(`/\\* ${file} \\*/\\s*@font-face \\{[^}]*unicode-range: ([^;]+);`, 'u').exec(css)?.[1];
                if (!range)
                    throw new Error(`@fontsource/${packageName} has no ${file} face`);
                const href = registerStaticAsset(file, 'woff2', 'font/woff2', readFileSync(join(dirname(cssPath), 'files', `${file}.woff2`)), false);
                faces.push(`@font-face{font-family:'${family}';font-style:normal;font-display:swap;font-weight:${String(weight)};src:url(${href}) format('woff2');unicode-range:${range}}`);
            }
        }
    }
    return `${faces.join('\n')}\n`;
}
/** The `@font-face` rules for every served face, as their own stylesheet. */
export const FONT_STYLESHEET_HREF = registerStaticAsset('fonts', 'css', 'text/css; charset=utf-8', Buffer.from(fontFaces(), 'utf8'), true);
