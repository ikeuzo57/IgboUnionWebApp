"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { NEW_MEMBERSHIP_LIMITS, HEARD_ABOUT, MARITAL_STATUSES, type NewMembershipInput, type HeardAbout, type MaritalStatus } from "@/api/types";
import { DAYS_IN_MONTH, HEARD_ABOUT_OPTIONS, MARITAL_OPTIONS, MONTH_NAMES, PRIVACY_NOTICE, SENT_MESSAGE } from "@/content/join";
import { sendNewMembership } from "@/services/new-membership";

// Nothing chosen yet is "" for a choice and 0 for a number.
type Values = Omit<NewMembershipInput, "heard_about" | "marital_status"> & { heard_about: HeardAbout | ""; marital_status: MaritalStatus | "" };
type FieldName = "first_name" | "last_name" | "email" | "phone" | "marital_status" | "birth_month" | "birth_day" | "confirmed_adult" | "heard_about" | "privacy_notice_accepted";
type Errors = Partial<Record<FieldName, string>>;
type Status = "idle" | "sending" | "sent" | "busy" | "invalid" | "failed";

const ORDER: FieldName[] = ["first_name", "last_name", "email", "phone", "marital_status", "birth_month", "birth_day", "confirmed_adult", "heard_about", "privacy_notice_accepted"];

// Not a full address check: the server makes the final decision.
const EMAIL_SHAPE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
const PHONE_CHARACTERS = /^[0-9+\-().\s]+$/;

export function validate(values: Values): Errors {
  const errors: Errors = {};
  if (!values.first_name.trim()) errors.first_name = "Enter your first name.";
  if (!values.last_name.trim()) errors.last_name = "Enter your last name.";
  if (!values.email.trim()) errors.email = "Enter your email address.";
  else if (!EMAIL_SHAPE.test(values.email.trim())) errors.email = "Enter a valid email address.";

  const phone = values.phone.trim();
  const digits = phone.replace(/\D/g, "").length;
  if (!phone) errors.phone = "Enter your phone number.";
  else if (!PHONE_CHARACTERS.test(phone) || digits < 7 || digits > 15) errors.phone = "Enter a valid phone number.";

  if (!values.marital_status) errors.marital_status = "Choose single or married.";
  if (!values.birth_month) errors.birth_month = "Choose the month of your birthday.";
  if (!values.birth_day) errors.birth_day = "Choose the day of your birthday.";
  else if (values.birth_month && values.birth_day > DAYS_IN_MONTH[values.birth_month - 1]) errors.birth_day = `${MONTH_NAMES[values.birth_month - 1]} does not have that many days.`;
  if (!values.confirmed_adult) errors.confirmed_adult = "You must be 18 or older to apply. Please confirm.";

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
  const [month, setMonth] = useState(0);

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
      marital_status: MARITAL_STATUSES.find((option) => option === text("marital_status")) ?? "",
      birth_month: Number(text("birth_month")) || 0,
      birth_day: Number(text("birth_day")) || 0,
      confirmed_adult: data.get("confirmed_adult") === "on",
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
          {label("marital_status", "Marital Status")}
          <select id="apply-marital_status" name="marital_status" defaultValue="" className={FIELD} {...aria("marital_status")}>
            <option value="">Select one</option>
            {MARITAL_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {error("marital_status")}
        </div>
      </div>
      <fieldset>
        <legend className="block text-sm font-semibold">Birthday (day and month only, no year)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="apply-birth_month" className="block text-sm text-muted">
              Month
            </label>
            <select id="apply-birth_month" name="birth_month" autoComplete="bday-month" value={month || ""} onChange={(event) => setMonth(Number(event.target.value))} className={FIELD} {...aria("birth_month")}>
              <option value="">Select month</option>
              {MONTH_NAMES.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
            {error("birth_month")}
          </div>
          <div>
            <label htmlFor="apply-birth_day" className="block text-sm text-muted">
              Day
            </label>
            <select key={month} id="apply-birth_day" name="birth_day" autoComplete="bday-day" defaultValue="" className={FIELD} {...aria("birth_day")}>
              <option value="">Select day</option>
              {Array.from({ length: month ? DAYS_IN_MONTH[month - 1] : 31 }, (_, index) => (
                <option key={index + 1} value={index + 1}>
                  {index + 1}
                </option>
              ))}
            </select>
            {error("birth_day")}
          </div>
        </div>
      </fieldset>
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
          <input id="apply-confirmed_adult" name="confirmed_adult" type="checkbox" className="mt-1 h-4 w-4 accent-brand-green" {...aria("confirmed_adult")} />
          I confirm I am 18 years of age or older.
        </label>
        {error("confirmed_adult")}
      </div>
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
