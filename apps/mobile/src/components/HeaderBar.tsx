import { type Href, useRouter } from 'expo-router';
import { ArrowLeft, ChevronDown } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { FollowwLogo } from '@/components/FollowwLogo';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Progress } from '@/components/ui/progress';
import { Text } from '@/components/ui/text';
import { Turn } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface HeaderBarProps {
    children?: React.ReactNode;
    // ações alinhadas à direita
    actions?: React.ReactNode;
    showLogo?: boolean;
    // barra fina colada na base do header, de 0 a 100
    progress?: number | null;
}

/** Header fixo das páginas do web: logo e título à esquerda, ações à direita. */
export function HeaderBar({ children, actions, showLogo = true, progress = null }: HeaderBarProps) {
    return (
        <View className="relative -mx-4 h-16 flex-row items-center justify-between gap-4 bg-background px-4">
            <View className="shrink flex-row items-center gap-2">
                {showLogo && <FollowwLogo size={40} />}
                {children}
            </View>
            {actions && <View className="flex-row items-center gap-2">{actions}</View>}
            {progress !== null && (
                <Progress
                    value={progress}
                    accessibilityLabel="Progresso da avaliação"
                    className="absolute inset-x-0 bottom-0 h-1 rounded-none"
                />
            )}
        </View>
    );
}

export function HeaderTitle({ children }: { children: React.ReactNode }) {
    return (
        <Text
            role="heading"
            aria-level={1}
            className="text-xl leading-none font-bold tracking-tight"
        >
            {children}
        </Text>
    );
}

interface HeaderToggleProps {
    children: React.ReactNode;
    open: boolean;
    onToggle: () => void;
    title: string;
}

export function HeaderToggle({ children, open, onToggle, title }: HeaderToggleProps) {
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityState={{ expanded: open }}
            onPress={onToggle}
            className="flex-row items-center gap-1 active:opacity-70"
        >
            <HeaderTitle>{children}</HeaderTitle>
            <Turn turned={open}>
                <Icon
                    as={ChevronDown}
                    className={cn('size-4 text-muted-foreground', open && 'text-primary')}
                />
            </Turn>
        </Pressable>
    );
}

interface BackHeaderProps {
    // destino quando não há tela anterior (link aberto direto)
    to: Href;
    title: string;
    ariaLabel?: string;
    actions?: React.ReactNode;
    progress?: number | null;
}

export function BackHeader({
    to,
    title,
    ariaLabel = 'Voltar',
    actions,
    progress
}: BackHeaderProps) {
    const router = useRouter();
    return (
        <HeaderBar showLogo={false} actions={actions} progress={progress}>
            <Button
                variant="ghost"
                size="icon"
                className="size-10"
                accessibilityLabel={ariaLabel}
                onPress={() => (router.canGoBack() ? router.back() : router.replace(to))}
            >
                <Icon as={ArrowLeft} className="size-5" />
            </Button>
            <HeaderTitle>{title}</HeaderTitle>
        </HeaderBar>
    );
}
