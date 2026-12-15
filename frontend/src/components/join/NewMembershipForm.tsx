"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { NEW_MEMBERSHIP_LIMITS, HEARD_ABOUT, type NewMembershipInput, type HeardAbout } from "@/api/types";
import { HEARD_ABOUT_OPTIONS, PRIVACY_NOTICE, SENT_MESSAGE } from "@/content/join";
import { sendNewMembership } from "@/services/new-membership";

type Values = Omit<NewMembershipInput, "heard_about"> & { heard_about: HeardAbout | "" };
type FieldName = "first_name" | "last_name" | "email" | "phone" | "date_of_birth" | "heard_about" | "privacy_notice_accepted";
type Errors = Partial<Record<FieldName, string>>;
type Status = "idle" | "sending" | "sent" | "busy" | "invalid" | "failed";

const ORDER: FieldName[] = ["first_name", "last_name", "email", "phone", "date_of_birth", "heard_about", "privacy_notice_accepted"];
const MINIMUM_AGE = 18;

// Not a full address check: the server makes the final decision.
const EMAIL_SHAPE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
const PHONE_CHARACTERS = /^[0-9+\-().\s]+$/;

const pad = (n: number) => String(n).padStart(2, "0");
// A local calendar date as YYYY-MM-DD, without going through UTC.
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// The latest birth date that is 18 or older on the given day (29 February falls back to the 28th).
export function latestBirthDate(on: Date): string {
  const year = on.getFullYear() - MINIMUM_AGE;
  const leapDay = on.getMonth() === 1 && on.getDate() === 29;
  return `${year}-${pad(on.getMonth() + 1)}-${pad(leapDay ? 28 : on.getDate())}`;
}

function isRealDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function validate(values: Values, today: Date = new Date()): Errors {
  const errors: Errors = {};
  if (!values.first_name.trim()) errors.first_name = "Enter your first name.";
  if (!values.last_name.trim()) errors.last_name = "Enter your last name.";
  if (!values.email.trim()) errors.email = "Enter your email address.";
  else if (!EMAIL_SHAPE.test(values.email.trim())) errors.email = "Enter a valid email address.";

  const phone = values.phone.trim();
  const digits = phone.replace(/\D/g, "").length;
  if (!phone) errors.phone = "Enter your phone number.";
  else if (!PHONE_CHARACTERS.test(phone) || digits < 7 || digits > 15) errors.phone = "Enter a valid phone number.";

  const dob = values.date_of_birth;
  if (!dob) errors.date_of_birth = "Enter your date of birth.";
  else if (!isRealDate(dob) || dob < "1900-01-01" || dob > isoDate(today)) errors.date_of_birth = "Enter a valid date of birth.";
  else if (dob > latestBirthDate(today)) errors.date_of_birth = "You must be 18 or older to apply.";

  if (!values.heard_about) errors.heard_about = "Choose how you heard about the Union.";
  if (!values.privacy_notice_accepted) errors.privacy_notice_accepted = "Please confirm you have read the privacy notice.";
  return errors;
}

const FIELD = "mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/30";

export function NewMembershipForm() {
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>("idle");
  const [heardAbout, setHeardAbout] = useState<HeardAbout | "">("");
  const sentRef = useRef<HTMLParagraphElement>(null);
  const maxBirthDate = latestBirthDate(new Date());

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    const values: Values = {
      first_name: text("first_name").trim(),
      last_name: text("last_name").trim(),
      email: text("email").trim(),
      phone: text("phone").trim(),
      date_of_birth: text("date_of_birth"),
      heard_about: HEARD_ABOUT.find((option) => option === text("heard_about")) ?? "",
      heard_about_note: text("heard_about") === "other" ? text("heard_about_note").trim() : "",
      privacy_notice_accepted: data.get("privacy_notice_accepted") === "on",
      hp_check: text("hp_check"),
    };
    const found = validate(values);
    setErrors(found);
    const first = ORDER.find((key) => found[key]);
    if (first) {
      document.getElementById(`apply-${first}`)?.focus();
      return;
    }
    setStatus("sending");
    const result = await sendNewMembership(values as NewMembershipInput);
    setStatus(result);
    if (result === "sent") queueMicrotask(() => sentRef.current?.focus());
  }

  if (status === "sent") {
    return (
      <p ref={sentRef} tabIndex={-1} role="status" className="rounded-xl bg-brand-green-soft p-6 text-lg font-semibold text-brand-green-dark">
        {SENT_MESSAGE}
      </p>
    );
  }

  const label = (name: FieldName, text: string) => (
    <label htmlFor={`apply-${name}`} className="block text-sm font-semibold">
      {text}
    </label>
  );
  const error = (name: FieldName) =>
    errors[name] ? (
      <p id={`apply-${name}-error`} className="mt-1 text-sm text-brand-red">
        {errors[name]}
      </p>
    ) : null;
  const aria = (name: FieldName) => ({
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `apply-${name}-error` : undefined,
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          {label("first_name", "First Name")}
          <input id="apply-first_name" name="first_name" type="text" autoComplete="given-name" maxLength={NEW_MEMBERSHIP_LIMITS.first_name} className={FIELD} {...aria("first_name")} />
          {error("first_name")}
        </div>
        <div>
          {label("last_name", "Last Name")}
          <input id="apply-last_name" name="last_name" type="text" autoComplete="family-name" maxLength={NEW_MEMBERSHIP_LIMITS.last_name} className={FIELD} {...aria("last_name")} />
          {error("last_name")}
        </div>
      </div>
      <div>
        {label("email", "Email Address")}
        <input id="apply-email" name="email" type="email" autoComplete="email" maxLength={NEW_MEMBERSHIP_LIMITS.email} className={FIELD} {...aria("email")} />
        {error("email")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          {label("phone", "Phone Number")}
          <input id="apply-phone" name="phone" type="tel" autoComplete="tel" maxLength={NEW_MEMBERSHIP_LIMITS.phone} className={FIELD} {...aria("phone")} />
          {error("phone")}
        </div>
        <div>
          {label("date_of_birth", "Date of Birth")}
          <input id="apply-date_of_birth" name="date_of_birth" type="date" autoComplete="bday" min="1900-01-01" max={maxBirthDate} className={FIELD} {...aria("date_of_birth")} />
          {error("date_of_birth")}
        </div>
      </div>
      <div>
        {label("heard_about", "How did you hear about the Union?")}
        <select
          id="apply-heard_about"
          name="heard_about"
          value={heardAbout}
          onChange={(event) => setHeardAbout(event.target.value as HeardAbout | "")}
          className={FIELD}
          {...aria("heard_about")}
        >
          <option value="">Select one</option>
          {HEARD_ABOUT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {error("heard_about")}
      </div>
      {heardAbout === "other" ? (
        <div>
          <label htmlFor="apply-heard_about_note" className="block text-sm font-semibold">
            Tell us more (optional)
          </label>
          <input id="apply-heard_about_note" name="heard_about_note" type="text" maxLength={NEW_MEMBERSHIP_LIMITS.heard_about_note} className={FIELD} />
        </div>
      ) : null}

      <section aria-labelledby="privacy-heading" className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-muted">
        <h3 id="privacy-heading" className="font-bold text-ink">
          {PRIVACY_NOTICE.heading}
        </h3>
        {PRIVACY_NOTICE.paragraphs.map((paragraph) => (
          <p key={paragraph} className="mt-2">
            {paragraph}
          </p>
        ))}
        <p className="mt-2">
          To ask about your information, or to ask us to correct or delete it, <Link href="/contact" className="font-semibold text-brand-green underline">contact us</Link>.
        </p>
      </section>
      <div>
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input id="apply-privacy_notice_accepted" name="privacy_notice_accepted" type="checkbox" className="mt-1 h-4 w-4 accent-brand-green" {...aria("privacy_notice_accepted")} />
          I have read the privacy notice.
        </label>
        {error("privacy_notice_accepted")}
      </div>

      {/* A trap for bots: people never see or reach it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Leave this field empty
          <input name="hp_check" type="text" tabIndex={-1} autoComplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" />
        </label>
      </div>

      {status === "busy" ? (
        <p role="alert" className="text-sm text-brand-red">
          We are receiving a lot of applications right now. Please try again in a little while.
        </p>
      ) : null}
      {status === "invalid" ? (
        <p role="alert" className="text-sm text-brand-red">
          We could not accept that application. Please check the fields and try again.
        </p>
      ) : null}
      {status === "failed" ? (
        <p role="alert" className="text-sm text-brand-red">
          Your application could not be sent. Please try again in a moment.
        </p>
      ) : null}

      <button
        type="submit"
        disabled={status === "sending"}
        className="w-full rounded-lg bg-brand-green px-6 py-3 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60"
      >
        {status === "sending" ? "Submitting…" : "Submit Application"}
      </button>
    </form>
  );
}
