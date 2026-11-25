import { bookingCategory, type BookingCategory } from "@/features/booking/lib/booking-categories";
import { cn } from "@/lib/utils";

/** A category's solid colour on calendars, dots and pills. */
export const categoryFill: Record<BookingCategory, string> = {
  PROGRESS: "bg-progress text-white",
  PAPER: "bg-paper text-white",
  MEETING: "bg-primary text-primary-foreground",
  OTHER: "bg-accent text-accent-foreground",
};

/** Waiting for an answer: stripes in the category's colour. */
export const categoryStripes: Record<BookingCategory, string> = {
  PROGRESS: "[--stripe:var(--progress-soft)]",
  PAPER: "[--stripe:var(--paper-soft)]",
  MEETING: "[--stripe:var(--success-soft)]",
  OTHER: "[--stripe:var(--accent)]",
};

/** The dot needs more contrast than the "other" category's pale fill. */
export const categoryDot: Record<BookingCategory, string> = {
  PROGRESS: "bg-progress",
  PAPER: "bg-paper",
  MEETING: "bg-primary",
  OTHER: "bg-ring",
};

export function CategoryTag({
  category,
  className,
}: {
  category: BookingCategory;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[12px] font-medium", className)}>
      <span className={cn("size-2 rounded-full", categoryDot[category])} aria-hidden />
      {bookingCategory[category].label}
    </span>
  );
}
