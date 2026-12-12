"use client";

import { useId, useState } from "react";
import { DropdownSelect } from "@/components/dropdown-select";

export function SettingsSelectField({ label, name, defaultValue, options, required = false }: {
  label: string;
  name: string;
  defaultValue: string;
  required?: boolean;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  const [value, setValue] = useState(
    () => options.find((option) => option.value === defaultValue)?.value ?? options[0]?.value ?? "",
  );

  return <div className="field">
    <label htmlFor={id}>{label}{required && <> <span className="required-marker" aria-hidden="true">*</span></>}</label>
    <input type="hidden" name={name} value={value}/>
    <DropdownSelect label={required ? `${label} (required)` : label} value={value} options={options} onChange={setValue} triggerProps={{ id }}/>
  </div>;
}
