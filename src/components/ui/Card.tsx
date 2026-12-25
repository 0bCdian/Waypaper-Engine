import type { HTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "@/utils/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

export function Card({ className, children, ref, ...rest }: CardProps) {
  return (
    <div ref={ref} className={cn("wp-card", className)} {...rest}>
      {children}
    </div>
  );
}
