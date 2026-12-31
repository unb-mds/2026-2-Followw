import type { CaptureResult } from 'posthog-js';

import { describe, expect, test } from 'bun:test';

import { createPostHogOptions } from '#/integrations/posthog/provider';

import { useDom } from '../../helpers/dom';

useDom();

const LOGIN = 'https://followw.test/login';
const LOGIN_WITH_STATE = `${LOGIN}?returnTo=%2Fautorizar%3Fstate%3Dsegredo#segredo`;

function send(event: Partial<CaptureResult>) {
    const { before_send } = createPostHogOptions();
    if (typeof before_send !== 'function') throw new Error('before_send deve ser uma função');
    return before_send({ uuid: '1', event: '$pageview', properties: {}, ...event });
}

describe('before_send do PostHog', () => {
    test.each(['/EXCLUIR-CONTA', '/Excluir-Conta', '/excluir-conta/?origem=perfil'])(
        'descarta eventos na página de exclusão %s',
        (path) => {
            history.replaceState(null, '', path);
            try {
                expect(send({})).toBeNull();
            } finally {
                history.replaceState(null, '', '/');
            }
        }
    );

    test.each(['$current_url', '$referrer'])('descarta eventos de exclusão em %s', (key) => {
        expect(send({ properties: { [key]: '/excluir-conta' } })).toBeNull();
    });

    test('preserva o evento de uma rota com nome parecido', () => {
        expect(send({ properties: { $current_url: '/excluir-conta-ajuda' } })).not.toBeNull();
    });

    test('ignora URL inválida sem deixar de verificar a origem', () => {
        const properties = { $current_url: 'https://[' };
        expect(send({ properties })).not.toBeNull();
        expect(send({ properties: { ...properties, $referrer: '/excluir-conta' } })).toBeNull();
    });

    test('envia os eventos do login com a página de retorno', () => {
        const properties = { $current_url: `${LOGIN}?returnTo=%2Fturmas%3Fsemester%3D2026.2` };
        expect(send({ event: 'login_session_lost', properties })).toMatchObject({
            event: 'login_session_lost',
            properties
        });
    });

    test.each([
        [LOGIN_WITH_STATE, LOGIN],
        ['/login?returnTo=/autorizar?client_id=1%26state=segredo', '/login'],
        ['/login?returnTo=%252Fautorizar%253Fstate%253Dsegredo', '/login'],
        ['/autorizar?client_id=1&state=segredo', '/autorizar'],
        ['/autorizar/?state=segredo#segredo', '/autorizar/']
    ])('remove o pedido OAuth de %s', (url, expected) => {
        expect(send({ properties: { $current_url: url } })?.properties.$current_url).toBe(expected);
    });

    test('remove o pedido OAuth de qualquer campo do evento', () => {
        const result = send({
            properties: {
                $current_url: 'https://followw.test/turmas',
                $referrer: LOGIN_WITH_STATE,
                $session_entry_url: LOGIN_WITH_STATE,
                $web_vitals_INP_event: { $current_url: LOGIN_WITH_STATE }
            },
            $set_once: { $initial_current_url: LOGIN_WITH_STATE }
        });
        expect(JSON.stringify(result)).not.toContain('segredo');
        expect(result?.$set_once).toEqual({ $initial_current_url: LOGIN });
    });

    test.each(['/turmas?semester=2026.2', '/buscar?q=autorizar', '$direct', null, 3])(
        'mantém o valor %s',
        (value) => {
            expect(send({ properties: { value } })?.properties.value).toBe(value);
        }
    );
});
