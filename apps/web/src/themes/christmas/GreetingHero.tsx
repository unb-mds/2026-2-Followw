import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';

import { buttonVariants } from '#/components/ui/button';
import { Card, CardContent } from '#/components/ui/card';
import { HeroDecor } from '#/themes/christmas/HeroDecor';

interface GreetingHeroProps {
    name: string;
    summary: string;
}

/** Banner de boas-vindas no topo da home, com o resumo do dia. */
export const GreetingHero: React.FC<GreetingHeroProps> = ({ name, summary }) => (
    <Card as="section" className="ui-hero">
        <CardContent className="flex items-start gap-4">
            <div className="ui-hero-body flex flex-1 flex-col items-start gap-1">
                <h3 className="ui-hero-title text-lg font-bold tracking-tight">{`Olá, ${name}!`}</h3>
                <p className="ui-hero-text text-xs leading-relaxed">{summary}</p>
                <div className="mt-3">
                    <Link to="/turmas" className={buttonVariants({ size: 'lg' })}>
                        <span>Minhas turmas</span>
                        <ArrowRight className="size-4" />
                    </Link>
                </div>
            </div>
        </CardContent>
        <HeroDecor />
    </Card>
);
