import { expect, test } from 'bun:test';

import { useDom } from '../helpers/dom';

const dom = useDom();

test.each([
    ['Instagram', 'Abrir Instagram', 'https://www.instagram.com/followwunb/', 'Siga o @followwunb'],
    [
        'GitHub',
        'Abrir GitHub',
        'https://github.com/unb-mds/2026-2-Followw',
        'O GitHub é a plataforma'
    ],
    ['Problemas e sugestões', 'Enviar mensagem', 'https://ig.me/m/followwunb', 'Não envie senhas']
])('pede confirmação antes de abrir %s e permite cancelar', async (name, action, href, message) => {
    const { FollowwFooter, ReportProblem } = await import('#/components/FollowwLinks');
    const { render, within, fireEvent, waitFor } = dom.testing;
    const page = render(
        <>
            <FollowwFooter />
            <ReportProblem />
        </>
    );
    expect(page.queryByRole('link')).toBeNull();
    fireEvent.click(page.getByRole('button', { name }));
    const dialog = await page.findByRole('dialog');
    expect(dialog.textContent).toContain(message);
    const link = within(dialog).getByRole('link', { name: new RegExp(action) });
    expect(link.getAttribute('href')).toBe(href);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    if (action === 'Enviar mensagem') {
        expect(dialog.textContent).toContain('tem uma sugestão?');
        const profile = within(dialog).getByRole('link', {
            name: '@followwunb (abre em nova aba)'
        });
        expect(profile.getAttribute('href')).toBe('https://www.instagram.com/followwunb/');
        expect(profile.getAttribute('target')).toBe('_blank');
        expect(profile.getAttribute('rel')).toBe('noopener noreferrer');
    }
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
});
