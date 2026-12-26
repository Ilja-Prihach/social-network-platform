'use client';

import { useParams } from 'next/navigation';
import feedbackContent from '../../password-recovery.content';
import { recoveryErrorKey } from '@/entities/auth/api/recoveryErrors';
import { validRecoveryPassword } from '../../model/recoveryPassword';

import { useEffect, useState } from 'react';
import styles from './CreatePasswordForm.module.scss';
import { Input } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';
import { showModal } from '@/shared/ui/ModalWindow/ModalWindow';
import { useCreateNewPassword } from '@/features/auth/forgot-password/model/useCreateNewPassword';
import { useRouter } from 'next/navigation';
import { useDictionary } from 'next-intlayer';
import createPasswordFormContent from '../create-password-form.content';

type CreatePasswordFormProps = {
  recoveryCode?: string;
  onExpired?: () => void;
};

export function CreatePasswordForm({ recoveryCode, onExpired }: CreatePasswordFormProps) {
  const content = useDictionary(createPasswordFormContent);
  const feedback = useDictionary(feedbackContent);
  const params = useParams();
  const locale = typeof params?.locale === 'string' ? params.locale : 'en';
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [hasMismatch, setHasMismatch] = useState(false);
  const [isLengthInvalid, setIsLengthInvalid] = useState(false);

  const router = useRouter();
  const { mutate, isPending } = useCreateNewPassword();

  const isDisabled = !password || !passwordConfirm || isPending;

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!password || !passwordConfirm) {
        setHasMismatch(false);
        setIsLengthInvalid(false);
        return;
      }

      setHasMismatch(password !== passwordConfirm);
      setIsLengthInvalid(!validRecoveryPassword(password));
    }, 600);

    return () => clearTimeout(timer);
  }, [password, passwordConfirm]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending) return;

    if (password !== passwordConfirm) {
      showModal({
        title: content.errorTitle.value,
        description: content.mismatchError.value,
        confirmText: content.ok.value,
      });
      return;
    }

    if (!validRecoveryPassword(password)) {
      showModal({
        title: content.errorTitle.value,
        description: feedback.passwordPolicy.value,
        confirmText: content.ok.value,
      });
      return;
    }

    if (!recoveryCode) {
      onExpired?.();
      return;
    }

    mutate(
      { newPassword: password, recoveryCode },
      {
        onSuccess: () => {
          router.replace(`/${locale}/sign-in`);
          router.refresh();
        },
        onError: (error) => {
          const key = recoveryErrorKey(error);

          if (key === 'invalidLink') {
            onExpired?.();
            return;
          }

          showModal({
            title: content.errorTitle.value,
            description: feedback[key].value,
            confirmText: content.ok.value,
          });
        },
      },
    );
  };

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <h2 className={styles.title}>{content.title}</h2>

      <div className={styles.input_wrapper}>
        <Input
          label={content.newPasswordLabel.value}
          type="password"
          placeholder={content.newPasswordPlaceholder.value}
          value={password}
          onChange={setPassword}
          error={isLengthInvalid ? feedback.passwordPolicy.value : undefined}
        />

        <div className={styles.confirm_wrapper}>
          <Input
            label={content.confirmLabel.value}
            type="password"
            placeholder={content.confirmPlaceholder.value}
            value={passwordConfirm}
            onChange={setPasswordConfirm}
            error={hasMismatch ? content.mismatchError.value : undefined}
          />
          <p className={styles.pass_descr}>{feedback.passwordPolicy}</p>
        </div>
      </div>

      <div className={styles.button_wrapper}>
        <Button className={styles.button} type="submit" variant="primary" disabled={isDisabled}>
          {content.submit}
        </Button>
      </div>
    </form>
  );
}
