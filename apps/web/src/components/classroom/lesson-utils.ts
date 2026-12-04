import { CircleCheck, CircleDashed, CircleSlash, CircleX } from 'lucide-react';

export const LESSON_VIEW = {
    presente: { icon: CircleCheck, color: 'ui-presence-text text-primary', name: 'Presença' },
    falta: { icon: CircleX, color: 'text-destructive', name: 'Falta' },
    nao_registrada: { icon: CircleDashed, color: 'text-muted-foreground', name: 'Não registrada' },
    cancelada: { icon: CircleSlash, color: 'text-muted-foreground', name: 'Aula cancelada' }
} as const;
