import { t, type Dictionary } from 'intlayer';

export default {
  key: 'session-sign-out',
  content: {
    failed: t({
      en: 'Sign-out could not be confirmed. Please try again.',
      ru: 'Не удалось подтвердить выход. Попробуйте ещё раз.',
      fr: 'La déconnexion n’a pas pu être confirmée. Réessayez.',
      es: 'No se pudo confirmar el cierre de sesión. Inténtalo de nuevo.',
      it: 'Impossibile confermare l’uscita. Riprova.',
      he: 'לא ניתן לאשר את ההתנתקות. נסו שוב.',
    }),
  },
} satisfies Dictionary;
