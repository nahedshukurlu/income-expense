'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

/** On the signed-out pages: drops whatever the previous session left in the cache. */
export function ClearCacheOnMount() {
  const qc = useQueryClient();
  useEffect(() => {
    qc.clear();
  }, [qc]);
  return null;
}
