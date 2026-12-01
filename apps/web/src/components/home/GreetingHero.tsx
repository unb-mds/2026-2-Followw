import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';

import { HomeHero } from '#/components/home/HomeHero';
import { buttonVariants } from '#/components/ui/button';

interface GreetingHeroProps {
    name: string;
    summary: string;
}

export const GreetingHero: React.FC<GreetingHeroProps> = ({ name, summary }) => (
    <HomeHero eyebrow="Boas festas" title={`Olá, ${name}!`} description={summary}>
        <Link to="/turmas" className={buttonVariants({ size: 'lg' })}>
            <span>Minhas turmas</span>
            <ArrowRight className="size-4" />
        </Link>
    </HomeHero>
);
