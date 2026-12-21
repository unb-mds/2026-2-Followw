import { expect, test } from 'bun:test';

import { Portrait } from '#/components/wrapped/effects';

import { useDom } from '../../helpers/dom';

const dom = useDom();

test('decodifica a foto do retrato de forma síncrona para a primeira captura', () => {
    const { container } = dom.testing.render(<Portrait name="Ana Silva" photo="/imagem?url=ana" />);
    const image = container.querySelector('img');

    expect(image?.getAttribute('decoding')).toBe('sync');
});
