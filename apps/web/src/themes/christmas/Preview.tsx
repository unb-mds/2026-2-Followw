import { MiniScreen } from '#/themes/MiniScreen';

export const Preview: React.FC = () => (
    <MiniScreen
        theme="christmas"
        hero="bg-hero"
        tiles={['bg-tint-gold', 'bg-tint-mint']}
        nav="bg-nav"
        navDot="bg-nav-active"
    />
);
