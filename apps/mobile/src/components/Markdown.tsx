import { openBrowserAsync } from 'expo-web-browser';
import { useMemo } from 'react';
import { Linking, Platform, Text as RNText, View } from 'react-native';
import { Renderer, useMarkdown } from 'react-native-marked';

import { useColor } from '@/lib/colors';

const REGULAR = 'DMSans_400Regular';
const BOLD = 'DMSans_700Bold';
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
const CARD_SIZE = { fontSize: 14, lineHeight: 22 };
const ARTICLE_SIZE = { fontSize: 16, lineHeight: 28 };

/** Abre links http(s) no navegador in-app e os demais (mailto, tel) no app do sistema. */
export function openLink(url: string) {
    if (/^https?:/i.test(url)) void openBrowserAsync(url);
    else void Linking.openURL(url);
}

class LinkRenderer extends Renderer {
    override link(children: string | React.ReactNode[], href: string, styles?: object) {
        return (
            <RNText
                key={this.getKey()}
                accessibilityRole="link"
                style={styles}
                onPress={() => openLink(href)}
            >
                {children}
            </RNText>
        );
    }
}

/** Markdown com as cores do tema; `article` para páginas de leitura, o padrão cabe em cards. */
export function Markdown({ children, article = false }: { children: string; article?: boolean }) {
    const text = useColor('foreground');
    const link = useColor('primary');
    const code = useColor('muted');
    const border = useColor('border');
    const renderer = useMemo(() => new LinkRenderer(), []);
    const size = article ? ARTICLE_SIZE : CARD_SIZE;
    const elements = useMarkdown(children, {
        renderer,
        theme: { colors: { text, link, code, border } },
        // espelha `.markdown` de apps/web/src/styles.css
        styles: {
            text: { ...size, fontFamily: REGULAR },
            strong: { ...size, fontFamily: BOLD, fontWeight: 'normal' },
            em: { ...size, fontFamily: REGULAR, fontStyle: 'italic' },
            li: { ...size, fontFamily: REGULAR },
            link: {
                ...size,
                fontFamily: REGULAR,
                fontStyle: 'normal',
                textDecorationLine: 'underline'
            },
            h1: {
                fontFamily: BOLD,
                fontWeight: 'normal',
                fontSize: 20,
                lineHeight: 28,
                borderBottomWidth: 0,
                paddingBottom: 0,
                marginVertical: 0
            },
            h2: {
                fontFamily: BOLD,
                fontWeight: 'normal',
                fontSize: 18,
                lineHeight: 26,
                borderBottomWidth: 0,
                paddingBottom: 0,
                marginVertical: 0
            },
            h3: {
                fontFamily: BOLD,
                fontWeight: 'normal',
                fontSize: 16,
                lineHeight: 24,
                marginVertical: 0
            },
            h4: {
                fontFamily: BOLD,
                fontWeight: 'normal',
                fontSize: 16,
                lineHeight: 24,
                marginVertical: 0
            },
            h5: {
                fontFamily: BOLD,
                fontWeight: 'normal',
                fontSize: 16,
                lineHeight: 24,
                marginVertical: 0
            },
            h6: {
                fontFamily: BOLD,
                fontWeight: 'normal',
                fontSize: 16,
                lineHeight: 24,
                marginVertical: 0
            },
            blockquote: {
                borderLeftWidth: 2,
                borderLeftColor: link,
                paddingLeft: 16,
                opacity: 0.75
            },
            codespan: {
                fontFamily: MONO,
                fontStyle: 'normal',
                fontWeight: 'normal',
                backgroundColor: code,
                borderRadius: 4,
                paddingHorizontal: 4
            },
            code: {
                backgroundColor: code,
                borderRadius: 8,
                padding: 12
            },
            paragraph: {
                marginVertical: 0,
                paddingVertical: 0
            }
        }
    });

    return (
        <View className="gap-3">
            {elements.map((element, index) => (
                // oxlint-disable-next-line react/no-array-index-key -- blocos sem id
                <View key={index}>{element}</View>
            ))}
        </View>
    );
}
