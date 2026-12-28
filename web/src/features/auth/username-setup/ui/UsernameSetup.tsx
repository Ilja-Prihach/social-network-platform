'use client';

import { useDictionary } from 'next-intlayer';
import type { MeResponse } from '@/entities/user/api/me';
import { Input } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';
import { useSignOut } from '@/features/auth/sign-out/model/useSignOut';
import { useUsernameSetup } from '../model/useUsernameSetup';
import content from '../username-setup.content';
import styles from './UsernameSetup.module.scss';

export function UsernameSetup({ viewer }: { viewer: MeResponse }) {
  const text = useDictionary(content);
  const form = useUsernameSetup(viewer);
  const { signOut, isLoading } = useSignOut();
  const disabled = form.busy || isLoading;
  const fieldError = form.error === 'invalid' || form.error === 'occupied' ? text[form.error].value : undefined;
  return (
    <section className={styles.setup} aria-busy={disabled}>
      <h1>{text.title.value}</h1>
      {!form.ready ? <p role="status">{text.loading.value}</p> : (
        <form className={styles.form} onSubmit={(event) => { event.preventDefault(); form.submit(); }}>
          <div className={styles.field}>
            <Input label={text.label.value} value={form.userName} onChange={form.setUserName}
              disabled={disabled || form.retryMe} error={fieldError} />
            <p>{text.guidance.value}</p>
          </div>
          {!form.retryMe && <Button type="submit" disabled={disabled || !form.userName.trim()}>{text.save.value}</Button>}
        </form>
      )}
      {form.error && !fieldError && <p role="alert">{text[form.error].value}</p>}
      <div className={styles.actions}>
        {(!form.ready || form.retryMe) && <Button onClick={form.retry} disabled={disabled}>{text.retry.value}</Button>}
        <Button onClick={signOut} variant="text" disabled={disabled}>{text.exit.value}</Button>
      </div>
    </section>
  );
}
