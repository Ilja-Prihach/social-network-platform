import { t, type Dictionary } from 'intlayer';

const profileFollowListContent = {
  key: 'profile-follow-list',
  content: {
    loading: t({
      en: 'Loading…',
      ru: 'Загрузка…',
      fr: 'Chargement…',
      es: 'Cargando…',
      it: 'Caricamento…',
      he: 'טוען…',
    }),
    empty: t({
      en: 'No profiles yet',
      ru: 'Здесь пока никого нет',
      fr: 'Aucun profil pour le moment',
      es: 'Aún no hay perfiles',
      it: 'Ancora nessun profilo',
      he: 'אין עדיין פרופילים',
    }),
    failed: t({
      en: 'Could not load the list. Try again.',
      ru: 'Не удалось загрузить список. Попробуйте ещё раз.',
      fr: 'Impossible de charger la liste. Réessayez.',
      es: 'No se pudo cargar la lista. Inténtalo de nuevo.',
      it: 'Impossibile caricare l’elenco. Riprova.',
      he: 'לא ניתן לטעון את הרשימה. נסו שוב.',
    }),
    unavailable: t({
      en: 'This profile is unavailable.',
      ru: 'Этот профиль недоступен.',
      fr: 'Ce profil est indisponible.',
      es: 'Este perfil no está disponible.',
      it: 'Questo profilo non è disponibile.',
      he: 'הפרופיל אינו זמין.',
    }),
    more: t({
      en: 'Show more',
      ru: 'Показать ещё',
      fr: 'Afficher plus',
      es: 'Mostrar más',
      it: 'Mostra altro',
      he: 'הצג עוד',
    }),
    retry: t({
      en: 'Try again',
      ru: 'Повторить',
      fr: 'Réessayer',
      es: 'Reintentar',
      it: 'Riprova',
      he: 'נסה שוב',
    }),
    reload: t({
      en: 'Reload',
      ru: 'Обновить',
      fr: 'Actualiser',
      es: 'Actualizar',
      it: 'Aggiorna',
      he: 'רענן',
    }),
    close: t({ en: 'Close', ru: 'Закрыть', fr: 'Fermer', es: 'Cerrar', it: 'Chiudi', he: 'סגור' }),
  },
} satisfies Dictionary;

export default profileFollowListContent;
