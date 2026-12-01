import type {
    EvaluationTarget,
    EvaluationComment
} from '../../../src/lib/institutional-evaluation.ts';
import type { Classroom } from '../../../src/queries/classrooms.ts';
import type { InstitutionalQuestionnaire } from '../../../src/queries/institutional-evaluations.ts';

export function target(instructor = 'Ana', classroomId = 12, code = 'FGA0001'): EvaluationTarget {
    const choices = [
        ...Array.from({ length: 11 }, (_, value) => ({
            value: String(value),
            label: String(value)
        })),
        { value: '-1', label: 'N/A' }
    ];
    return {
        classroom_sigaa_id: classroomId,
        classroom_label: `${code} - T01`,
        instructor,
        questions: Array.from({ length: 9 }, (_, index) => ({
            field: `p_${instructor}_${index}`,
            prompt: `Pergunta ${index + 1}`,
            choices,
            answer: null
        }))
    };
}

export function comment(overrides: Partial<EvaluationComment> = {}): EvaluationComment {
    return {
        field: 'obs_20',
        label: 'FGA0002 - Bia, Carlos',
        text: null,
        instructor_field: 'opcao_20',
        instructor_answer: '-1',
        instructor_choices: [
            { value: '-1', label: 'Todos' },
            { value: '20', label: 'Bia' },
            { value: '21', label: 'Carlos' }
        ],
        ...overrides
    };
}

export function questionnaire(): InstitutionalQuestionnaire {
    return {
        evaluation: {
            sigaa_id: 7,
            semester: '2026.2',
            title: 'Avaliação da docência',
            respondent_profile: 'Graduação',
            distance_learning: false,
            response_starts_on: '2026-11-19',
            response_ends_on: '2027-01-31',
            answered: false
        },
        instructions: 'Orientações originais do SIGAA',
        targets: [target(), target('Bia', 20, 'FGA0002'), target('Carlos', 20, 'FGA0002')],
        comments: [
            comment({
                field: 'obs_12',
                label: 'FGA0001 - Ana',
                instructor_field: null,
                instructor_answer: null,
                instructor_choices: []
            }),
            comment(),
            comment({
                field: 'geral',
                label: 'Comentários gerais',
                instructor_field: null,
                instructor_answer: null,
                instructor_choices: []
            })
        ]
    };
}

export function classrooms(): Classroom[] {
    return [
        {
            id: 'a',
            sigaa_id: 12,
            number: '01',
            semester: '2026.2',
            current: true,
            subject: { code: 'FGA0001', name: 'Algoritmos' },
            professors: [{ siape: null, email: null, name: 'Ana', photo: '/ana.jpg' }]
        },
        {
            id: 'b',
            sigaa_id: 20,
            number: '02',
            semester: '2026.2',
            current: true,
            subject: { code: 'FGA0002', name: 'Estruturas de Dados' },
            professors: [
                { siape: null, email: null, name: 'Bia', photo: null },
                { siape: null, email: null, name: 'Carlos', photo: '/carlos.jpg' }
            ]
        }
    ];
}
