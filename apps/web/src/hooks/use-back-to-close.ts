'use client';

import { useEffect, useRef } from 'react';

/**
 * Makes the browser/OS back gesture close an open overlay (sheet, nested drawer, popover)
 * instead of leaving the page. While `open`, a history entry is pushed; "back" pops it and
 * closes only the top-most overlay. Closing the overlay any other way removes the entry.
 *
 * Next.js's App Router supports `window.history.pushState` and keeps its own state in the
 * new entry, so the route doesn't change.
 */
const stack: Array<() => void> = [];
let ignoredPops = 0;
let listening = false;

function onPopState() {
  if (ignoredPops > 0) {
    ignoredPops--;
    return;
  }
  stack.pop()?.();
}

export function useBackToClose(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!open) return;
    if (!listening) {
      window.addEventListener('popstate', onPopState);
      listening = true;
    }
    let closedByBack = false;
    const entry = () => {
      closedByBack = true;
      closeRef.current();
    };
    window.history.pushState({ ...(window.history.state ?? {}), overlay: true }, '');
    stack.push(entry);

    return () => {
      const i = stack.indexOf(entry);
      if (i !== -1) stack.splice(i, 1);
      if (!closedByBack) {
        // Closed by a tap, Escape or a save: drop our history entry silently.
        ignoredPops++;
        window.history.back();
      }
    };
  }, [open]);
}
