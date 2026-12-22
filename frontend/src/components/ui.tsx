/**
 * Small building blocks used on every page, so all forms look and behave the same.
 */

import {
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

/** A labelled input. useId links the label to the input, which screen readers and tests rely on. */
export function TextField({ label, className = "", ...inputProps }: TextFieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
        {...inputProps}
      />
    </div>
  );
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
}

/** A labelled drop-down. Pass the <option>s as children. */
export function SelectField({ label, className = "", ...selectProps }: SelectFieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <select
        id={id}
        className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
        {...selectProps}
      />
    </div>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary";
}

export function Button({ variant = "primary", className = "", ...buttonProps }: ButtonProps) {
  const look =
    variant === "primary"
      ? "bg-teal-700 text-white hover:bg-teal-800"
      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100";
  return (
    <button
      className={`rounded-lg px-4 py-2 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${look} ${className}`}
      {...buttonProps}
    />
  );
}

/** A small text button for actions on one row of a list, like Edit or Undo. */
export function RowButton({ className = "", ...buttonProps }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`rounded px-2 py-1 text-sm font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-60 ${className}`}
      {...buttonProps}
    />
  );
}

/** role="alert" makes screen readers read the message out as soon as it appears. */
export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      {children}
    </p>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${className}`}>{children}</div>;
}

/** role="status" is announced politely, without interrupting what a screen reader is saying. */
export function LoadingMessage({ children = "Loading…" }: { children?: ReactNode }) {
  return (
    <p role="status" className="py-8 text-center text-slate-500">
      {children}
    </p>
  );
}
