import { FIELD } from "./AuthCard";

export function CodeField({ describedBy }: { describedBy?: string }) {
  return (
    <div>
      <label htmlFor="code" className="block text-sm font-semibold">
        6-digit code
      </label>
      <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required aria-describedby={describedBy} className={`${FIELD} tracking-widest`} />
    </div>
  );
}
