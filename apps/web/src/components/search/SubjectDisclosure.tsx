import { ChevronDown } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';

export function SubjectDisclosure({
    count,
    expanded,
    children
}: {
    count: number;
    expanded?: boolean;
    children: React.ReactNode;
}) {
    const details = useRef<HTMLDetailsElement>(null);
    useLayoutEffect(() => {
        if (expanded && details.current) details.current.open = true;
    }, [expanded]);

    if (count === 1)
        return <div className="flex min-w-0 flex-col gap-2 font-normal">{children}</div>;

    return (
        <details ref={details} className="group/requirements min-w-0">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-sm text-muted-foreground hover:text-foreground focus-visible:focus-ring">
                {`${count} matérias`}
                <ChevronDown
                    className="size-4 shrink-0 transition-transform group-open/requirements:rotate-180"
                    aria-hidden="true"
                />
            </summary>
            <div className="mt-2 flex min-w-0 flex-col gap-2 border-l pl-3 font-normal">
                {children}
            </div>
        </details>
    );
}
