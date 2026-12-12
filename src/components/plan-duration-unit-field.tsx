"use client";

import { useId, useState } from "react";
import { DropdownSelect } from "@/components/dropdown-select";
import type { DurationUnit } from "@/lib/types";

const units: { value: DurationUnit; label: string }[] = [
  { value: "months", label: "Months" },
  { value: "days", label: "Days" },
];

export function PlanDurationUnitField() {
  const id = useId();
  const [unit, setUnit] = useState<DurationUnit>("months");

  return <div className="field">
    <label htmlFor={id}>Unit <span className="required-marker" aria-hidden="true">*</span></label>
    <input type="hidden" name="duration_unit" value={unit}/>
    <DropdownSelect label="Duration unit (required)" value={unit} options={units} onChange={setUnit} triggerProps={{ id }}/>
  </div>;
}
