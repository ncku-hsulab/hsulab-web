import { Compass } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { TourId } from "@/features/tour/lib/model";
import { useStartTour, useTourAvailable } from "./tour-provider";

/**
 * 「帶我做一次」: starts a task tour. Renders nothing when this person cannot take it (or
 * outside the workspace).
 */
export function TourLink({
  id,
  children,
  className,
  variant = "ghost",
  size,
}: {
  id: TourId;
  children?: ReactNode;
  className?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
}) {
  const available = useTourAvailable(id);
  const start = useStartTour();
  if (!available) return null;
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={() => start(id)}
    >
      <Compass aria-hidden />
      {children ?? "帶我做一次"}
    </Button>
  );
}
