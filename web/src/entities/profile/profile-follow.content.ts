import { t, type Dictionary } from 'intlayer';

const profileFollowContent = {
  key: 'profile-follow',
  content: {
    follow: t({
      en: 'Follow',
      ru: 'Подписаться',
      fr: 'S’abonner',
      es: 'Seguir',
      it: 'Segui',
      he: 'עקוב',
    }),
    unfollow: t({
      en: 'Unfollow',
      ru: 'Отписаться',
      fr: 'Se désabonner',
      es: 'Dejar de seguir',
      it: 'Non seguire più',
      he: 'הפסק לעקוב',
    }),
    failed: t({
      en: 'Could not update follow status. Try again.',
      ru: 'Не удалось изменить подписку. Попробуйте ещё раз.',
      fr: 'Impossible de modifier l’abonnement. Réessayez.',
      es: 'No se pudo actualizar el seguimiento. Inténtalo de nuevo.',
      it: 'Impossibile aggiornare il seguito. Riprova.',
      he: 'לא ניתן לעדכן את המעקב. נסו שוב.',
    }),
  },
} satisfies Dictionary;

export default profileFollowContent;
