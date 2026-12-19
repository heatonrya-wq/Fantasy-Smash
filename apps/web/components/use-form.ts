'use client';
import { startTransition, useActionState, type FormEvent } from 'react';

/** Sends a form to a server action. Unlike the plain `action` prop, it keeps what was typed when the change is refused. */
export function useForm<S extends object>(act: (state: Awaited<S>, form: FormData) => Promise<S>) {
  const [state, run, busy] = useActionState<S, FormData>(act, {} as Awaited<S>);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    startTransition(() => run(form));
  };
  return { state, busy, onSubmit };
}
