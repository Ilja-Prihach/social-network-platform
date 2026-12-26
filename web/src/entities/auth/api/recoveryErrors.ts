export function recoveryErrorKey(
  error: unknown,
): 'rateLimited' | 'invalidLink' | 'invalidFields' | 'captchaFailed' | 'unavailable' | 'failed' {
  const code = (error as { data?: { error?: { code?: unknown } } } | undefined)?.data?.error?.code;
  switch (code) {
    case 'RATE_LIMITED':
      return 'rateLimited';
    case 'INVALID_RECOVERY_CODE':
      return 'invalidLink';
    case 'VALIDATION_ERROR':
      return 'invalidFields';
    case 'CAPTCHA_REJECTED':
      return 'captchaFailed';
    case 'RECOVERY_UNAVAILABLE':
      return 'unavailable';
    default:
      return 'failed';
  }
}
