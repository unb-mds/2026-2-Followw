import { describe, expect, mock, test } from 'bun:test';

import { LinkOptions } from '#/components/auth/LinkChooser';

import { useDom } from '../../helpers/dom';

const dom = useDom();

const link = (id: string, supported: boolean) => ({
    id,
    kind: supported ? 'Discente' : 'Docente',
    registration: id,
    description: `CURSO ${id}`,
    active: true,
    supported
});

describe('escolha de vínculo', () => {
    test('avisa qual foi escolhido e trava o que não é suportado', () => {
        const choose = mock();
        const { fireEvent, render } = dom.testing;
        const view = render(
            <LinkOptions
                links={[link('1', true), link('2', false)]}
                pending={false}
                onChoose={choose}
            />
        );

        expect(view.getByRole('button', { name: /CURSO 2/ }).hasAttribute('disabled')).toBe(true);
        fireEvent.click(view.getByRole('button', { name: /CURSO 1/ }));
        expect(choose).toHaveBeenCalledWith('1');
    });
});
