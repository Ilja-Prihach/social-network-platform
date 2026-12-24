import { t, type Dictionary } from 'intlayer';
export default {
  key: 'home-post-viewer',
  content: {
    loading: t({
      en: 'Loading post…',
      ru: 'Загружаем публикацию…',
      fr: 'Chargement de la publication…',
      es: 'Cargando publicación…',
      it: 'Caricamento del post…',
      he: 'טוען פוסט…',
    }),
    unavailable: t({
      en: 'This post is unavailable.',
      ru: 'Эта публикация недоступна.',
      fr: 'Cette publication est indisponible.',
      es: 'Esta publicación no está disponible.',
      it: 'Questo post non è disponibile.',
      he: 'הפוסט אינו זמין.',
    }),
    failed: t({
      en: 'Could not load the post.',
      ru: 'Не удалось загрузить публикацию.',
      fr: 'Impossible de charger la publication.',
      es: 'No se pudo cargar la publicación.',
      it: 'Impossibile caricare il post.',
      he: 'לא ניתן לטעון את הפוסט.',
    }),
    retry: t({
      en: 'Try again',
      ru: 'Повторить',
      fr: 'Réessayer',
      es: 'Reintentar',
      it: 'Riprova',
      he: 'נסה שוב',
    }),
    back: t({
      en: 'Back to feed',
      ru: 'Вернуться в ленту',
      fr: 'Retour au fil',
      es: 'Volver al inicio',
      it: 'Torna al feed',
      he: 'חזרה לפיד',
    }),
  },
} satisfies Dictionary;
