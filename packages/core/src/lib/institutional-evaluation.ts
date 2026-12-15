import type { Classroom } from '../queries/classrooms.ts';
import type {
    EvaluationAnswers,
    InstitutionalEvaluation,
    InstitutionalQuestionnaire
} from '../queries/institutional-evaluations.ts';

export type EvaluationTarget = InstitutionalQuestionnaire['targets'][number];
export type EvaluationComment = InstitutionalQuestionnaire['comments'][number];
export type AnswersChange = (patch: EvaluationAnswers) => void;

/** Avaliações com o período de resposta aberto em `today` (`AAAA-MM-DD`). */
export function openEvaluations(evaluations: InstitutionalEvaluation[], today: string) {
    return evaluations.filter(
        (item) => item.response_starts_on <= today && today <= item.response_ends_on
    );
}

/** Avaliações com o período de resposta aberto em `today` (`AAAA-MM-DD`) e ainda sem resposta. */
export function availableEvaluations(evaluations: InstitutionalEvaluation[], today: string) {
    return openEvaluations(evaluations, today).filter((item) => !item.answered);
}

export function updateAnswers(
    questionnaire: InstitutionalQuestionnaire,
    edits: EvaluationAnswers,
    patch: EvaluationAnswers
) {
    const originals = new Map<string, string | null>();
    for (const target of questionnaire.targets)
        for (const question of target.questions) originals.set(question.field, question.answer);
    for (const comment of questionnaire.comments) {
        originals.set(comment.field, comment.text);
        if (comment.instructor_field)
            originals.set(comment.instructor_field, comment.instructor_answer);
    }
    const next = { ...edits };
    for (const [field, value] of Object.entries(patch)) {
        if (!originals.has(field)) continue;
        if ((value ?? '') === (originals.get(field) ?? '')) delete next[field];
        else next[field] = value || null;
    }
    return next;
}

export function fieldValue(edits: EvaluationAnswers, field: string, original: string | null) {
    return (Object.hasOwn(edits, field) ? edits[field] : original) ?? '';
}

type EvaluationQuestion = EvaluationTarget['questions'][number];

// Enunciado sem a numeração da origem e com o docente tratado de forma neutra.
export function questionPrompt(question: EvaluationQuestion) {
    return question.prompt
        .replace(/^\s*(?:\d+(?:\.\d+)+\.?|\d+[.)])\s+/u, '')
        .replaceAll('A professora / O professor', 'O docente')
        .replaceAll('da professora / do professor', 'do docente');
}

// Rótulo da opção escolhida, ou undefined quando não há resposta.
export function answerLabel(question: EvaluationQuestion, edits: EvaluationAnswers) {
    const value = fieldValue(edits, question.field, question.answer);
    return value === ''
        ? undefined
        : question.choices.find((choice) => choice.value === value)?.label;
}

export function answeredQuestions(target: EvaluationTarget, edits: EvaluationAnswers) {
    return target.questions.filter(
        (question) => fieldValue(edits, question.field, question.answer) !== ''
    ).length;
}

const normalize = (value: string) =>
    value
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLocaleUpperCase('pt-BR');
const subjectCode = (label: string) => label.split(' - ')[0]?.trim();

export function targetDetails(target: EvaluationTarget, classrooms: Classroom[]) {
    const matches = classrooms.filter((item) => item.sigaa_id === target.classroom_sigaa_id);
    const classroom = matches.length === 1 ? matches[0] : undefined;
    const professors =
        classroom?.professors.filter(
            (person) => normalize(person.name) === normalize(target.instructor)
        ) ?? [];
    return {
        photo: professors.length === 1 ? professors[0]?.photo : undefined,
        subject: classroom?.subject.name,
        code: classroom?.subject.code ?? subjectCode(target.classroom_label),
        number: classroom?.number,
        label: classroom
            ? `${classroom.subject.code} · Turma ${classroom.number}`
            : target.classroom_label,
        // nome da matéria quando a turma é conhecida; senão, o rótulo da origem
        title: classroom
            ? `${classroom.subject.name} · Turma ${classroom.number}`
            : target.classroom_label
    };
}

// Só vincula o rótulo da origem quando código e conjunto de docentes identificam uma única turma.
export function commentClassroom(comment: EvaluationComment, targets: EvaluationTarget[]) {
    const separator = comment.label.indexOf(' - ');
    if (separator < 0) return undefined;
    const code = normalize(comment.label.slice(0, separator));
    const names = comment.label
        .slice(separator + 3)
        .split(',')
        .map(normalize)
        .toSorted();
    const groups = new Map<number, EvaluationTarget[]>();
    for (const target of targets) {
        const group = groups.get(target.classroom_sigaa_id) ?? [];
        group.push(target);
        groups.set(target.classroom_sigaa_id, group);
    }
    const matches = [...groups].filter(([, group]) => {
        const instructors = group.map((target) => normalize(target.instructor)).toSorted();
        return (
            group.every(
                (target) => normalize(subjectCode(target.classroom_label) ?? '') === code
            ) &&
            new Set(instructors).size === instructors.length &&
            names.length === instructors.length &&
            names.every((name, index) => name === instructors[index])
        );
    });
    return matches.length === 1 ? matches[0]?.[0] : undefined;
}

// Valor da opção "Todos" do SIGAA, que compartilha o comentário com os docentes da turma.
export function commentRecipient(comment: EvaluationComment) {
    const choices = comment.instructor_choices?.filter((choice) => choice.label === 'Todos') ?? [];
    return choices.length === 1 ? choices[0]?.value : undefined;
}

export function commentTargets(comment: EvaluationComment, targets: EvaluationTarget[]) {
    const classroomId = commentClassroom(comment, targets);
    if (classroomId === undefined) return [];
    const group = targets.filter((target) => target.classroom_sigaa_id === classroomId);
    if (!comment.instructor_field) return group.length === 1 ? group : [];
    return commentRecipient(comment) === undefined ? [] : group;
}
