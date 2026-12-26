import { baseApi } from '@/shared/api/baseApi';
import type { LoginRequest, LoginResponse } from '@auth-core/authApi';

const sessionHeaders = { 'X-CSRF-Protection': '1' };

export interface SignUpRequest {
  userName: string;
  email: string;
  password: string;
}

export interface SignUpResponse {
  ok: true;
}

export type SessionItem = {
  deviceId: string;
  ip: string | null;
  lastActive: string;
  userAgent: string | null;
};

export type SessionsResponse = {
  current: SessionItem;
  others: SessionItem[];
};

export type GithubUpdateTokensResponse = {
  accessToken: string;
};

export type GithubAcceptRequest = {
  accessToken: string;
};

export type GoogleLoginRequest = {
  redirectUrl: string;
  code: string;
};

export type GoogleLoginResponse = {
  accessToken: string;
  email: string;
};

export interface RegistrationConfirmationRequest {
  code: string;
}

export type { AuthErrorResponse, LoginRequest, LoginResponse } from '@auth-core/authApi';

export type RecoverPasswordPayload = {
  email: string;
  recaptcha?: string;
  locale?: string;
};

export type CreateNewPasswordPayload = {
  newPassword: string;
  recoveryCode: string;
};

export function signUp(data: SignUpRequest) {
  return baseApi<SignUpResponse>('/api/v1/auth/registration', {
    method: 'POST',
    body: data,
  });
}

export const login = (data: LoginRequest) =>
  baseApi<LoginResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: data,
    headers: sessionHeaders,
  });

export async function renewSession(): Promise<{ renewAfterSeconds: number }> {
  const result = await baseApi<{ renewAfterSeconds: number }>('/api/v1/auth/session/renew', {
    method: 'POST',
    body: {},
    headers: sessionHeaders,
  });
  if (
    !Number.isInteger(result?.renewAfterSeconds) ||
    result.renewAfterSeconds < 1 ||
    result.renewAfterSeconds > 86400
  ) {
    throw new Error('Invalid session renewal response');
  }
  return result;
}

export function acceptGithubAccessToken(data: GithubAcceptRequest) {
  return baseApi<{ ok: boolean }>('/api/auth/github/accept', {
    method: 'POST',
    body: data,
  });
}

export function githubUpdateTokens() {
  return baseApi<GithubUpdateTokensResponse>('/api/auth/github/update-tokens', {
    method: 'POST',
  });
}

export function googleLogin(data: GoogleLoginRequest) {
  return baseApi<GoogleLoginResponse>('/api/auth/google/login', {
    method: 'POST',
    body: data,
  });
}

export function confirmRegistration(data: RegistrationConfirmationRequest) {
  return baseApi<void>('/api/v1/auth/registration-confirmation', {
    method: 'POST',
    body: { confirmationCode: data.code },
  });
}

export function logout() {
  return baseApi<void>('/api/v1/auth/logout', {
    method: 'POST',
    body: {},
    headers: sessionHeaders,
  });
}

export async function getSessions(): Promise<SessionsResponse> {
  type Summary = Omit<SessionItem, 'deviceId'> & { id: string };
  const data = await baseApi<{ current: Summary; others: Summary[] }>('/api/v1/sessions');
  const adapt = ({ id, ...item }: Summary): SessionItem => ({ ...item, deviceId: id });
  return { current: adapt(data.current), others: data.others.map(adapt) };
}

export function terminateAllSessions(currentSessionId: string) {
  return baseApi<void>('/api/v1/sessions/terminate-all', {
    method: 'DELETE',
    headers: { ...sessionHeaders, 'X-Session-Id': currentSessionId },
  });
}

export function terminateSessionByDeviceId(deviceId: string, currentSessionId: string) {
  return baseApi<void>(`/api/v1/sessions/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
    headers: { ...sessionHeaders, 'X-Session-Id': currentSessionId },
  });
}

export const recoverPassword = async ({
  email,
  recaptcha,
  locale,
}: RecoverPasswordPayload): Promise<void> => {
  await baseApi<void>('/api/v1/auth/password-recovery', {
    method: 'POST',
    headers: sessionHeaders,
    body: { email, recaptcha: recaptcha ?? '', ...(locale ? { locale } : {}) },
  });
};

export const createNewPassword = async ({
  newPassword,
  recoveryCode,
}: CreateNewPasswordPayload): Promise<void> => {
  await baseApi<void>('/api/v1/auth/new-password', {
    method: 'POST',
    headers: sessionHeaders,
    body: { newPassword, recoveryCode },
  });
};
