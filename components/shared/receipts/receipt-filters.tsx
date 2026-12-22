import type { ChangeEventHandler } from "react";
import { SelectField } from "@/components/shared/ui/select-field";

export function ReceiptYearFilter({
  years,
  year,
  onYearChange,
}: {
  years: string[];
  year: string;
  onYearChange: ChangeEventHandler<HTMLSelectElement>;
}) {
  return (
    <div className="receipt-year-filter">
      <SelectField
        label="Year"
        options={years}
        value={year}
        onChange={onYearChange}
      />
    </div>
  );
}
