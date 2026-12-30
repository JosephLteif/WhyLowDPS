'use client';

import { type ReactNode, useState } from 'react';
import { instanceImageStyle } from '../../lib/instance-artwork';

/** Addresses that failed while a later one worked, so they are not a connection problem. */
const brokenUrls = new Set<string>();
/** Holding on to a loaded picture lets the browser draw it at once on the next visit. */
const loadedImages = new Map<string, HTMLImageElement>();

/** Shows the first source that loads. The parent element must hide overflow. */
export default function InstanceImage({
  sources,
  className,
  fallback = null,
}: {
  sources: string[];
  className?: string;
  fallback?: ReactNode;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const src = sources.find((url) => !brokenUrls.has(url) && !failed.includes(url));

  if (!src) return fallback;

  return (
    <img
      src={src}
      alt=""
      className={className}
      style={instanceImageStyle(src)}
      loading={loadedImages.has(src) ? 'eager' : 'lazy'}
      onLoad={() => {
        failed.forEach((url) => brokenUrls.add(url));
        if (loadedImages.has(src)) return;
        const image = new Image();
        image.src = src;
        loadedImages.set(src, image);
      }}
      onError={() => setFailed((urls) => [...urls, src])}
    />
  );
}
