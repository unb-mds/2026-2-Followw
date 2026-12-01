const TINTS = ['bg-tint-gold', 'bg-tint-mint', 'bg-tint-sky', 'bg-tint-blush'];

/** Cor pastel estável para uma matéria, para o mesmo título sempre sair igual. */
export function classTint(title: string): string {
    let hash = 0;
    for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) % 997;
    return TINTS[hash % TINTS.length];
}
