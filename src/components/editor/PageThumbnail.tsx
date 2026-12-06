'use client';
/* eslint-disable @next/next/no-img-element -- page previews are local PDF blobs */

import { useEffect, useRef, useState } from 'react';
import type { WorkingPage } from '@/types';

export default function PageThumbnail({ page, marks, className }: {
  page: WorkingPage;
  marks?: string;
  className: string;
}) {
  const image = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(false);
  const [preview, setPreview] = useState<{ page: WorkingPage; marks: string; url: string }>();

  useEffect(() => {
    const element = image.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!marks || !visible) return;
    let retired = false;
    let url: string | undefined;
    void import('@/lib/canvas/composite').then(async ({ compositePage }) => {
      if (retired) return;
      const result = await compositePage(page, marks, { thumbnail: true });
      if (retired) URL.revokeObjectURL(result);
      else {
        url = result;
        setPreview({ page, marks, url });
      }
    }).catch(() => {
      // The underlying thumbnail remains available if its overlay fails to render.
    });
    return () => {
      retired = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [page, marks, visible]);

  const url = visible && preview?.page === page && preview.marks === marks ? preview.url : page.thumbnailDataUrl;
  return (
    <img ref={image} src={url} alt="" loading="lazy" draggable={false} className={className}
      style={{ aspectRatio: page.width / page.height }} />
  );
}
