"use client";

import { startTransition, type FormEvent } from "react";

/**
 * React clears a form after its action runs, so a typo in one box would wipe
 * everything the user typed. This sends the form the same way but keeps the values,
 * so after an error the user only fixes the one box. Forms close or move on when saved.
 */
export function keepValues(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const fd = new FormData(e.currentTarget, submitter);
    startTransition(() => action(fd));
  };
}
