'use client';

import { useActionState, useEffect, useRef } from 'react';
import { submitFeedback, type FeedbackState } from '@/app/(public)/feedback/actions';
import { Notice } from '@/components/notice';
import { Turnstile } from '@/components/turnstile';
import { CATEGORY_LABEL, CUSTOMER_GROUPS, FEEDBACK_CATEGORIES, GROUP_LABEL } from '@/lib/feedback-options';

const initial: FeedbackState = { status: 'idle' };

export function FeedbackForm() {
  const [state, action, pending] = useActionState(submitFeedback, initial);
  const statusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status !== 'idle') statusRef.current?.focus();
  }, [state]);
  const v = state.values ?? {};
  const err = state.errors ?? {};
  const describedBy = (f: string) => (err[f] ? `${f}-error` : undefined);

  if (state.status === 'success') {
    return (
      <div ref={statusRef} tabIndex={-1} className="outline-none">
        <Notice tone="success" title="Thank you for your feedback">
          Your message has been sent to the dining hall team. It is not published on this website.
        </Notice>
      </div>
    );
  }

  return (
    <form action={action} noValidate className="grid gap-5" aria-describedby="feedback-help">
      <div ref={statusRef} tabIndex={-1} className="outline-none">
        {state.status === 'error' && <Notice tone="error" title={state.message} />}
      </div>
      <p id="feedback-help" className="text-sm text-navy-700">
        Fields marked * are required. Everything else is optional.
      </p>

      <div>
        <label htmlFor="category" className="field-label">
          What is your feedback about? *
        </label>
        <select
          id="category"
          name="category"
          required
          defaultValue={v.category ?? ''}
          className="field-input"
          aria-invalid={!!err.category}
          aria-describedby={describedBy('category')}
        >
          <option value="" disabled>
            Choose a topic
          </option>
          {FEEDBACK_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        {err.category && (
          <p id="category-error" className="field-error">
            {err.category}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="message" className="field-label">
          Your message *
        </label>
        <textarea
          id="message"
          name="message"
          required
          minLength={10}
          maxLength={2000}
          rows={6}
          defaultValue={v.message ?? ''}
          className="field-input"
          aria-invalid={!!err.message}
          aria-describedby={describedBy('message')}
        />
        {err.message && (
          <p id="message-error" className="field-error">
            {err.message}
          </p>
        )}
      </div>

      <fieldset>
        <legend className="field-label">How would you rate your experience?</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 has-checked:border-plum-700 has-checked:bg-plum-50"
            >
              <input type="radio" name="rating" value={n} defaultChecked={v.rating === String(n)} />
              {n}
              <span className="sr-only"> out of 5</span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-sm text-navy-500">1 is poor, 5 is excellent.</p>
      </fieldset>

      <div>
        <label htmlFor="customer_group" className="field-label">
          You are a…
        </label>
        <select id="customer_group" name="customer_group" defaultValue={v.customer_group ?? ''} className="field-input">
          <option value="">Prefer not to say</option>
          {CUSTOMER_GROUPS.map((g) => (
            <option key={g} value={g}>
              {GROUP_LABEL[g]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className="field-label">
            Your name
          </label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            maxLength={100}
            defaultValue={v.name ?? ''}
            className="field-input"
            aria-invalid={!!err.name}
            aria-describedby={describedBy('name')}
          />
          {err.name && (
            <p id="name-error" className="field-error">
              {err.name}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="contact" className="field-label">
            Email or phone (if you want a reply)
          </label>
          <input
            id="contact"
            name="contact"
            autoComplete="email"
            maxLength={120}
            defaultValue={v.contact ?? ''}
            className="field-input"
            aria-invalid={!!err.contact}
            aria-describedby={describedBy('contact')}
          />
          {err.contact && (
            <p id="contact-error" className="field-error">
              {err.contact}
            </p>
          )}
        </div>
      </div>

      <div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="consent_to_contact"
            className="mt-1 size-5"
            defaultChecked={v.consent_to_contact === 'true'}
            aria-invalid={!!err.consent_to_contact}
            aria-describedby={describedBy('consent_to_contact')}
          />
          <span>You may contact me about this feedback.</span>
        </label>
        {err.consent_to_contact && (
          <p id="consent_to_contact-error" className="field-error">
            {err.consent_to_contact}
          </p>
        )}
      </div>

      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <Turnstile />

      <div>
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? 'Sending…' : 'Send feedback'}
        </button>
      </div>
    </form>
  );
}
