import type { InstitutionalQuestionnaire } from '@followw/core/queries/institutional-evaluations.ts';

import { meQueryOptions } from '@followw/core/queries/me.ts';
import {
    classrooms,
    questionnaire,
    target
} from '@followw/core/tests/lib/institutional-evaluation/fakes.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { EvaluationForm } from '@/components/institutional-evaluation/EvaluationForm';
import { toast } from '@/components/ui/toast';

import { fakeApi } from '../../fakes';

jest.mock('lucide-react-native', () => {
    const icons: object = new Proxy(
        {},
        { get: (_, key) => (key === '__esModule' ? true : 'View') }
    );
    return icons;
});
jest.mock('@/components/ui/icon', () => ({ Icon: 'View' }));
jest.mock('@/components/ui/text', () => ({
    Text: require('react-native').Text,
    TextClassContext: require('react').createContext(undefined)
}));
jest.mock('@/components/ui/toast', () => ({ toast: { add: jest.fn() } }));
jest.mock('@/components/ui/drawer', () => ({
    Drawer: ({ children }: { children: unknown }) => children,
    DrawerContent: () => null,
    useDrawer: () => ({ open: false, setOpen: jest.fn() })
}));
jest.mock('@/components/ConfirmActionDialog', () => {
    const { Pressable, Text } = require('react-native');
    return {
        ConfirmActionDialog: ({
            open,
            title,
            confirmLabel,
            onConfirm
        }: {
            open: boolean;
            title: string;
            confirmLabel: string;
            onConfirm: () => void;
        }) =>
            open ? (
                <Pressable accessibilityLabel={confirmLabel} onPress={onConfirm}>
                    <Text>{title}</Text>
                </Pressable>
            ) : null
    };
});
jest.mock('expo-router', () => ({
    useRouter: () => ({ replace: jest.fn() }),
    usePreventRemove: jest.fn()
}));

const single = (): InstitutionalQuestionnaire => ({
    ...questionnaire(),
    targets: [target()],
    comments: []
});

let eject: (() => void) | undefined;

async function renderForm() {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    queryClient.setQueryData(meQueryOptions.queryKey, { registration: '251000000' } as never);
    const fake = fakeApi((request) =>
        request.method === 'POST'
            ? Response.json({ confirmation: 'Avaliação finalizada com sucesso.' })
            : Response.json(single())
    );
    eject = fake.eject;
    const onProgress = jest.fn();
    await render(
        <QueryClientProvider client={queryClient}>
            <EvaluationForm
                questionnaire={single()}
                classrooms={classrooms()}
                onCheck={async () => true}
                onProgress={onProgress}
            />
        </QueryClientProvider>
    );
    return { api: fake.api, onProgress };
}

const sliders = () => screen.getAllByLabelText(/^Pergunta \d$/);
const answer = (index: number) =>
    fireEvent(sliders()[index], 'accessibilityAction', {
        nativeEvent: { actionName: 'increment' }
    });

const answerAll = () =>
    sliders().reduce<Promise<unknown>>(
        (done, _, index) => done.then(() => answer(index)),
        Promise.resolve()
    );

describe('formulário da avaliação institucional', () => {
    afterEach(() => {
        eject?.();
        jest.clearAllMocks();
    });

    test('sem respostas, salvar e enviar ficam desativados', async () => {
        await renderForm();
        expect(screen.getByText('0 de 9 respostas')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Enviar avaliação' })).toBeDisabled();
    });

    test('responder atualiza o andamento e libera o rascunho', async () => {
        const rendered = await renderForm();
        await answer(0);
        expect(screen.getByText('1 de 9 respostas')).toBeTruthy();
        expect(screen.getByText('Alterações ainda não salvas')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Salvar rascunho' })).toBeEnabled();
        expect(rendered.onProgress).toHaveBeenLastCalledWith((1 / 9) * 100);
    });

    test('salvar o rascunho envia só as respostas alteradas', async () => {
        const { api } = await renderForm();
        await answer(0);
        await fireEvent.press(screen.getByRole('button', { name: 'Salvar rascunho' }));
        await waitFor(() =>
            expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }))
        );
        const [request] = api.requests;
        expect(request.method).toBe('PATCH');
        expect(await request.clone().json()).toEqual({ answers: { p_Ana_0: '0' } });
    });

    test('com tudo respondido, o envio pede confirmação e mostra o comprovante', async () => {
        const { api } = await renderForm();
        await answerAll();
        const send = screen.getByRole('button', { name: 'Enviar avaliação' });
        expect(send).toBeEnabled();
        await fireEvent.press(send);
        await fireEvent.press(screen.getByLabelText('Confirmar envio'));
        await screen.findByText('Avaliação finalizada com sucesso.');
        expect(api.requests.at(-1)?.method).toBe('POST');
    });
});
