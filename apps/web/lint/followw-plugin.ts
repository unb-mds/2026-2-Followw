import type { ESTree, Node, Plugin, Rule } from '@oxlint/plugins';

const isConcat = (node: ESTree.Expression | ESTree.JSXEmptyExpression) =>
    (node.type === 'TemplateLiteral' && node.expressions.length > 0) ||
    (node.type === 'BinaryExpression' && node.operator === '+');

const noClassNameConcat: Rule = {
    meta: {
        type: 'suggestion',
        messages: { concat: 'Use cn(...) em vez de concatenar classes.' }
    },
    create(context) {
        return {
            JSXAttribute(node) {
                if (node.name.type !== 'JSXIdentifier' || node.name.name !== 'className') return;
                const value = node.value;
                if (value?.type === 'JSXExpressionContainer' && isConcat(value.expression)) {
                    context.report({ node: value.expression, messageId: 'concat' });
                }
            }
        };
    }
};

const EMAIL_PATTERN = /mailto:|[\w.+-]+@[\w-]+\.[a-z]{2,}/i;

const noHardcodedEmail: Rule = {
    meta: {
        type: 'suggestion',
        messages: { email: 'Use EMAILS e mailto de @followw/core/lib/contact.ts.' }
    },
    create(context) {
        const check = (node: Node, text: string) => {
            if (EMAIL_PATTERN.test(text)) context.report({ node, messageId: 'email' });
        };
        return {
            Literal(node) {
                if (typeof node.value === 'string') check(node, node.value);
            },
            TemplateElement(node) {
                check(node, node.value.cooked ?? node.value.raw);
            },
            JSXText(node) {
                check(node, node.value);
            }
        };
    }
};

const SHADCN_REPLACEMENTS: Record<string, string> = {
    button: 'Button (#/components/ui/button)',
    input: 'Input, Checkbox, Switch, RadioGroup ou Slider (#/components/ui/*)',
    select: 'Select (#/components/ui/select)',
    textarea: 'Textarea (#/components/ui/textarea)',
    label: 'Label (#/components/ui/label)',
    fieldset: 'FieldSet (#/components/ui/field)',
    legend: 'FieldLegend (#/components/ui/field)',
    progress: 'Progress (#/components/ui/progress)',
    dialog: 'Dialog ou AlertDialog (#/components/ui/dialog)',
    hr: 'Separator (#/components/ui/separator)'
};

const noRawUiElement: Rule = {
    meta: {
        type: 'suggestion',
        messages: {
            rawElement: 'Use o componente padronizado {{replacement}} em vez de <{{tag}}> nativo.'
        }
    },
    create(context) {
        return {
            JSXOpeningElement(node) {
                if (node.name.type !== 'JSXIdentifier') return;
                const tag = node.name.name;
                if (!Object.hasOwn(SHADCN_REPLACEMENTS, tag)) return;
                context.report({
                    node: node.name,
                    messageId: 'rawElement',
                    data: { tag, replacement: SHADCN_REPLACEMENTS[tag] }
                });
            }
        };
    }
};

export default {
    meta: { name: 'followw' },
    rules: {
        'no-classname-concat': noClassNameConcat,
        'no-hardcoded-email': noHardcodedEmail,
        'no-raw-ui-element': noRawUiElement
    }
} satisfies Plugin;
