import { expect, test } from 'bun:test';

import { progressSummary } from '../../../src/lib/profile.ts';

const user = {
    integralization: 30,
    workload: {
        total: 1000,
        pending_mandatory: 400,
        pending_optional: 200,
        pending_complementary: 100,
        mandatory: 600,
        optional: 300,
        complementary: 100
    },
    workload_projection: { mandatory: 60, optional: 90, complementary: 30 }
};

test('soma os ganhos das três categorias sem alterar o progresso do SIGAA', () => {
    const summary = progressSummary(user);
    expect(summary.hoursGain).toBe(180);
    expect(summary.projected).toBe(48);
    expect(summary.percentGain).toBe(18);
    expect(summary.integralization).toBe(30);
    expect(summary.progress?.completed).toBe(300);
    expect(summary.categories?.map((category) => category.projected)).toEqual([60, 90, 30]);
});

test('sem integralização exibe as horas da API sem estimar percentual', () => {
    const summary = progressSummary({ ...user, integralization: null });
    expect(summary.projected).toBeNull();
    expect(summary.hoursGain).toBe(180);
});

test('não projeta percentual sem carga horária válida ou sem ganho', () => {
    expect(progressSummary({ ...user, workload: null }).projected).toBeNull();
    expect(
        progressSummary({ ...user, workload: { ...user.workload, total: 0 } }).projected
    ).toBeNull();
    expect(
        progressSummary({
            ...user,
            workload_projection: { mandatory: 0, optional: 0, complementary: 0 }
        }).projected
    ).toBeNull();
});
