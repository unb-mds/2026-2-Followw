import { cn } from '@/lib/utils';
import { Platform, TextInput, type TextInputInstance } from 'react-native';

function Input({
  className,
  'aria-invalid': ariaInvalid,
  ...props
}: React.ComponentProps<typeof TextInput> &
  React.RefAttributes<TextInputInstance> & { 'aria-invalid'?: boolean }) {
  return (
    <TextInput
      className={cn(
        'dark:bg-input/30 border-input text-foreground font-sans flex h-8 w-full min-w-0 flex-row items-center rounded-lg border bg-transparent px-2.5 py-1 text-base leading-5',
        props.editable === false &&
          cn(
            'bg-input/50 dark:bg-input/80 opacity-50',
            Platform.select({ web: 'disabled:pointer-events-none disabled:cursor-not-allowed' })
          ),
        ariaInvalid && 'border-destructive',
        Platform.select({
          web: cn(
            'placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground outline-none transition-colors md:text-sm',
            'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
            'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive'
          ),
        }),
        className
      )}
      placeholderTextColorClassName="accent-muted-foreground"
      {...props}
    />
  );
}

export { Input };
