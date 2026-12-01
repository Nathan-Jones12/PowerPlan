import { useLayoutEffect } from 'react';

/**
 * Runs `reset` when Next hides this page. With Cache Components, Next keeps recent pages alive
 * (React Activity) and shows them again with their old state, so a form that navigated away
 * mid-submit would come back stuck on "busy". Pass a function that only calls state setters
 * (they never change), e.g. `useResetOnHide(() => setBusy(false))`.
 */
export function useResetOnHide(reset: () => void) {
  // The cleanup runs when the page is hidden (and on unmount).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => reset(), []);
}
