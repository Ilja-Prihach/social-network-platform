import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createNewPassword } from '@/entities/auth/api/authApi';
import { getMe, type MeResponse } from '@/entities/user/api/me';
import { useAuthStore } from '@/features/auth/model/store';

type NewPasswordPayload = { newPassword: string; recoveryCode: string };
export const useCreateNewPassword = () => {
  const client = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);
  return useMutation({
    mutationFn: (payload: NewPasswordPayload) => createNewPassword(payload),
    onMutate: () => ({ viewer: client.getQueryData<MeResponse | null>(['me'])?.userId }),
    onSuccess: async (_data, _variables, context) => {
      if (client.getQueryData<MeResponse | null>(['me'])?.userId !== context?.viewer) return;
      let current: MeResponse | null = null;
      try {
        current = await getMe();
      } catch {
        if (client.getQueryData<MeResponse | null>(['me'])?.userId === context?.viewer) {
          await client.invalidateQueries({ queryKey: ['me'], exact: true });
        }
        return;
      }
      if (client.getQueryData<MeResponse | null>(['me'])?.userId !== context?.viewer) return;
      if (current?.userId !== context?.viewer) {
        await client.cancelQueries();
        if (client.getQueryData<MeResponse | null>(['me'])?.userId !== context?.viewer) return;
        client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
      }
      client.setQueryData(['me'], current);
      setAuth(Boolean(current));
    },
  });
};
