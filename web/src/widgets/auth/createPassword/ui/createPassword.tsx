'use client';

import { useState } from 'react';
import { useDictionary as useFeedbackDictionary } from 'next-intlayer';
import feedbackContent from '@/features/auth/forgot-password/password-recovery.content';
import { recoveryErrorKey } from '@/entities/auth/api/recoveryErrors';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import styles from './createPassword.module.scss';
import { CreatePasswordForm } from '@/features/auth/forgot-password/reset-password-form';
import { EmailVerificationExpired } from '@/features/emailVerification/ui/EmailVerificationExpired';
import { useRecoverPassword } from '@/features/auth/forgot-password/model/useRecoverPassword';
import { showModal } from '@/shared/ui/ModalWindow/ModalWindow';
import { useDictionary } from 'next-intlayer';
import createPasswordWidgetContent from '../create-password-widget.content';

const STORAGE_KEY = 'forgotPasswordEmail';

const getLocaleFromParams = (params: ReturnType<typeof useParams>) => {
  const locale = params?.locale;
  if (typeof locale === 'string') return locale;
  if (Array.isArray(locale)) return locale[0];
  return undefined;
};

export function CreatePasswordWidget() {
  const content = useDictionary(createPasswordWidgetContent);
  const feedback = useFeedbackDictionary(feedbackContent);
  const params = useParams();
  const locale = getLocaleFromParams(params);
  const searchParams = useSearchParams();
  const router = useRouter();

  const recoveryCode = searchParams?.get('recoveryCode') ?? searchParams?.get('code') ?? undefined;
  const emailParam = searchParams?.get('email') ?? undefined;

  const [expiredCode, setExpiredCode] = useState<string>();
  const isExpired = !recoveryCode || expiredCode === recoveryCode;

  const { mutate, isPending } = useRecoverPassword();

  const handleResend = () => {
    if (isPending) return;
    if (process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY) {
      router.push(`/${locale ?? 'en'}/forgot-password`);
      return;
    }
    const storedEmail =
      typeof window !== 'undefined'
        ? (window.localStorage.getItem(STORAGE_KEY) ?? undefined)
        : undefined;
    const email = emailParam ?? storedEmail;

    if (!email) {
      router.push(`/${locale ?? 'en'}/forgot-password`);
      return;
    }

    mutate(
      { email, locale },
      {
        onSuccess: () => {
          showModal({
            title: feedback.requestTitle.value,
            description: feedback.requestAccepted.value,
            confirmText: content.ok.value,
          });
        },
        onError: (error) => {
          showModal({
            title: content.errorTitle.value,
            description: feedback[recoveryErrorKey(error)].value,
            confirmText: content.ok.value,
          });
        },
      },
    );
  };

  return (
    <section className={styles.page}>
      <div className={styles.container}>
        {isExpired ? (
          <EmailVerificationExpired onResendAction={handleResend} isPending={isPending} />
        ) : (
          <CreatePasswordForm
            key={recoveryCode}
            recoveryCode={recoveryCode}
            onExpired={() => setExpiredCode(recoveryCode)}
          />
        )}
      </div>
    </section>
  );
}
