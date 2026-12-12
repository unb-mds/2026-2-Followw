const LIMIT = 98;
// Arrancada forte até o joelho; depois, ease-out que se aproxima do limite.
const KNEE = 85;
const KNEE_MS = 1500;
// Expoente < 1: começa rápido e vai desacelerando de leve.
const SHAPE = 0.5;
// Mesma velocidade no joelho, para a curva não dar tranco.
const KNEE_SPEED = (SHAPE * KNEE) / KNEE_MS;
const TIME_CONSTANT_MS = (LIMIT - KNEE) / KNEE_SPEED;

export function loginProgressAt(elapsedMs: number): number {
    const elapsed = Math.max(0, elapsedMs);
    if (elapsed <= KNEE_MS) return KNEE * (elapsed / KNEE_MS) ** SHAPE;
    return KNEE + (LIMIT - KNEE) * (1 - Math.exp(-(elapsed - KNEE_MS) / TIME_CONSTANT_MS));
}
