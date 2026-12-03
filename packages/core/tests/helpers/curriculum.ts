import type { CompletedSubject, CompletedSubjects } from '../../src/queries/completed-subjects.ts';
import type { CourseCurriculum, CurriculumSubject } from '../../src/queries/curriculum.ts';

type Codes = string[][] | null;
const REQUIREMENTS = [
    'prerequisites',
    'corequisites',
    'equivalences',
    'curriculum_prerequisites',
    'curriculum_corequisites',
    'offered_equivalences'
] as const;
export type RawSubject = Omit<CurriculumSubject, (typeof REQUIREMENTS)[number]> &
    Partial<Record<(typeof REQUIREMENTS)[number], Codes>>;
const WORKLOADS = [
    'total_workload',
    'required_workload',
    'optional_min_workload',
    'complementary_min_workload',
    'elective_max_workload'
] as const;
export interface RawCurriculum
    extends
        Omit<
            CourseCurriculum,
            'periods' | 'complementary' | 'degree' | 'modality' | (typeof WORKLOADS)[number]
        >,
        Partial<Pick<CourseCurriculum, (typeof WORKLOADS)[number]>> {
    periods: { period: number; subjects: RawSubject[] }[];
    complementary?: RawSubject[];
    degree?: string | null;
    modality?: string | null;
}

/** Resposta da API com requisitos por código, nomeados pelas matérias da matriz e por `names`. */
export function curriculum(
    { periods, complementary = [], ...rest }: RawCurriculum,
    names: Record<string, string> = {}
): CourseCurriculum {
    const catalog = new Map([
        ...[...periods.flatMap((block) => block.subjects), ...complementary].flatMap((item) =>
            item.name ? [[item.code, item.name] as const] : []
        ),
        ...Object.entries(names)
    ]);
    const named = (groups: Codes | undefined) =>
        groups == null
            ? groups
            : groups.map((group) =>
                  group.map((code) => {
                      const name = catalog.get(code);
                      return { code, subject: name === undefined ? null : { code, name } };
                  })
              );
    const subject = (item: RawSubject): CurriculumSubject => ({
        ...item,
        prerequisites: named(item.prerequisites),
        corequisites: named(item.corequisites),
        equivalences: named(item.equivalences),
        curriculum_prerequisites: named(item.curriculum_prerequisites),
        curriculum_corequisites: named(item.curriculum_corequisites),
        offered_equivalences: named(item.offered_equivalences)
    });
    return {
        degree: 'Bacharelado',
        modality: 'Presencial',
        total_workload: null,
        required_workload: null,
        optional_min_workload: null,
        complementary_min_workload: null,
        elective_max_workload: null,
        ...rest,
        periods: periods.map(({ period, subjects }) => ({
            period,
            subjects: subjects.map(subject)
        })),
        complementary: complementary.map(subject)
    };
}

/** Matérias concluídas como o `/me/subjects` devolve: código -> status e carga. */
export function completed(
    status: CompletedSubject['status'],
    ...codes: (string | [string, number | null])[]
): CompletedSubjects {
    return Object.fromEntries(
        codes.map((item) => {
            const [code, hours] = typeof item === 'string' ? [item, 60] : item;
            return [code, { status, hours }];
        })
    );
}
