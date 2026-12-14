import { t, type Dictionary } from 'intlayer';

export default {
  key: 'global-modal',
  content: {
    dialog: t({
      en: 'Dialog',
      ru: 'Диалог',
      he: 'תיבת דו־שיח',
      fr: 'Boîte de dialogue',
      es: 'Diálogo',
      it: 'Finestra di dialogo',
    }),
    close: t({
      en: 'Close dialog',
      ru: 'Закрыть диалог',
      he: 'סגירת תיבת הדו־שיח',
      fr: 'Fermer la boîte de dialogue',
      es: 'Cerrar diálogo',
      it: 'Chiudi finestra',
    }),
    confirm: t({ en: 'OK', ru: 'ОК', he: 'אישור', fr: 'OK', es: 'Aceptar', it: 'OK' }),
  },
} satisfies Dictionary;
