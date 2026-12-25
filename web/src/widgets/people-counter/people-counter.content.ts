import { t, type Dictionary } from 'intlayer';
export default { key: 'people-counter', content: {
  label: t({ en: 'Members', ru: 'Участников', fr: 'Membres', es: 'Miembros', it: 'Iscritti', he: 'משתתפים' }),
  loading: t({ en: 'Loading…', ru: 'Загрузка…', fr: 'Chargement…', es: 'Cargando…', it: 'Caricamento…', he: 'טוען…' }),
  retry: t({ en: 'Retry', ru: 'Повторить', fr: 'Réessayer', es: 'Reintentar', it: 'Riprova', he: 'נסה שוב' }),
} } satisfies Dictionary;
