import type { ScheduledClass } from '@followw/core/lib/schedule.ts';

import { plural } from '@followw/core/lib/plural.ts';

type Lesson = ScheduledClass<{ classroom: { subject: { name: string } } }>;

export function firstName(name: string): string {
    const [first = ''] = name.trim().toLocaleLowerCase('pt-BR').split(/\s+/);
    return first.charAt(0).toLocaleUpperCase('pt-BR') + first.slice(1);
}

/** Resume o dia em uma frase para o banner da home. */
export function daySummary(classes: Lesson[], isToday: boolean, label: string): string {
    if (classes.length === 0)
        return isToday
            ? 'Nenhuma aula hoje. Aproveite o dia!'
            : `Nenhuma aula em ${label.toLowerCase()}.`;
    if (!isToday) return `${plural(classes.length, 'aula', 'aulas')} em ${label.toLowerCase()}.`;

    const current = classes.find(({ status }) => status === 'in_progress');
    if (current) return `Em andamento: ${current.item.classroom.subject.name}.`;
    const next = classes.find(({ status }) => status === 'next');
    if (next) return `Próxima aula às ${next.start}: ${next.item.classroom.subject.name}.`;
    return classes.length === 1
        ? 'Sua aula de hoje já terminou.'
        : `Suas ${classes.length} aulas de hoje já terminaram.`;
}
