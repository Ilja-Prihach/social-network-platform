import { t, type Dictionary } from 'intlayer';

const postLikesSummaryContent = {
  key: 'post-likes-summary',
  content: {
    named: t({
      en: 'Liked by {name}',
      ru: 'Нравится {name}',
      fr: 'Mention J’aime de {name}',
      es: 'Le gusta a {name}',
      it: 'Piace a {name}',
      he: '{name} אהב/ה',
    }),
    namedOne: t({
      en: 'Liked by {name} and {count} other',
      ru: 'Нравится {name} и ещё {count} пользователю',
      fr: 'Mentions J’aime de {name} et de {count} autre personne',
      es: 'Les gusta a {name} y a {count} persona más',
      it: 'Piace a {name} e a {count} altra persona',
      he: '{name} ועוד {count} אדם אהבו',
    }),
    namedFew: t({
      en: 'Liked by {name} and {count} others',
      ru: 'Нравится {name} и ещё {count} пользователям',
      fr: 'Mentions J’aime de {name} et de {count} autres personnes',
      es: 'Les gusta a {name} y a {count} personas más',
      it: 'Piace a {name} e ad altre {count} persone',
      he: '{name} ועוד {count} אנשים אהבו',
    }),
    namedOther: t({
      en: 'Liked by {name} and {count} others',
      ru: 'Нравится {name} и ещё {count} пользователям',
      fr: 'Mentions J’aime de {name} et de {count} autres personnes',
      es: 'Les gusta a {name} y a {count} personas más',
      it: 'Piace a {name} e ad altre {count} persone',
      he: '{name} ועוד {count} אנשים אהבו',
    }),
    countOne: t({
      en: '{count} like',
      ru: '{count} отметка «Нравится»',
      fr: '{count} mention J’aime',
      es: '{count} Me gusta',
      it: '{count} Mi piace',
      he: '{count} לייק',
    }),
    countFew: t({
      en: '{count} likes',
      ru: '{count} отметки «Нравится»',
      fr: '{count} mentions J’aime',
      es: '{count} Me gusta',
      it: '{count} Mi piace',
      he: '{count} לייקים',
    }),
    countOther: t({
      en: '{count} likes',
      ru: '{count} отметок «Нравится»',
      fr: '{count} mentions J’aime',
      es: '{count} Me gusta',
      it: '{count} Mi piace',
      he: '{count} לייקים',
    }),
  },
} satisfies Dictionary;

export default postLikesSummaryContent;
