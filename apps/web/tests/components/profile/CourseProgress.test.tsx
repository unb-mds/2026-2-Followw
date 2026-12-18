import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import type { UserProfile } from '#/queries/me';

import { CourseProgress } from '#/components/profile/CourseProgress';

const user: UserProfile = {
    name: 'Discente',
    registration: '202600001',
    photo: null,
    bio: null,
    unit: null,
    course: null,
    entry_semester: null,
    integralization: 31,
    workload: {
        total: 3525,
        pending_mandatory: 1935,
        pending_optional: 480,
        pending_complementary: 0,
        mandatory: null,
        optional: null,
        complementary: null
    },
    period_max_workload: null,
    ira: null,
    mp: null,
    level: 'Graduação'
};

const text = (html: string) => html.replace(/<title>.*?<\/title>/g, '').replace(/<[^>]*>/g, '');

describe('CourseProgress', () => {
    test('zero por cento mantém o anel vazio sem ponto de progresso concluído', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress user={{ ...user, integralization: 0 }} />
        );
        expect(markup).toContain('Integralização do curso: 0%');
        expect(markup).not.toContain('stroke="var(--primary)"');
    });
    test('legenda sem total e acréscimos azuis no percentual e nas horas', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress
                user={{
                    ...user,
                    workload_projection: { mandatory: 60, optional: 0, complementary: 0 }
                }}
            />
        );
        expect(markup).toContain('stroke="var(--forecast)"');
        expect(text(markup)).toContain('Em andamento31%+1,7%1.110h+60h');
    });

    test.each([
        [40.1, 1000, 600, 4, '+0,4%'],
        [40.14, 100000, 59900, 45, '+0,1%'],
        [99.8, 10000, 10, 6, '+0,1%'],
        [99.8, 10000, 10, 10, '+0,2%']
    ])(
        'mostra acréscimos menores que 1%% a partir de %s%% concluídos',
        (integralization, total, pending, hours, label) => {
            const markup = renderToStaticMarkup(
                <CourseProgress
                    user={{
                        ...user,
                        integralization,
                        workload_projection: { mandatory: 0, optional: hours, complementary: 0 },
                        workload: {
                            ...user.workload!,
                            total,
                            pending_mandatory: 0,
                            pending_optional: pending
                        }
                    }}
                />
            );
            expect(text(markup)).toContain(`${integralization.toLocaleString('pt-BR')}%${label}`);
        }
    );
    test('mostra conclusão, total e pendências por categoria com gráfico acessível', () => {
        const markup = renderToStaticMarkup(<CourseProgress user={user} />);
        expect(markup).toContain('Integralização do curso: 31%');
        expect(markup).toContain('1.110h');
        expect(markup).toContain('3.525h');
        expect(markup).not.toContain('Faltam');
        expect(markup).toContain('1.935h pendentes');
        expect(markup).toContain('480h pendentes');
        expect(markup).not.toContain('Em andamento');
        expect(markup).not.toContain('Não exigidas');
    });

    test('mostra concluído sobre o exigido com barra por categoria da matriz', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress
                user={{
                    ...user,
                    workload: {
                        ...user.workload!,
                        mandatory: 2865,
                        optional: 660,
                        complementary: 0
                    }
                }}
            />
        );
        expect(text(markup)).toContain('930h / 2.865h');
        expect(text(markup)).toContain('180h / 660h');
        expect(text(markup)).toContain('Não exigido');
        expect(markup.match(/style="width:/g)).toHaveLength(2);
    });

    test('prevê obrigatórias e optativas com as horas em andamento ao lado das concluídas', () => {
        const matrix = {
            ...user,
            workload: { ...user.workload!, mandatory: 2865, optional: 660, complementary: 0 }
        };
        const without = renderToStaticMarkup(<CourseProgress user={matrix} />);
        const markup = renderToStaticMarkup(
            <CourseProgress
                user={{
                    ...matrix,
                    workload_projection: { mandatory: 60, optional: 60, complementary: 0 }
                }}
            />
        );
        const forecasts = [...markup.matchAll(/bg-forecast" style="width:([\d.]+)%/g)];
        expect(forecasts.map(([, width]) => Number(width))).toEqual([
            ((930 + 60) / 2865) * 100,
            ((180 + 60) / 660) * 100
        ]);
        expect(text(without)).toContain('930h / 2.865h');
        expect(text(markup)).toContain('1.110h+120h');
        expect(text(markup)).toContain('930h +60h / 2.865h');
        expect(text(markup)).toContain('180h +60h / 660h');
    });

    test('sem projeção da API não desenha previsão nas categorias', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress
                user={{
                    ...user,
                    integralization: null,
                    workload: { ...user.workload!, mandatory: 2865, optional: 660 }
                }}
            />
        );
        expect(markup).not.toContain('bg-forecast');
        expect(markup).not.toContain('Em andamento');
    });

    test('mantém a integralização sem estimar horas quando a carga está ausente', () => {
        const markup = renderToStaticMarkup(<CourseProgress user={{ ...user, workload: null }} />);
        expect(markup).toContain('31%');
        expect(markup).not.toContain('concluídas');
        expect(markup).not.toContain('Faltam');
        expect(markup).not.toContain('Obrigatórias');
    });

    test('mostra as horas sem inventar percentual quando não há integralização', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress user={{ ...user, integralization: null }} />
        );
        expect(markup).toContain('1.110h');
        expect(markup).not.toContain('<svg');
        expect(markup).not.toContain('role="img"');
    });

    test('preserva as pendências sem exibir horas concluídas negativas', () => {
        const markup = renderToStaticMarkup(
            <CourseProgress user={{ ...user, workload: { ...user.workload!, total: 100 } }} />
        );
        expect(markup).toContain('Total do currículo');
        expect(markup).toContain('100h');
        expect(markup).not.toContain('concluídas');
        expect(markup).not.toContain('Faltam');
    });
});
