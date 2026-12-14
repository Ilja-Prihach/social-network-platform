import { t, type Dictionary } from 'intlayer';

export default {
  key: 'global-alert',
  content: {
    close: t({
      en: 'Close notification',
      ru: 'Закрыть уведомление',
      he: 'סגירת ההתראה',
      fr: 'Fermer la notification',
      es: 'Cerrar notificación',
      it: 'Chiudi notifica',
    }),
  },
} satisfies Dictionary;
