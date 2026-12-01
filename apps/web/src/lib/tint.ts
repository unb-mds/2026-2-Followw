const TINTS = ['ui-tint-1', 'ui-tint-2', 'ui-tint-3', 'ui-tint-4'];

/** Gancho de cor estável para um título: o tema decide o que cada `ui-tint-N` pinta. */
export function tintClass(key: string): string {
    let hash = 0;
    for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) % 997;
    return TINTS[hash % TINTS.length];
}
