export class CostingRefused extends Error {
    code;
    movement;
    detail;
    constructor(code, movement, detail) {
        super(`${code}: ${detail}`);
        this.code = code;
        this.movement = movement;
        this.detail = detail;
        this.name = 'CostingRefused';
    }
}
