import { expect, test } from 'bun:test';

import { SemesterProgress } from '#/components/home/SemesterProgress';

import { useDom } from '../../helpers/dom';

const dom = useDom();

test('preenche o fundo do card conforme o progresso e anuncia a porcentagem', async () => {
    const view = dom.testing.render(
        <SemesterProgress percent={25} remaining={90} countdownLabel="até o fim das aulas" />
    );
    const progress = view.getByRole('progressbar', { name: 'Progresso do período de aulas' });
    const fill = view.container.querySelector<HTMLElement>('[aria-hidden="true"]');
    expect(progress.getAttribute('max')).toBe('100');
    expect(progress.getAttribute('value')).toBe('25');
    expect(fill?.style.transform).toBe('scaleX(0.25)');

    view.rerender(
        <SemesterProgress percent={100} remaining={0} countdownLabel="Último dia de aulas" />
    );
    expect(progress.getAttribute('value')).toBe('100');
    await dom.testing.waitFor(() => expect(fill?.style.transform).toBe('scaleX(1)'));
});
