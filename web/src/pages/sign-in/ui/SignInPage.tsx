'use client';

import { Icon } from '@/shared/ui/Icon';
import { Button } from '@/shared/ui/Button';
import { SignInForm } from '@/features/auth/sign-in-form/ui/SignInForm';
import { useDictionary } from 'next-intlayer';
import signInContent from '../sign-in.content';
import { useOauthLogin } from '@/features/auth/oauth';
import { AuthPageShell } from '@auth-ui/auth-page-shell';

export function SignInPage() {
  const content = useDictionary(signInContent);
  const { startGoogleLogin, googlePending } = useOauthLogin();

  return (
    <AuthPageShell
      variant="sign-in"
      title={content.title}
      social={
        <Button type="button" variant="text" aria-label="Google" onClick={startGoogleLogin} disabled={googlePending}>
          <Icon iconId={'google-svgrepo-com 1'} width={'36px'} height={'36px'} />
        </Button>
      }
      form={<SignInForm />}
      footerText={content.noAccount}
      footerAction={
        <Button href="/sign-up" variant="text">
          {content.signUp}
        </Button>
      }
    />
  );
}
