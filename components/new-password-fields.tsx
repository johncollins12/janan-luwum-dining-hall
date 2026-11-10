import { PASSWORD_MIN } from '@/lib/password';

/** New password + confirmation, with the rules stated up front (A-29). */
export function NewPasswordFields({ idPrefix = '' }: { idPrefix?: string }) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}password`} className="field-label">
          New password
        </label>
        <input
          id={`${idPrefix}password`}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN}
          maxLength={128}
          aria-describedby={`${idPrefix}password-help`}
          className="field-input"
        />
        <p id={`${idPrefix}password-help`} className="mt-1 text-sm text-navy-500">
          At least {PASSWORD_MIN} characters. A few unrelated words make a strong, memorable password.
        </p>
      </div>
      <div>
        <label htmlFor={`${idPrefix}confirm`} className="field-label">
          Type the new password again
        </label>
        <input
          id={`${idPrefix}confirm`}
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          className="field-input"
        />
      </div>
    </>
  );
}
