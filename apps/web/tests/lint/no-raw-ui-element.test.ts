import { describe, expect, test } from 'bun:test';
import { resolve } from 'node:path';

const REPO_ROOT = resolve(import.meta.dir, '../../../..');

type LintDiagnostic = {
    code?: string;
    message?: string;
};

function lint(code: string, filename = 'apps/web/src/components/Sample.tsx') {
    const result = Bun.spawnSync(
        ['bun', 'lint', '--no-script', '--stdin', `--stdin-filename=${filename}`, '--format=json'],
        {
            cwd: REPO_ROOT,
            stdin: new TextEncoder().encode(code)
        }
    );
    const parsed: { diagnostics?: LintDiagnostic[] } = JSON.parse(result.stdout.toString());
    return (parsed.diagnostics ?? []).filter((item) => item.code === 'followw(no-raw-ui-element)');
}

describe('followw/no-raw-ui-element', () => {
    test('bloqueia elementos de formulário e controle nativos fora de components/ui', () => {
        const code = `
export function Demo() {
    return (
        <fieldset>
            <legend>Filtro</legend>
            <label htmlFor="a">Nome</label>
            <input id="a" />
            <select><option>1</option></select>
            <textarea />
            <button type="button">Enviar</button>
            <progress value={50} max={100} />
            <dialog />
            <hr />
        </fieldset>
    );
}
`;
        const errors = lint(code);
        expect(errors).toHaveLength(10);
    });

    test('permite componentes do shadcn e elementos estruturais comuns', () => {
        const code = `
export function Demo() {
    return (
        <div>
            <span>Texto</span>
            <output>Status</output>
            <Button>Ok</Button>
            <Input />
            <Select />
            <Textarea />
        </div>
    );
}
`;
        expect(lint(code)).toHaveLength(0);
    });

    test('permite elementos nativos em components/ui e em tests', () => {
        const code = 'export const Demo = () => <input />;';
        expect(lint(code, 'apps/web/src/components/ui/input.tsx')).toHaveLength(0);
        expect(lint(code, 'apps/web/tests/sample.test.tsx')).toHaveLength(0);
    });
});
