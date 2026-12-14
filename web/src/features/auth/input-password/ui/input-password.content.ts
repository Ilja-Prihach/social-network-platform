import { t, type Dictionary } from 'intlayer';

export default {
  key: 'input-password-actions',
  content: {
    show: t({
      en: 'Show password',
      ru: 'Показать пароль',
      he: 'הצגת הסיסמה',
      fr: 'Afficher le mot de passe',
      es: 'Mostrar contraseña',
      it: 'Mostra password',
    }),
    hide: t({
      en: 'Hide password',
      ru: 'Скрыть пароль',
      he: 'הסתרת הסיסמה',
      fr: 'Masquer le mot de passe',
      es: 'Ocultar contraseña',
      it: 'Nascondi password',
    }),
  },
} satisfies Dictionary;
