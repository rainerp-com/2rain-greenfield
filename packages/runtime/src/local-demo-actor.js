/** Fixture selection, used only by compositions explicitly in LOCAL_DEMO mode. */
export const LOCAL_DEMO_ACTORS = ['buyer', 'manager'];
export function localDemoActor(cookie) {
    return typeof cookie === 'string' &&
        cookie
            .split(';')
            .some((part) => part.trim() === 'northstar-demo-actor=manager')
        ? 'manager'
        : 'buyer';
}
