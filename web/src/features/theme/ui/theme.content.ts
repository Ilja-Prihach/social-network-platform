import { t, type Dictionary } from 'intlayer';

const themeContent = {
  key: 'web-theme',
  content: {
    label: t({
      en: 'Appearance',
      ru: 'Оформление',
      he: 'מראה',
      fr: 'Apparence',
      es: 'Apariencia',
      it: 'Aspetto',
    }),
    system: t({
      en: 'Use system setting',
      ru: 'Как в системе',
      he: 'לפי הגדרות המערכת',
      fr: 'Selon le système',
      es: 'Según el sistema',
      it: 'Come il sistema',
    }),
    light: t({
      en: 'Light theme',
      ru: 'Светлая тема',
      he: 'ערכת נושא בהירה',
      fr: 'Thème clair',
      es: 'Tema claro',
      it: 'Tema chiaro',
    }),
    dark: t({
      en: 'Dark theme',
      ru: 'Тёмная тема',
      he: 'ערכת נושא כהה',
      fr: 'Thème sombre',
      es: 'Tema oscuro',
      it: 'Tema scuro',
    }),
  },
} satisfies Dictionary;

export default themeContent;
