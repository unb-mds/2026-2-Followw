import { describe, expect, test } from 'bun:test';

import { documentErrorMessage, documentRefusal } from '../../src/lib/documents.ts';
import { ApiError } from '../../src/queries/errors.ts';

describe('documentRefusal', () => {
    test('repassa a mensagem da API quando o SIGAA recusa emitir a carteirinha', () => {
        const detail = 'Não foi possível emitir a carteirinha pois você não possui foto de perfil.';
        expect(documentRefusal(new ApiError(422, detail))).toBe(detail);
    });

    test.each([
        new ApiError(502, 'SIGAA is unavailable'),
        new ApiError(422, [{ msg: 'campo inválido' }]),
        new Error('falha de rede')
    ])('não trata outras falhas como recusa do SIGAA: %p', (error) => {
        expect(documentRefusal(error)).toBeNull();
    });
});

describe('documentErrorMessage', () => {
    test('retorna o motivo da recusa em 422', () => {
        expect(documentErrorMessage(new ApiError(422, 'Sem vínculo ativo.'))).toBe(
            'Sem vínculo ativo.'
        );
    });

    test('informa limite de solicitações em 429', () => {
        expect(documentErrorMessage(new ApiError(429, 'Too many requests'))).toBe(
            'Muitas solicitações em sequência. Aguarde um instante e tente novamente.'
        );
    });

    test('informa indisponibilidade em 503 usando detail quando presente', () => {
        expect(
            documentErrorMessage(
                new ApiError(503, 'Impressão indisponível. Tente novamente em instantes.')
            )
        ).toBe('Impressão indisponível. Tente novamente em instantes.');
        expect(documentErrorMessage(new ApiError(503, '   '))).toBe(
            'Serviço de impressão indisponível no momento. Tente novamente em instantes.'
        );
        expect(documentErrorMessage(new ApiError(503, null))).toBe(
            'Serviço de impressão indisponível no momento. Tente novamente em instantes.'
        );
    });

    test('usa mensagem genérica para outros erros', () => {
        expect(documentErrorMessage(new ApiError(502, 'SIGAA is unavailable'))).toBe(
            'Não foi possível baixar o documento. Tente novamente.'
        );
        expect(documentErrorMessage(new Error('falha de rede'))).toBe(
            'Não foi possível baixar o documento. Tente novamente.'
        );
    });
});
