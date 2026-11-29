'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { EmailVerificationWidget } from '@/widgets/auth/emailVerification';
import { RegistrationConfirmationHandler } from '@/features/auth/registration-confirmation';

function EmailVerificationContent() {
  const params = useSearchParams();
  const code = params?.get('code');
  const email = params?.get('email') ?? undefined;
  if (code !== null && code !== undefined) {
    return <RegistrationConfirmationHandler key={code} code={code} email={email} />;
  }
  return <EmailVerificationWidget key={email} variant="sign-up" email={email} />;
}

export function EmailVerificationPage() {
  return (
    <Suspense fallback={null}>
      <EmailVerificationContent />
    </Suspense>
  );
}
