import { Notice } from '@/components/notice';
import type { VersionStatus } from '@/lib/types';

export type SP = Promise<Record<string, string | string[] | undefined>>;

export async function Flash({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const notice = typeof sp.notice === 'string' ? sp.notice : undefined;
  const error = typeof sp.error === 'string' ? sp.error : undefined;
  if (notice === 'denied') return <Notice tone="error" title="You do not have access to that page." />;
  if (error) return <Notice tone="error" title={error} />;
  if (notice) return <Notice tone="success" title={notice} />;
  return null;
}

const statusStyle: Record<string, string> = {
  draft: 'bg-sun-300/50 text-navy-900',
  verified: 'bg-blue-100 text-blue-900',
  published: 'bg-green-100 text-green-900',
  archived: 'bg-gray-100 text-gray-700',
  new: 'bg-sun-300/50 text-navy-900',
  in_review: 'bg-blue-100 text-blue-900',
  resolved: 'bg-green-100 text-green-900',
  pending: 'bg-sun-300/50 text-navy-900',
  active: 'bg-green-100 text-green-900',
  deactivated: 'bg-gray-100 text-gray-700',
};

export function StatusBadge({ status }: { status: VersionStatus | string }) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${statusStyle[status] ?? 'bg-gray-100'}`}
    >
      {status.replace('_', ' ')}
    </span>
  );
}

export function PageTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-2xl font-extrabold">{title}</h1>
      {children}
    </div>
  );
}
