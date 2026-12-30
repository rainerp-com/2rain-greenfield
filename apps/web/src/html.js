export function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (character) => {
        const replacements = {
            '"': '&quot;',
            '&': '&amp;',
            "'": '&#39;',
            '<': '&lt;',
            '>': '&gt;',
        };
        return replacements[character] ?? character;
    });
}
export function shortIdentity(value) {
    return value.length <= 12 ? value : `${value.slice(0, 8)}…${value.slice(-4)}`;
}
