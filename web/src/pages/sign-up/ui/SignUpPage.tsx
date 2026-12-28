'use client';

import { Icon } from '@/shared/ui/Icon';
import { SignUpForm } from '@/widgets/auth/sign-up-form';
import { Button } from '@/shared/ui/Button';
import { useDictionary } from 'next-intlayer';
import signUpContent from '../sign-up.content';
import { useOauthLogin } from '@/features/auth/oauth';
import { AuthPageShell } from '@auth-ui/auth-page-shell';

export function SignUpPage() {
  const content = useDictionary(signUpContent);
  const { startGoogleLogin, googlePending } = useOauthLogin();

  return (
    <AuthPageShell
      variant="sign-up"
      title={content.title}
      social={
        <Button type="button" variant="text" aria-label="Google" onClick={startGoogleLogin} disabled={googlePending}>
          <Icon iconId={'google-svgrepo-com 1'} width={'36px'} height={'36px'} />
        </Button>
      }
      form={<SignUpForm />}
      footerText={content.hasAccount}
      footerAction={
        <Button href="/sign-in" variant="text">
          {content.signIn}
        </Button>
      }
    />
  );
}
