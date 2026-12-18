import { wrappedYear } from '@followw/core/lib/wrapped.ts';

import { publicPageHead } from '#/lib/seo';

/** Título, descrição e prévia do link /wrapped, que fica fora da busca por exigir login. */
export function wrappedPageHead() {
    const year = wrappedYear();
    const head = publicPageHead({
        path: '/wrapped',
        index: false,
        title: 'Seu ano na UnB',
        description: 'Relembre os números que marcaram suas aulas no campus',
        image: {
            path: '/share/wrapped.png',
            alt: `Wrapped ${year} do Followw: seu ano na UnB`
        }
    });
    // a prévia usa o título acima; a aba continua com o nome do Wrapped
    const meta = head.meta.map((tag) =>
        'title' in tag ? { title: `Wrapped ${year} | Followw` } : tag
    );
    return { ...head, meta };
}

// quem abre o link sem sessão (e os robôs de prévia) cai no login com returnTo=/wrapped
export const isWrappedReturn = (returnTo: string | undefined) =>
    returnTo === '/wrapped' || !!returnTo?.startsWith('/wrapped?');
