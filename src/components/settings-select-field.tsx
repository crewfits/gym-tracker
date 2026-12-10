"use client";

import { useId, useState } from "react";
import { DropdownSelect } from "@/components/dropdown-select";

export function SettingsSelectField({ label, name, defaultValue, options }: {
  label: string;
  name: string;
  defaultValue: string;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  const [value, setValue] = useState(
    () => options.find((option) => option.value === defaultValue)?.value ?? options[0]?.value ?? "",
  );

  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <input type="hidden" name={name} value={value}/>
    <DropdownSelect label={label} value={value} options={options} onChange={setValue} triggerProps={{ id }}/>
  </div>;
}
