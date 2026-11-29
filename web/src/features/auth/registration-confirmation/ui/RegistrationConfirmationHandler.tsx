'use client';

import { useRef, useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { confirmRegistration } from '@/entities/auth/api/authApi';
import { getRegistrationError } from '@/entities/auth/api/registrationErrors';
import { isApiError } from '@/shared/api/types';
import { Button } from '@/shared/ui/Button';
import confirmationContent from '../registration-confirmation.content';
import styles from './RegistrationConfirmationHandler.module.scss';

type Props = { code?: string; email?: string };

export function RegistrationConfirmationHandler({ code, email }: Props) {
  const content = useDictionary(confirmationContent);
  const [state, setState] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  if (code === undefined) return null;

  const confirm = async () => {
    if (!code || inFlight.current || state === 'success') return;
    inFlight.current = true;
    setState('pending');
    setError('');
    try {
      await confirmRegistration({ code });
      setState('success');
    } catch (cause) {
      setError(
        isApiError(cause) && cause.status === 400
          ? content.invalidDescription.value
          : getRegistrationError(cause, content.failed.value).message,
      );
      setState('error');
    } finally {
      inFlight.current = false;
    }
  };

  const resendHref = email
    ? `/email-verification?${new URLSearchParams({ email }).toString()}`
    : '/email-verification';

  return (
    <section className={styles.confirmation}>
      <h1>{state === 'success' ? content.successTitle : content.title}</h1>
      {state === 'success' ? (
        <>
          <p role="status">{content.successDescription}</p>
          <Button href="/sign-in">{content.signIn}</Button>
        </>
      ) : (
        <>
          <p>{content.description}</p>
          {(!code || error) && <p role="alert">{error || content.invalidDescription}</p>}
          <Button disabled={!code || state === 'pending'} onClick={confirm}>
            {state === 'pending' ? content.confirming : content.confirm}
          </Button>
          <Button href={resendHref} variant="text">
            {content.resend}
          </Button>
        </>
      )}
    </section>
  );
}
