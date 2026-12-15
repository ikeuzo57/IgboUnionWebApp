"use client";

import { useRef, useState } from "react";

import { CONTACT_LIMITS, type ContactInput } from "@/api/types";
import { SENT_MESSAGE } from "@/content/contact";
import { sendContactMessage } from "@/services/contact";

type Errors = Partial<Record<"name" | "email" | "subject" | "message", string>>;
type Status = "idle" | "sending" | "sent" | "busy" | "invalid" | "failed";

// Not a full address check: the server makes the final decision.
const EMAIL_SHAPE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

export function validate(values: ContactInput): Errors {
  const errors: Errors = {};
  if (!values.name.trim()) errors.name = "Enter your name.";
  if (!values.email.trim()) errors.email = "Enter your email address.";
  else if (!EMAIL_SHAPE.test(values.email.trim())) errors.email = "Enter a valid email address.";
  if (!values.subject.trim()) errors.subject = "Enter a subject.";
  if (!values.message.trim()) errors.message = "Enter your message.";
  return errors;
}

const FIELD = "mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/30";

export function ContactForm() {
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>("idle");
  const sentRef = useRef<HTMLParagraphElement>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const data = new FormData(event.currentTarget);
    const values: ContactInput = {
      name: String(data.get("name") ?? ""),
      email: String(data.get("email") ?? ""),
      subject: String(data.get("subject") ?? ""),
      message: String(data.get("message") ?? ""),
      hp_check: String(data.get("hp_check") ?? ""),
    };
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      const first = (["name", "email", "subject", "message"] as const).find((key) => found[key]);
      document.getElementById(`contact-${first}`)?.focus();
      return;
    }
    setStatus("sending");
    const result = await sendContactMessage({ ...values, name: values.name.trim(), email: values.email.trim(), subject: values.subject.trim(), message: values.message.trim() });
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

  const field = (name: keyof Errors, label: string, extra: React.ReactNode) => (
    <div>
      <label htmlFor={`contact-${name}`} className="block text-sm font-semibold">
        {label}
      </label>
      {extra}
      {errors[name] ? (
        <p id={`contact-${name}-error`} className="mt-1 text-sm text-brand-red">
          {errors[name]}
        </p>
      ) : null}
    </div>
  );
  const aria = (name: keyof Errors) => ({
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `contact-${name}-error` : undefined,
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {field("name", "Full Name", <input id="contact-name" name="name" type="text" autoComplete="name" maxLength={CONTACT_LIMITS.name} className={FIELD} {...aria("name")} />)}
      {field("email", "Email Address", <input id="contact-email" name="email" type="email" autoComplete="email" maxLength={CONTACT_LIMITS.email} className={FIELD} {...aria("email")} />)}
      {field("subject", "Subject", <input id="contact-subject" name="subject" type="text" maxLength={CONTACT_LIMITS.subject} className={FIELD} {...aria("subject")} />)}
      {field("message", "Message", <textarea id="contact-message" name="message" rows={6} maxLength={CONTACT_LIMITS.message} className={FIELD} {...aria("message")} />)}

      {/* A trap for bots: people never see or reach it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Leave this field empty
          <input name="hp_check" type="text" tabIndex={-1} autoComplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" />
        </label>
      </div>

      {status === "busy" ? (
        <p role="alert" className="text-sm text-brand-red">
          We are receiving a lot of messages right now. Please try again in a little while.
        </p>
      ) : null}
      {status === "invalid" ? (
        <p role="alert" className="text-sm text-brand-red">
          We could not accept that message. Please check the fields and try again.
        </p>
      ) : null}
      {status === "failed" ? (
        <p role="alert" className="text-sm text-brand-red">
          Your message could not be sent. Please try again in a moment.
        </p>
      ) : null}

      <button
        type="submit"
        disabled={status === "sending"}
        className="w-full rounded-lg bg-brand-green px-6 py-3 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60"
      >
        {status === "sending" ? "Sending…" : "Send Message"}
      </button>
    </form>
  );
}
