"use client";

import { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";

/** Accessible, reusable styled select for compact form controls. */
export function DropdownSelect<T extends string>({ value, options, onChange, label, className = "", triggerProps }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
  triggerProps?: Pick<ComponentPropsWithoutRef<"button">, "id" | "aria-invalid" | "aria-describedby" | "disabled">;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(Math.max(0, options.findIndex((option) => option.value === value)));
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typeahead = useRef("");
  const typeaheadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === value);

  function openAt(index: number) {
    const nextIndex = Math.max(0, Math.min(index, options.length - 1));
    setActiveIndex(nextIndex);
    setOpen(true);
    requestAnimationFrame(() => optionRefs.current[nextIndex]?.focus());
  }

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const focusDismiss = (event: FocusEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", focusDismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", focusDismiss);
    };
  }, [open]);

  useEffect(() => () => {
    if (typeaheadTimer.current) clearTimeout(typeaheadTimer.current);
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = Math.max(0, options.findIndex((option) => option.value === value));
    if (!open && ["ArrowDown", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      openAt(currentIndex);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (!open) {
      if (event.key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey) {
        typeahead.current += event.key.toLocaleLowerCase();
        if (typeaheadTimer.current) clearTimeout(typeaheadTimer.current);
        typeaheadTimer.current = setTimeout(() => { typeahead.current = ""; }, 700);
        const match = options.findIndex((option) => option.label.toLocaleLowerCase().startsWith(typeahead.current));
        if (match >= 0) {
          event.preventDefault();
          setActiveIndex(match);
          onChange(options[match].value);
        }
      }
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const next = (activeIndex + delta + options.length) % options.length;
      setActiveIndex(next);
      optionRefs.current[next]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : options.length - 1;
      setActiveIndex(next);
      optionRefs.current[next]?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      typeahead.current += event.key.toLocaleLowerCase();
      if (typeaheadTimer.current) clearTimeout(typeaheadTimer.current);
      typeaheadTimer.current = setTimeout(() => { typeahead.current = ""; }, 700);
      const match = options.findIndex((option) => option.label.toLocaleLowerCase().startsWith(typeahead.current));
      if (match >= 0) {
        setActiveIndex(match);
        optionRefs.current[match]?.focus();
      }
    }
  }

  return <div ref={root} className={`dropdown-select ${className}`} onKeyDown={onKeyDown}>
    <button {...triggerProps} ref={trigger} type="button" className="dropdown-select-trigger" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} onClick={() => open ? (setOpen(false), trigger.current?.focus()) : openAt(Math.max(0, options.findIndex((option) => option.value === value)))}>
      <span>{selected?.label ?? "Select"}</span><ChevronDown size={15} aria-hidden="true"/>
    </button>
    {open && <div id={listId} className="dropdown-select-menu" role="listbox" aria-label={label}>
      {options.map((option, index) => <button ref={(element) => { optionRefs.current[index] = element; }} type="button" role="option" aria-selected={option.value === value} tabIndex={index === activeIndex ? 0 : -1} className="dropdown-select-option" key={option.value} onFocus={() => setActiveIndex(index)} onClick={() => choose(index)}>
        <span>{option.label}</span>{option.value === value && <Check size={15} aria-hidden="true"/>}
      </button>)}
    </div>}
  </div>;
}
