import { t, type Dictionary } from 'intlayer';

export default {
  key: 'profile-details',
  content: {
    profileLoading: t({
      en: 'Loading profile…',
      ru: 'Загружаем профиль…',
      fr: 'Chargement du profil…',
      es: 'Cargando perfil…',
      it: 'Caricamento del profilo…',
      he: 'טוען את הפרופיל…',
    }),
    profileError: t({
      en: 'Could not load the profile.',
      ru: 'Не удалось загрузить профиль.',
      fr: 'Impossible de charger le profil.',
      es: 'No se pudo cargar el perfil.',
      it: 'Impossibile caricare il profilo.',
      he: 'לא ניתן לטעון את הפרופיל.',
    }),
    postsError: t({
      en: 'Could not load publications.',
      ru: 'Не удалось загрузить публикации.',
      fr: 'Impossible de charger les publications.',
      es: 'No se pudieron cargar las publicaciones.',
      it: 'Impossibile caricare le pubblicazioni.',
      he: 'לא ניתן לטעון פרסומים.',
    }),
    postsLoading: t({
      en: 'Loading publications…',
      ru: 'Загружаем публикации…',
      fr: 'Chargement des publications…',
      es: 'Cargando publicaciones…',
      it: 'Caricamento delle pubblicazioni…',
      he: 'טוען פרסומים…',
    }),
    postsEmpty: t({
      en: 'No publications yet.',
      ru: 'Публикаций пока нет.',
      fr: 'Aucune publication pour le moment.',
      es: 'Todavía no hay publicaciones.',
      it: 'Nessuna pubblicazione al momento.',
      he: 'עדיין אין פרסומים.',
    }),
    postsLoadingMore: t({
      en: 'Loading more publications…',
      ru: 'Загружаем ещё публикации…',
      fr: 'Chargement d’autres publications…',
      es: 'Cargando más publicaciones…',
      it: 'Caricamento di altre pubblicazioni…',
      he: 'טוען פרסומים נוספים…',
    }),
    postError: t({
      en: 'Could not load this publication.',
      ru: 'Не удалось загрузить эту публикацию.',
      fr: 'Impossible de charger cette publication.',
      es: 'No se pudo cargar esta publicación.',
      it: 'Impossibile caricare questa pubblicazione.',
      he: 'לא ניתן לטעון את הפרסום הזה.',
    }),
  },
} satisfies Dictionary;
