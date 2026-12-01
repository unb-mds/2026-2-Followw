import { activeNavIndex, restaurantTabHref, showsNavigation } from '@/lib/navigation';

test('marca a aba da rota', () => {
    expect(activeNavIndex('/')).toBe(0);
    expect(activeNavIndex('/turmas')).toBe(1);
    expect(activeNavIndex('/ru')).toBe(2);
    expect(activeNavIndex('/perfil')).toBe(4);
    expect(activeNavIndex('/turmas/9001')).toBe(-1);
});

test('só as abas mostram a barra; telas de detalhe a escondem como no web', () => {
    for (const path of ['/', '/turmas', '/ru', '/buscar', '/perfil'])
        expect(showsNavigation(path)).toBe(true);
    for (const path of [
        '/login',
        '/cursos/123',
        '/turmas/1',
        '/turmas/1/plano-de-ensino',
        '/professores/1',
        '/configuracoes',
        '/perfil/simulador',
        '/excluir-conta',
        '/avaliacao-institucional',
        '/avaliacao-institucional/1',
        '/rota-inexistente'
    ])
        expect(showsNavigation(path)).toBe(false);
});

test('tocar no RU já aberto pede a carteirinha', () => {
    expect(restaurantTabHref('/')).toBe('/ru');
    expect(restaurantTabHref('/ru')).toEqual({ pathname: '/ru', params: { carteirinha: '1' } });
});
