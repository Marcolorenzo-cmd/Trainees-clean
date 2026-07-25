import * as React from "react";
import { Calendar as CalendarIcon } from "lucide-react";
import { format, parseISO, isValid } from "date-fns";

import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

// Themed drop-in replacement for <input type="date">.
// Value + onChange use an ISO `yyyy-MM-dd` string, matching the native input.
export function ThemedDatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  className,
  size = "md",
  align = "start",
}: {
  value: string | undefined | null;
  onChange: (iso: string) => void;
  placeholder?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
  align?: "start" | "center" | "end";
}) {
  const parsed = React.useMemo(() => {
    if (!value) return undefined;
    const d = parseISO(value);
    return isValid(d) ? d : undefined;
  }, [value]);

  const [open, setOpen] = React.useState(false);

  const sizeCls =
    size === "sm"
      ? "px-2.5 py-1 text-xs"
      : size === "lg"
      ? "px-3 py-3 text-base font-semibold"
      : "px-3 py-2 text-sm";

  const label = parsed ? format(parsed, "MM/dd/yyyy") : "";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "glass-chip inline-flex w-full items-center justify-between gap-2 rounded-md",
            sizeCls,
            !parsed && "text-muted-foreground",
            className,
          )}
        >
          <span className="truncate">{label || placeholder}</span>
          <CalendarIcon className="h-4 w-4 opacity-70" />
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-auto p-0">
        <Calendar
          mode="single"
          selected={parsed}
          onSelect={(d) => {
            if (d) {
              onChange(format(d, "yyyy-MM-dd"));
              setOpen(false);
            } else {
              onChange("");
            }
          }}
          initialFocus
          className={cn("p-3 pointer-events-auto")}
        />
      </PopoverContent>
    </Popover>
  );
}