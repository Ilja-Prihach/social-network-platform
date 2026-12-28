import { t, type Dictionary } from 'intlayer';

const oauthContent = {
  key: 'oauth-start',
  content: {
    failed: t({
      en: 'Could not start Google sign-in. Please try again.',
      ru: 'Не удалось начать вход через Google. Попробуйте ещё раз.',
      fr: 'Impossible de démarrer la connexion Google. Réessayez.',
      es: 'No se pudo iniciar el acceso con Google. Inténtalo de nuevo.',
      it: 'Impossibile avviare l’accesso con Google. Riprova.',
      he: 'לא ניתן להתחיל כניסה עם Google. יש לנסות שוב.',
    }),
  },
} satisfies Dictionary;

export default oauthContent;
