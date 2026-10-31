/** Responsive photo: phones get the 640 px version, wide screens the 1600 px one. */
export function Photo({
  url,
  thumbUrl,
  alt,
  width,
  height,
  sizes = '(min-width: 768px) 50vw, 100vw',
  className = '',
  priority = false,
}: {
  url: string;
  thumbUrl: string;
  alt: string;
  width: number;
  height: number;
  sizes?: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    // Plain <img>: files are already resized and re-encoded at upload, so no image optimiser is needed.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={thumbUrl}
      srcSet={`${thumbUrl} 640w, ${url} ${width}w`}
      sizes={sizes}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      className={`h-auto w-full rounded-xl bg-plum-50 object-cover ${className}`}
    />
  );
}
