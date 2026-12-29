"use client";

import { useState } from "react";
import { format } from "date-fns";
import { CalendarDays } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DateTimePicker } from "./DateTimePicker";
import { PickerOverlay } from "./picker-overlay";

type DateFieldProps = {
  id?: string;
  /** yyyy-MM-dd, or "" when no date is chosen */
  value: string;
  onChange: (date: string) => void;
  placeholder: string;
};

/** A form field that opens the app's date picker. */
export function DateField({
  id,
  value,
  onChange,
  placeholder,
}: DateFieldProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        id={id}
        type="button"
        variant="outline"
        className={cn(
          "w-full justify-start gap-2 px-3 font-medium",
          !value && "text-muted-foreground",
        )}
        onClick={() => setOpen(true)}
      >
        <CalendarDays className="text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 truncate">
          {value ? formatDate(value) : placeholder}
        </span>
      </Button>
      {open && (
        <PickerOverlay onClose={() => setOpen(false)}>
          <DateTimePicker
            initialDate={value ? new Date(`${value}T12:00:00`) : new Date()}
            mode="date"
            onSave={(date) => {
              onChange(format(date, "yyyy-MM-dd"));
              setOpen(false);
            }}
            onCancel={() => setOpen(false)}
          />
        </PickerOverlay>
      )}
    </>
  );
}
