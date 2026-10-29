import type { Metadata } from 'next';
import { Notice } from '@/components/notice';
import { site } from '@/content/site';

export const metadata: Metadata = { title: 'Privacy notice' };

export default function PrivacyPage() {
  return (
    <div className="container-page max-w-3xl py-10">
      <h1 className="text-3xl font-extrabold">Privacy notice</h1>
      {site.pendingApproval.privacyNotice && (
        <div className="mt-4">
          <Notice tone="warning" title="Awaiting confirmation">
            This notice is awaiting final confirmation by dining hall management, including the retention period and
            the organisation responsible for your data.
          </Notice>
        </div>
      )}
      <div className="mt-6 grid gap-6 leading-relaxed">
        <section>
          <h2 className="text-xl font-bold">What we collect</h2>
          <p className="mt-2">
            Browsing this website does not require an account and we do not use advertising or tracking cookies. When
            you send feedback we store what you write in the form: the topic, your message, an optional rating, an
            optional description of who you are (for example, resident student), and, only if you choose to give them,
            your name and an email address or phone number.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold">Spam protection</h2>
          <p className="mt-2">
            The feedback form uses Cloudflare Turnstile to check that a person is sending it. To limit repeated
            submissions we keep a scrambled code derived from your internet address and the date for at most 24 hours.
            Your internet address itself is not stored.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold">Who can see your feedback</h2>
          <p className="mt-2">
            Only authorised dining hall staff responsible for feedback can read it. It is never shown on this website.
            We use contact details only to reply to you, and only if you ticked the box allowing us to.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold">How long we keep it</h2>
          <p className="mt-2">
            Feedback is kept only as long as needed to respond and improve our service. The exact retention period is
            being confirmed. Encrypted backups may hold deleted feedback for a short time until they expire.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold">Your choices</h2>
          <p className="mt-2">
            You can send feedback without giving your name or contact details. To ask about feedback you have sent,
            contact the dining hall using the details on the contact page.
          </p>
        </section>
      </div>
    </div>
  );
}
