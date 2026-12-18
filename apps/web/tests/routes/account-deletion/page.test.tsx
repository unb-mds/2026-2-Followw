import { expect, test } from 'bun:test';

import { createDeletionFixture } from './helpers';

const fixture = createDeletionFixture();

test('explica o que apaga, o que mantém e que este dispositivo será desconectado', async () => {
    const page = await fixture.render();
    expect(await page.findByRole('heading', { name: 'Confirmar exclusão' })).toBeTruthy();
    expect(page.getByRole('heading', { name: 'O que será apagado' })).toBeTruthy();
    expect(page.getByRole('heading', { name: 'O que será mantido' })).toBeTruthy();
    expect(
        page.getByText(
            /Dados visíveis para outros usuários, como nome, matrícula, foto, e-mail, curso/
        )
    ).toBeTruthy();
    expect(page.getByText(/emblemas e preferências/)).toBeTruthy();
    expect(page.getByText(/emblemas apagados não poderão ser recuperados/)).toBeTruthy();
    expect(page.getByText(/desconectado deste dispositivo/)).toBeTruthy();
    expect(page.getByText(/não afeta sua conta do SIGAA/)).toBeTruthy();
    expect(page.getByText('Estudante · Matrícula 251000000')).toBeTruthy();
    expect(fixture.requests.every((request) => new URL(request.url).pathname === '/api/me')).toBe(
        true
    );
});

test('avisa sobre aplicativos conectados e os criados pela pessoa', async () => {
    const page = await fixture.render();
    expect(await page.findByText('Aplicativos')).toBeTruthy();
    expect(page.getByText(/aplicativos conectados ao Followw, pode perder o acesso/)).toBeTruthy();
    expect(page.getByText(/criados por você serão removidos/)).toBeTruthy();
});

test('orienta quem nunca entrou e oferece login com retorno à exclusão', async () => {
    fixture.user = null;
    const page = await fixture.render();
    expect(await page.findByRole('heading', { name: 'Você não está conectado' })).toBeTruthy();
    expect(page.getByText(/Se você nunca entrou/)).toBeTruthy();
    const link = page.getByRole('link', { name: 'Entrar para excluir meus dados' });
    const url = new URL(link.getAttribute('href')!, 'http://localhost');
    expect(url.pathname).toBe('/login');
    expect(url.searchParams.get('returnTo')).toBe('/excluir-conta');
    expect(page.queryByRole('checkbox')).toBeNull();
    expect(fixture.deletions).toHaveLength(0);
});

test('apresenta erro recuperável ao falhar a consulta da sessão', async () => {
    fixture.sessionFailure = true;
    const page = await fixture.render();
    const retry = await page.findByRole('button', { name: 'Tentar novamente' });
    expect(page.queryByRole('checkbox')).toBeNull();
    fixture.sessionFailure = false;
    await fixture.dom.testing.act(async () => fixture.dom.testing.fireEvent.click(retry));
    expect(await page.findByRole('heading', { name: 'Confirmar exclusão' })).toBeTruthy();
});
