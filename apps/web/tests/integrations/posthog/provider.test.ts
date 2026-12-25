import { expect, test } from 'bun:test';

import { filterPostHogEvent } from '#/integrations/posthog/provider';

const home = 'https://example.org/';
const event = { uuid: '1', event: '$pageview', properties: {} };

test.each(['EXCLUIR-CONTA', 'Excluir-Conta', 'excluir-conta/?origem=perfil', 'login', 'autorizar'])(
    'descarta eventos na página sensível %s',
    (path) => expect(filterPostHogEvent(event, home + path)).toBeNull()
);

test.each(['$current_url', '$referrer'])('descarta eventos com URL sensível em %s', (key) => {
    const properties = { [key]: '/excluir-conta' };
    expect(filterPostHogEvent({ ...event, properties }, home)).toBeNull();
});

test('preserva o evento de uma rota com nome parecido', () => {
    expect(filterPostHogEvent(event, home + 'excluir-conta-ajuda')).toBe(event);
});

test('ignora URL inválida sem deixar de verificar a origem', () => {
    const invalid = { ...event, properties: { $current_url: 'https://[' } };
    expect(filterPostHogEvent(invalid, home)).toBe(invalid);
    const properties = { ...invalid.properties, $referrer: '/excluir-conta' };
    expect(filterPostHogEvent({ ...event, properties }, home)).toBeNull();
});
