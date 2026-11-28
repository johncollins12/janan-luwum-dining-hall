'use client';

import { useRef, useState } from 'react';
import { Photo } from '@/components/photo';

export function ProductPhoto({ name, url, thumbUrl, width, height }: {
  name: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={`View photo of ${name}`}
        aria-haspopup="dialog"
        className="block w-full cursor-zoom-in focus-visible:outline-offset-[-4px]"
        onClick={() => {
          setOpened(true);
          dialog.current?.showModal();
        }}
      >
        <Photo url={url} thumbUrl={thumbUrl} width={width} height={height} alt={name}
          sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
          className="aspect-[4/3] rounded-none" />
      </button>
      <dialog
        ref={dialog}
        aria-label={`Photo of ${name}`}
        className="m-auto max-h-[90dvh] w-[min(92vw,56rem)] max-w-none overflow-auto rounded-2xl bg-white p-4 text-navy-900 backdrop:bg-black/75"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
              dialog.current?.close();
            }
          }
        }}
        onClose={() => {
          setOpened(false);
          trigger.current?.focus();
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-bold">{name}</p>
          <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()} aria-label="Close photo">Close</button>
        </div>
        {opened && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={name} width={width} height={height} className="mx-auto max-h-[70dvh] w-auto max-w-full object-contain" />
        )}
      </dialog>
    </>
  );
}
