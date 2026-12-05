import { t, type Dictionary } from 'intlayer';

const headerNotificationsContent = {
  key: 'header-notifications',
  content: {
    profileFollow: t({
      en: '{name} started following you',
      ru: '{name} подписался на вас',
      fr: '{name} vous suit désormais',
      es: '{name} empezó a seguirte',
      it: '{name} ha iniziato a seguirti',
      he: '{name} התחיל/ה לעקוב אחריך',
    }),
    postLike: t({
      en: '{name} liked your post',
      ru: '{name} поставил(а) лайк вашей публикации',
      fr: '{name} a aimé votre publication',
      es: 'A {name} le gustó tu publicación',
      it: '{name} ha messo mi piace al tuo post',
      he: '{name} אהב/ה את הפוסט שלך',
    }),
    readError: t({
      en: 'Could not mark the notification as read. Try again.',
      ru: 'Не удалось отметить уведомление прочитанным. Попробуйте ещё раз.',
      fr: 'Impossible de marquer la notification comme lue. Réessayez.',
      es: 'No se pudo marcar la notificación como leída. Inténtalo de nuevo.',
      it: 'Impossibile segnare la notifica come letta. Riprova.',
      he: 'לא ניתן לסמן את ההתראה כנקראה. נסו שוב.',
    }),
    title: t({
      en: 'Notifications',
      he: 'התראות',
      fr: 'Notifications',
      es: 'Notificaciones',
      ru: 'Уведомления',
      it: 'Notifiche',
    }),
    itemTitle: t({
      en: 'New notification!',
      he: 'התראה חדשה!',
      fr: 'Nouvelle notification !',
      es: 'Nueva notificación',
      ru: 'Новое уведомление!',
      it: 'Nuova notifica!',
    }),
    newLabel: t({
      en: 'New',
      he: 'חדש',
      fr: 'Nouveau',
      es: 'Nuevo',
      ru: 'Новое',
      it: 'Nuovo',
    }),
    emptyState: t({
      en: 'No notifications yet',
      he: 'אין התראות עדיין',
      fr: 'Aucune notification pour le moment',
      es: 'Aún no hay notificaciones',
      ru: 'Уведомлений пока нет',
      it: 'Nessuna notifica per ora',
    }),
    loadError: t({
      en: 'Failed to load notifications',
      he: 'לא הצלחנו לטעון התראות',
      fr: 'Impossible de charger les notifications',
      es: 'No se pudieron cargar las notificaciones',
      ru: 'Не удалось загрузить уведомления',
      it: 'Impossibile caricare le notifiche',
    }),
    openAriaLabel: t({
      en: 'Open notifications',
      he: 'פתח התראות',
      fr: 'Ouvrir les notifications',
      es: 'Abrir notificaciones',
      ru: 'Открыть уведомления',
      it: 'Apri notifiche',
    }),
    justNow: t({
      en: 'just now',
      he: 'רק עכשיו',
      fr: "à l'instant",
      es: 'justo ahora',
      ru: 'только что',
      it: 'proprio ora',
    }),
  },
} satisfies Dictionary;

export default headerNotificationsContent;
