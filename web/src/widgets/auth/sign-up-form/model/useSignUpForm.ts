import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useSignUpMutation } from '@/entities/auth/model/useSignUpMutation';
import { getRegistrationError } from '@/entities/auth/api/registrationErrors';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { showAlert } from '@/shared/ui/Alert/Alert';
import { isApiError } from '@/shared/api/types';
import signUpFormContent from '../sign-up-form.content';

type FormErrors = {
  userName: string;
  email: string;
  password: string;
  passwordConfirm: string;
  agree: boolean;
};

const initialErrors: FormErrors = {
  userName: '',
  email: '',
  password: '',
  passwordConfirm: '',
  agree: false,
};

export function useSignUpForm() {
  const content = useDictionary(signUpFormContent);
  const { locale } = useLocale();
  const [userName, setUserName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [agree, setAgree] = useState(false);

  const [errors, setErrors] = useState<FormErrors>(initialErrors);
  const { mutateAsync, isPending } = useSignUpMutation();
  const router = useRouter();

  const validate = () => {
    const passwordError = /[\uD800-\uDFFF]/u.test(password)
      ? content.passwordInvalid.value
      : new TextEncoder().encode(password).length > 1024
        ? content.passwordTooLong.value
        : Array.from(password).length >= 8 && /\p{L}/u.test(password) && /\p{Nd}/u.test(password)
          ? ''
          : content.passwordMin.value;
    const nextErrors: FormErrors = {
      userName: /^[A-Za-z0-9_]{3,30}$/.test(userName) ? '' : content.userNameRequired.value,
      email: /^\S+@\S+\.\S+$/.test(email) ? '' : content.invalidEmail.value,
      password: passwordError,
      passwordConfirm: password === passwordConfirm ? '' : content.passwordMismatch.value,
      agree: !agree,
    };

    setErrors(nextErrors);

    return !Object.values(nextErrors).some(Boolean);
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!validate()) return;

    try {
      await mutateAsync({
        userName,
        email,
        password,
      });

      const query = new URLSearchParams({ email });
      router.push(`${getLocalizedUrl('/email-verification', locale)}?${query.toString()}`);
    } catch (err) {
      const error = getRegistrationError(err, content.registrationFailed.value);
      if (
        isApiError<{ error?: { code?: unknown } }>(err) &&
        err.status === 409 &&
        err.data?.error?.code === 'EMAIL_ALREADY_REGISTERED'
      ) {
        error.message = content.emailAlreadyRegistered.value;
        error.fields.email = content.emailAlreadyRegistered.value;
      }
      setErrors((previous) => ({ ...previous, ...error.fields }));
      showAlert(error.message, 'error');
    }
  };

  return {
    values: {
      userName,
      setUserName,
      email,
      setEmail,
      password,
      setPassword,
      passwordConfirm,
      setPasswordConfirm,
    },
    errors,
    agree,
    setAgree,
    submit,
    isSubmitting: isPending,
  };
}
