import { describe, expect, test } from 'bun:test';

import { proxiedImage } from '#/lib/image-proxy';

describe('proxiedImage', () => {
    test('passa imagens de outra origem pela rota /imagem', () => {
        expect(proxiedImage('https://arquivos.unb.br/arquivos/a?b=1')).toBe(
            '/imagem?url=https%3A%2F%2Farquivos.unb.br%2Farquivos%2Fa%3Fb%3D1'
        );
    });

    test('mantém endereços locais e data URLs', () => {
        expect(proxiedImage('/foto.png')).toBe('/foto.png');
        expect(proxiedImage('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    });
});
