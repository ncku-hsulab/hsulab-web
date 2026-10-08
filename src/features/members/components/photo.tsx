/** A photo, or a drawn silhouette until one is uploaded (no face is invented for anyone). */
export function Photo({ src, className }: { src: string | null; className: string }) {
  return (
    <span className={`photo ${className}`} aria-hidden="true">
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" />
      ) : (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" className="photo__empty">
          <circle cx="50" cy="40" r="17" />
          <path d="M14 104c2-24 17-38 36-38s34 14 36 38z" />
        </svg>
      )}
    </span>
  );
}
