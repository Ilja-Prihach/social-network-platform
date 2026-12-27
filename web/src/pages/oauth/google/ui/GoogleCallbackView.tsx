'use client';

import { Button } from '@/shared/ui/Button';
import { InputPassword } from '@/features/auth/input-password/ui/InputPassword';
import styles from './OAuthGooglePage.module.scss';

export type GoogleScreen = 'pending' | 'link' | 'cancelled' | 'expired' | 'failed' | 'retryMe' | 'retryLink';
export type GoogleFeedback = 'wrongPassword' | 'rateLimited' | 'unavailable';
export type GoogleLabels = Record<GoogleScreen | GoogleFeedback | 'title' | 'password' | 'submit' | 'restart' | 'retry' | 'signIn' | 'forgotPassword', string>;

interface Props {
  screen: GoogleScreen;
  labels: GoogleLabels;
  email?: string;
  password: string;
  busy: boolean;
  feedback?: GoogleFeedback;
  onPasswordChange(value: string): void;
  onSubmit(): void;
  onRetry(): void;
  onRestart(): void;
}

export function GoogleCallbackView({
  screen, labels, email, password, busy, feedback,
  onPasswordChange, onSubmit, onRetry, onRestart,
}: Props) {
  return (
    <section className={styles.page} aria-busy={busy}>
      <div className={styles.container}>
        <h2 className={styles.title}>{labels.title}</h2>
        <p role="status">{labels[screen]}</p>
        {screen === 'link' && (
          <form onSubmit={(event) => { event.preventDefault(); if (!busy && password) onSubmit(); }}>
            <p dir="ltr">{email}</p>
            <InputPassword label={labels.password} value={password} onChange={onPasswordChange} disabled={busy} />
            {feedback && <p role="alert">{labels[feedback]}</p>}
            <Button type="submit" disabled={busy || !password}>{labels.submit}</Button>
            <Button href="/forgot-password" variant="text" disabled={busy}>{labels.forgotPassword}</Button>
          </form>
        )}
        {(screen === 'retryMe' || screen === 'retryLink') && <Button onClick={onRetry} disabled={busy}>{labels.retry}</Button>}
        {screen !== 'pending' && (
          <div>
            <Button onClick={onRestart} variant="outline" disabled={busy}>{labels.restart}</Button>
            <Button href="/sign-in" variant="text" disabled={busy}>{labels.signIn}</Button>
          </div>
        )}
      </div>
    </section>
  );
}
