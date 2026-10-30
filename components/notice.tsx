type Tone = 'info' | 'success' | 'warning' | 'error';
const tones: Record<Tone, string> = {
  info: 'border-navy-500/30 bg-white text-navy-900',
  success: 'border-green-700/40 bg-green-50 text-green-900',
  warning: 'border-sun-400 bg-sun-300/30 text-navy-900',
  error: 'border-red-700/40 bg-red-50 text-red-900',
};

export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
}) {
  const live = tone === 'error' ? 'alert' : 'status';
  return (
    <div role={live} className={`rounded-xl border-l-4 border p-4 ${tones[tone]}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1 text-sm' : 'text-sm'}>{children}</div>}
    </div>
  );
}
