import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';

import { HomeHero } from '#/components/home/HomeHero';
import { buttonVariants } from '#/components/ui/button';

export const LoginPromptCard: React.FC = () => {
    return (
        <HomeHero
            eyebrow="Boas festas"
            title="Acesse com sua Matrícula UnB"
            description="Conecte sua conta do SIGAA para ver turmas, horários e muito mais."
        >
            <Link to="/login" className={buttonVariants({ size: 'lg' })}>
                <span>Entrar com SIGAA</span>
                <ArrowRight className="size-4" />
            </Link>
        </HomeHero>
    );
};
