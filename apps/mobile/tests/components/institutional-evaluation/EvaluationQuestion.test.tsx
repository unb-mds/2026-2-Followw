import { target } from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { EvaluationQuestion } from '@/components/institutional-evaluation/EvaluationQuestion';

jest.mock('lucide-react-native', () => ({ Check: 'View', ChevronDown: 'View' }));
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/text', () => ({
    Text: require('react-native').Text,
    TextClassContext: require('react').createContext(undefined)
}));
jest.mock('@/components/ui/drawer', () => ({
    Drawer: ({ children }: { children: unknown }) => children,
    DrawerContent: () => null,
    useDrawer: () => ({ open: false, setOpen: jest.fn() })
}));

const question = target().questions[0];

async function renderQuestion(value: string, onChange = jest.fn()) {
    await render(
        <EvaluationQuestion
            question={question}
            index={0}
            value={value}
            onChange={onChange}
            disabled={false}
        />
    );
    return onChange;
}

const slider = () => screen.getByLabelText('Pergunta 1');

describe('pergunta da avaliação institucional', () => {
    test('mostra o enunciado e o traço quando não há resposta', async () => {
        await renderQuestion('');
        expect(screen.getByText('Pergunta 1')).toBeTruthy();
        expect(screen.getByText('–')).toBeTruthy();
        expect(slider().props.accessibilityValue).toMatchObject({ text: 'Sem resposta' });
        expect(screen.queryByLabelText('Limpar resposta: Pergunta 1')).toBeNull();
    });

    test('ajustar o controle sem resposta começa pela nota zero', async () => {
        const onChange = await renderQuestion('');
        await fireEvent(slider(), 'accessibilityAction', {
            nativeEvent: { actionName: 'increment' }
        });
        expect(onChange).toHaveBeenCalledWith({ [question.field]: '0' });
    });

    test('incrementar e decrementar andam de uma em uma nota', async () => {
        const onChange = await renderQuestion('5');
        expect(screen.getByText('5')).toBeTruthy();
        await fireEvent(slider(), 'accessibilityAction', {
            nativeEvent: { actionName: 'increment' }
        });
        await fireEvent(slider(), 'accessibilityAction', {
            nativeEvent: { actionName: 'decrement' }
        });
        expect(onChange.mock.calls).toEqual([
            [{ [question.field]: '6' }],
            [{ [question.field]: '4' }]
        ]);
    });

    test('não se aplica grava o N/A e trava o controle', async () => {
        const onChange = await renderQuestion('');
        await fireEvent.press(screen.getByLabelText('Não se aplica: Pergunta 1'));
        expect(onChange).toHaveBeenCalledWith({ [question.field]: '-1' });
    });

    test('resposta N/A aparece no lugar da nota', async () => {
        await renderQuestion('-1');
        expect(screen.getByText('N/A')).toBeTruthy();
        expect(slider().props.accessibilityValue).toMatchObject({ text: 'Não se aplica' });
    });

    test('limpar apaga a resposta', async () => {
        const onChange = await renderQuestion('7');
        await fireEvent.press(screen.getByLabelText('Limpar resposta: Pergunta 1'));
        expect(onChange).toHaveBeenCalledWith({ [question.field]: '' });
    });

    test('perguntas fora da escala de 0 a 10 usam a lista de opções', async () => {
        const choices = [
            { value: 'a', label: 'Sim' },
            { value: 'b', label: 'Não' }
        ];
        await render(
            <EvaluationQuestion
                question={{ ...question, choices }}
                index={0}
                value="a"
                onChange={jest.fn()}
                disabled={false}
            />
        );
        expect(screen.getByLabelText('Pergunta 1').props.accessibilityRole).toBe('button');
        expect(screen.getByText('Sim')).toBeTruthy();
    });
});
