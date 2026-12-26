import { t, type Dictionary } from 'intlayer';

const statisticsContent = {
  key: 'statistics',
  content: {
    postsCount: t({
      en: 'Posts',
      ru: 'Публикации',
      fr: 'Publications',
      es: 'Publicaciones',
      it: 'Pubblicazioni',
      he: 'פרסומים',
    }),
    followersCount: t({
      en: 'Followers',
      ru: 'Подписчики',
      fr: 'Abonnés',
      es: 'Seguidores',
      it: 'Follower',
      he: 'עוקבים',
    }),
    likesCount: t({
      en: 'Likes',
      ru: 'Лайки',
      fr: 'Mentions J’aime',
      es: 'Me gusta',
      it: 'Mi piace',
      he: 'לייקים',
    }),
    commentsCount: t({
      en: 'Comments',
      ru: 'Комментарии',
      fr: 'Commentaires',
      es: 'Comentarios',
      it: 'Commenti',
      he: 'תגובות',
    }),
  },
} satisfies Dictionary;

export default statisticsContent;
