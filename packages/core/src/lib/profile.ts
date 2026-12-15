import type { CompletedSubjects } from '../queries/completed-subjects.ts';
import type { CourseCurriculum } from '../queries/curriculum.ts';
import type { components } from '../queries/schema.gen.ts';

import { ApiError } from '../queries/errors.ts';
import { type CurrentSubject, optionalCredit, projectFreeSubjects } from './curriculum/progress.ts';

type UserProfile = components['schemas']['UserProfile'];
type Classroom = components['schemas']['ParticipantClassroom'];

export const MAX_PROFILE_BIO_LENGTH = 1024;

/** Motivo legível de uma edição de perfil recusada pela API. */
export function profileEditRefusal(error: unknown) {
    if (!(error instanceof ApiError)) return null;
    if (error.isTooManyRequests) return 'Muitas tentativas. Aguarde um pouco e tente novamente.';
    if (error.status === 413 || error.status === 422)
        return typeof error.detail === 'string'
            ? error.detail
            : 'Confira os dados e tente novamente.';
    return null;
}

export function truncateProfileBio(text: string) {
    if (text.length <= MAX_PROFILE_BIO_LENGTH) return text;
    return Array.from(text).slice(0, MAX_PROFILE_BIO_LENGTH).join('');
}

const indexFormat = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3
});

export const formatAcademicIndex = (value: number) => indexFormat.format(value);

const HOURS_PER_CREDIT = 15;
const creditFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function creditsLabel(hours: number) {
    const credits = hours / HOURS_PER_CREDIT;
    return `${creditFormat.format(credits)} ${credits === 1 ? 'crédito' : 'créditos'}`;
}

export function curriculumProgress(workload: UserProfile['workload']) {
    if (!workload) return null;
    const { total, pending_mandatory, pending_optional, pending_complementary } = workload;
    const values = [total, pending_mandatory, pending_optional, pending_complementary];
    const pending = pending_mandatory + pending_optional + pending_complementary;
    if (values.some((hours) => !Number.isFinite(hours) || hours < 0) || pending > total)
        return null;
    return { total, pending, completed: total - pending };
}

function currentSubject({ current, status, subject }: Classroom) {
    const { hours } = subject;
    if (!current || (status != null && status !== 'cursando')) return null;
    if (hours == null || !Number.isFinite(hours) || hours <= 0) return null;
    return { ...subject, hours };
}

export function hasCurrentFreeSubject(classrooms: readonly Classroom[]) {
    return classrooms.some((classroom) => currentSubject(classroom)?.kind === 'free');
}

function projectedIntegralization(
    integralization: UserProfile['integralization'],
    progress: ReturnType<typeof curriculumProgress>,
    hours: number
) {
    if (
        hours === 0 ||
        !progress?.total ||
        integralization == null ||
        !Number.isFinite(integralization)
    )
        return null;

    const current = Math.max(0, Math.min(100, integralization));
    const projected = ((progress.completed + hours) / progress.total) * 100;
    return projected > current ? projected : null;
}

export interface ProfileCurriculum {
    matrix?: CourseCurriculum;
    completed?: CompletedSubjects;
}

export function projectedCategoryHours(
    classrooms: readonly Classroom[],
    pendingOptional = 0,
    { matrix, completed }: ProfileCurriculum = {}
) {
    const current = new Map<string, CurrentSubject>();
    for (const classroom of classrooms) {
        const subject = currentSubject(classroom);
        if (subject && !current.has(subject.code)) current.set(subject.code, subject);
    }
    const projection = matrix && completed ? projectFreeSubjects(matrix, completed, current) : null;
    const hours = { mandatory: 0, optional: 0, complementary: 0 };
    for (const subject of current.values()) {
        if (projection?.fulfilled.has(subject.code)) continue;
        if (subject.kind === 'mandatory' || subject.kind === 'optional')
            hours[subject.kind] += subject.hours;
    }
    if (!projection) return hours;
    return {
        mandatory: hours.mandatory + projection.mandatory,
        optional: optionalCredit(
            hours.optional + projection.optional,
            projection.free,
            projection.limit,
            pendingOptional
        ),
        complementary: projection.complementary
    };
}

export const hoursLabel = (hours: number) => `${hours.toLocaleString('pt-BR')}h`;
export const percentLabel = (value: number) =>
    `${value.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;

export interface WorkloadCategory {
    label: string;
    pending: number;
    required: number | null;
    projected: number;
}

export const percentOf = (hours: number, required: number) =>
    Math.min(100, (hours / required) * 100);

export const categoryGain = ({ pending, projected }: WorkloadCategory) =>
    Math.max(0, Math.min(projected, pending));

// largura prevista da barra, só quando avança além do concluído
export function categoryForecast({ pending, required, projected }: WorkloadCategory) {
    if (!required || projected <= 0) return null;
    const completed = Math.max(0, required - pending);
    const forecast = percentOf(completed + projected, required);
    return forecast > percentOf(completed, required) ? forecast : null;
}

export function progressSummary(
    user: Pick<UserProfile, 'integralization' | 'workload'>,
    classrooms: readonly Classroom[],
    curriculum?: ProfileCurriculum
) {
    const { integralization, workload } = user;
    const progress = curriculumProgress(workload);
    const forecast = projectedCategoryHours(
        classrooms,
        workload?.pending_optional,
        progress ? curriculum : undefined
    );
    const categories: WorkloadCategory[] | null = workload && [
        {
            label: 'Obrigatórias',
            pending: workload.pending_mandatory,
            required: workload.mandatory,
            projected: forecast.mandatory
        },
        {
            label: 'Optativas',
            pending: workload.pending_optional,
            required: workload.optional,
            projected: forecast.optional
        },
        {
            label: 'Complementares',
            pending: workload.pending_complementary,
            required: workload.complementary,
            projected: forecast.complementary
        }
    ];
    const hoursGain = categories
        ? categories.reduce((sum, category) => sum + categoryGain(category), 0)
        : 0;
    const projected = projectedIntegralization(integralization, progress, hoursGain);
    const showForecast =
        projected != null || !!categories?.some((category) => categoryForecast(category) != null);
    // acréscimo com uma casa, que só chega a 100% quando conclui o curso
    const percentGain =
        projected == null || integralization == null
            ? null
            : Math.round(
                  Math.min(
                      (projected >= 100 ? 100 : 99.9) - integralization,
                      Math.max(0.1, projected - integralization)
                  ) * 10
              ) / 10;
    return {
        integralization,
        workload,
        progress,
        projected,
        categories,
        showForecast,
        percentGain,
        hoursGain
    };
}

const SEMESTER = /^(\d{4})\.([124])$/;
const termIndex = (match: RegExpMatchArray) => Number(match[1]) * 2 + Math.min(2, Number(match[2]));

// semestres letivos desde o ingresso; o de verão (.4) conta como o .2 anterior
export function coursePeriod(entrySemester: string | null, currentSemester?: string) {
    const entry = entrySemester?.match(SEMESTER);
    const current = currentSemester?.match(SEMESTER);
    if (!entry || !current || entry[2] === '4') return null;
    const period = termIndex(current) - termIndex(entry) + 1;
    return period >= 1 ? period : null;
}

const LOWERCASE_WORDS = new Set(['a', 'as', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'o', 'os']);
const ROMAN_NUMERAL = /^[ivx]+$/;
const SPECIAL_WORDS: Record<string, string> = { unb: 'UnB' };
// início de palavra, inclusive após hífen, apóstrofo, parêntese ou barra
const WORD_START = /(^|[-'’(/])(\p{L})/gu;

// o SIGAA devolve nomes e cursos em caixa alta
export function titleCase(text: string) {
    return text
        .toLocaleLowerCase('pt-BR')
        .split(/\s+/)
        .filter(Boolean)
        .map((word, index) => {
            if (word in SPECIAL_WORDS) return SPECIAL_WORDS[word];
            if (index === 0) return capitalize(word);
            if (LOWERCASE_WORDS.has(word)) return word;
            if (ROMAN_NUMERAL.test(word)) return word.toLocaleUpperCase('pt-BR');
            return capitalize(word);
        })
        .join(' ');
}

function capitalize(word: string) {
    return word.replace(
        WORD_START,
        (_, start, letter) => start + letter.toLocaleUpperCase('pt-BR')
    );
}

export interface AcademicIndex {
    label: string;
    description: string;
    value: string;
}

export function academicIndexes(user: Pick<UserProfile, 'ira' | 'mp'>): AcademicIndex[] {
    const indexes = [
        { label: 'IRA', description: 'Índice de rendimento acadêmico', value: user.ira },
        { label: 'MP', description: 'Média ponderada', value: user.mp }
    ];
    return indexes.flatMap(({ value, ...index }) =>
        value == null ? [] : [{ ...index, value: formatAcademicIndex(value) }]
    );
}

// o SIGAA nomeia como "CAMPUS: FACULDADE - BRASÍLIA"; fica a sigla e o trecho antes de ":"
export function unitLabel(unit: { code?: string | null; name: string }): string {
    const name = titleCase(
        unit.name
            .split(':')[0]
            .replace(/\s*-\s*BRAS[IÍ]LIA/gi, '')
            .trim()
    );
    return unit.code ? `${unit.code} · ${name}` : name;
}
