import { addDays, nowInBrasilia, weekDays } from '@followw/core/lib/schedule.ts';
import { afterEach, beforeEach, expect, setSystemTime, test } from 'bun:test';

import { Route } from '#/routes/_app/index';

import { useDom } from '../../helpers/dom';
import { appPage } from './helpers';

const dom = useDom();
const CLASS_DAY = new Date('2026-10-20T12:00:00-03:00');
const fullDay = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC'
});

beforeEach(() => setSystemTime(CLASS_DAY));
afterEach(() => setSystemTime());

async function render() {
    const now = nowInBrasilia();
    const page = appPage({ route: Route, path: '/', url: '/', loaderData: { now } });
    await page.router.load();
    return { now, view: dom.testing.render(page.element) };
}

// consulta pelo render: o `screen` fica preso ao document do primeiro arquivo da suíte
const bar = (view: Awaited<ReturnType<typeof render>>['view']) =>
    view.queryByRole('toolbar', { name: 'Dia selecionado' });

test('início no dia atual não mostra o atalho para hoje', async () => {
    const { view } = await render();
    expect(bar(view)).toBeNull();
});

test('ao escolher outro dia da semana mostra o atalho e volta para hoje', async () => {
    const { now, view } = await render();
    const otherDate =
        weekDays(now.date).find((day) => day.date !== now.date)?.date ?? addDays(now.date, 1);
    const other = fullDay.format(new Date(`${otherDate}T00:00:00Z`));
    dom.testing.fireEvent.click(view.getByTitle('Mostrar dias da semana'));
    const picker = view.getByLabelText('Escolher dia');
    const classes = view.getByRole('heading', { name: 'Aulas do dia' }).closest('section');
    expect(picker.nextElementSibling).toBe(classes);
    dom.testing.fireEvent.click(view.getByRole('button', { name: other }));
    expect(view.getByRole('button', { name: other }).getAttribute('aria-pressed')).toBe('true');
    dom.testing.fireEvent.click(await view.findByRole('button', { name: 'Voltar para hoje' }));
    expect(view.getByRole('button', { name: other }).getAttribute('aria-pressed')).toBe('false');
    await dom.testing.waitFor(() => expect(bar(view)).toBeNull());
});
