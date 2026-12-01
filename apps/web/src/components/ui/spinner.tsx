import { cn } from "cn"
import { Loader2Icon } from "lucide-react"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon
      data-slot="spinner"
      role="status"
      aria-label="Carregando"
      className={cn("size-4 animate-spin motion-reduce:animate-[spin_6s_linear_infinite]", className)}
      {...props}
    />
  )
}

export { Spinner }
