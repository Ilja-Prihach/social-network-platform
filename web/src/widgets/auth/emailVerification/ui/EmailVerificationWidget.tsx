'use client';

import Image from 'next/image';
import styles from './EmailVerificationWidget.module.scss';
import { Input } from '@/shared/ui/Input';
import { Button } from '@/shared/ui/Button';
import { useDictionary } from 'next-intlayer';
import emailVerificationContent from '../email-verification.content';
import { useEmailVerificationResend } from '../model/useEmailVerificationResend';

type Variant = 'sign-up' | 'password-recovery';

type Props = {
  variant: Variant;
  email?: string;
};

export function EmailVerificationWidget({ variant, email: emailProp }: Props) {
  const content = useDictionary(emailVerificationContent);
  const { email, setEmail, isSignUp, isPending, isDisabled, handleResend } =
    useEmailVerificationResend({
      variant,
      email: emailProp,
      copy: {
        confirmEmailPrefix: content.confirmEmailPrefix.value,
        recoveryPrefix: content.recoveryPrefix.value,
        modalTitle:
          variant === 'sign-up' ? content.requestAccepted.value : content.modalTitle.value,
        ok: content.ok.value,
        errorTitle: content.errorTitle.value,
        resendFailed: content.resendFailed.value,
      },
    });

  const title = isSignUp ? content.titleSignUp : content.titleRecovery;

  return (
    <section className={styles.page}>
      <div className={styles.container}>
        <div className={styles.verif}>
          <h2 className={styles.verif_title}>{title}</h2>
          <p className={styles.verif_text}>
            {isSignUp ? content.signUpDescription : content.description}
          </p>
          <div className={styles.verification}>
            {isSignUp && (
              <Input
                type="email"
                placeholder={content.emailPlaceholder.value}
                label={content.emailLabel.value}
                value={email}
                onChange={setEmail}
                disabled={isPending}
              />
            )}
            <Button
              variant="primary"
              className={styles.verification_button}
              type="button"
              disabled={isDisabled}
              onClick={handleResend}
            >
              {content.resend}
            </Button>
          </div>
          <div className={styles.verif_resend}></div>
          <div className={styles.verif_image}>
            <Image
              unoptimized
              width={473}
              height={353}
              src="/email-verification.svg"
              alt={content.imageAlt.value}
              className={styles.verif_img}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
