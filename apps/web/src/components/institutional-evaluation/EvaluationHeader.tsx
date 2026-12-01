import { BackHeader } from '#/components/HeaderBar';
import { usePageState } from '#/components/PageState';

export function EvaluationHeader() {
    const [progress] = usePageState('progress', null);
    return <BackHeader to="/" title="Avaliação institucional" progress={progress} />;
}
