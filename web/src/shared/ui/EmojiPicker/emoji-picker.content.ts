import { t, type Dictionary } from 'intlayer';

export default {
  key: 'emoji-picker',
  content: {
    label: t({
      en: 'Choose an emoji',
      ru: 'Выбрать эмодзи',
      fr: 'Choisir un emoji',
      es: 'Elegir emoji',
      it: 'Scegli emoji',
      he: 'בחר אימוג׳י',
    }),
    thumbsUp: t({
      en: 'Thumbs up',
      ru: 'Нравится',
      fr: 'Pouce levé',
      es: 'Me gusta',
      it: 'Mi piace',
      he: 'אהבתי',
    }),
    heart: t({ en: 'Heart', ru: 'Сердце', fr: 'Cœur', es: 'Corazón', it: 'Cuore', he: 'לב' }),
    laugh: t({ en: 'Laugh', ru: 'Смех', fr: 'Rire', es: 'Risa', it: 'Risata', he: 'צחוק' }),
    surprise: t({
      en: 'Surprised',
      ru: 'Удивление',
      fr: 'Surprise',
      es: 'Sorpresa',
      it: 'Sorpresa',
      he: 'הפתעה',
    }),
    sad: t({
      en: 'Sad',
      ru: 'Грусть',
      fr: 'Tristesse',
      es: 'Tristeza',
      it: 'Tristezza',
      he: 'עצב',
    }),
    fire: t({ en: 'Fire', ru: 'Огонь', fr: 'Feu', es: 'Fuego', it: 'Fuoco', he: 'אש' }),
  },
} satisfies Dictionary;
