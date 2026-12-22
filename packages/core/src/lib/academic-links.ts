import type { components } from '../queries/schema.gen.ts';

import { ApiError } from '../queries/errors.ts';

export type LinkOption = components['schemas']['LinkOption'];

/** Os vínculos que vieram na resposta do login, ou `null` se o erro é outro. */
export function linksFrom(error: unknown): LinkOption[] | null {
    if (!(error instanceof ApiError) || !error.isConflict) return null;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- o corpo do 409 é o LinkList da API
    const detail = error.detail as components['schemas']['LinkList'] | undefined;
    return detail?.links ?? null;
}
