"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.scannerTypes = scannerTypes;
const sessions = new WeakMap();
const ENDS = {
    Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
    Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
};
async function scannerTypes(page, code, 
/** What it is set to send after the code. */
...ends) {
    const open = sessions.get(page) ?? page.context().newCDPSession(page);
    sessions.set(page, open);
    const browser = await open;
    await page.bringToFront();
    // Each key carries its own time, 6 ms after the one before.
    let at = Date.now() / 1000;
    await Promise.all([
        ...[...code].map((key) => ({ key, text: key })),
        ...(ends.length ? ends : ['Enter']).map((end) => ENDS[end]),
    ].flatMap((key) => {
        at += 0.006;
        return [
            browser.send('Input.dispatchKeyEvent', {
                type: 'keyDown',
                timestamp: at,
                ...key,
            }),
            browser.send('Input.dispatchKeyEvent', {
                type: 'keyUp',
                timestamp: at + 0.002,
                key: key.key,
            }),
        ];
    }));
}
