"use client";

import { useState, type FormEvent } from "react";

function validateName(value: string) {
  return value.trim() ? "" : "Enter the member’s full name.";
}

function validatePhone(value: string) {
  const phone = value.trim();
  if (!phone) return "Enter a phone number.";
  return phone.length < 7 ? "Use at least 7 characters." : "";
}

function focusFirstInvalid(event: FormEvent<HTMLInputElement>) {
  event.preventDefault();
  const input = event.currentTarget;
  if (input.form?.querySelector(":invalid") === input) input.focus();
}

export function MemberContactFields({ name, phone, rejectedFields }: { name: string; phone: string; rejectedFields: string[] }) {
  const [nameError, setNameError] = useState(rejectedFields.includes("name") ? "Enter the member’s full name." : "");
  const [phoneError, setPhoneError] = useState(rejectedFields.includes("phone") ? "Enter a phone number with at least 7 characters." : "");

  return <>
    <div className="field">
      <label htmlFor="member-name">Full name <span className="required-marker" aria-hidden="true">*</span></label>
      <input
        id="member-name"
        name="name"
        autoComplete="name"
        defaultValue={name}
        placeholder="Member name"
        required
        aria-invalid={Boolean(nameError)}
        aria-describedby={nameError ? "member-name-error" : undefined}
        ref={input => { input?.setCustomValidity(validateName(input.value)); }}
        onChange={({ currentTarget: input }) => {
          const error = validateName(input.value);
          input.setCustomValidity(error);
          setNameError(error);
        }}
        onInvalid={event => {
          setNameError(validateName(event.currentTarget.value));
          focusFirstInvalid(event);
        }}
      />
      {nameError && <small className="field-error" id="member-name-error" role="alert">{nameError}</small>}
    </div>
    <div className="field">
      <label htmlFor="member-phone">Phone number <span className="required-marker" aria-hidden="true">*</span></label>
      <input
        id="member-phone"
        name="phone"
        type="tel"
        autoComplete="tel"
        defaultValue={phone}
        placeholder="e.g. 98765 43210"
        required
        aria-invalid={Boolean(phoneError)}
        aria-describedby={phoneError ? "member-phone-error" : undefined}
        ref={input => { input?.setCustomValidity(validatePhone(input.value)); }}
        onChange={({ currentTarget: input }) => {
          const error = validatePhone(input.value);
          input.setCustomValidity(error);
          setPhoneError(error);
        }}
        onInvalid={event => {
          setPhoneError(validatePhone(event.currentTarget.value));
          focusFirstInvalid(event);
        }}
      />
      {phoneError && <small className="field-error" id="member-phone-error" role="alert">{phoneError}</small>}
    </div>
  </>;
}
