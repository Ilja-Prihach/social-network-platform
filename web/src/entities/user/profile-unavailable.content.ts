import { t, type Dictionary } from 'intlayer';

export default {
  key: 'profile-unavailable',
  content: {
    loadError: t({
      en: 'Could not check your account. Please reload the page.',
      ru: 'Не удалось проверить аккаунт. Обновите страницу.',
      fr: 'Impossible de vérifier le compte. Rechargez la page.',
      es: 'No se pudo comprobar la cuenta. Recarga la página.',
      it: 'Impossibile verificare l’account. Ricarica la pagina.',
      he: 'לא ניתן לבדוק את החשבון. טענו את הדף מחדש.',
    }),
    title: t({
      en: 'Your full profile is not connected yet',
      ru: 'Полный профиль ещё не подключён',
      fr: 'Le profil complet n’est pas encore disponible',
      es: 'El perfil completo aún no está disponible',
      it: 'Il profilo completo non è ancora disponibile',
      he: 'הפרופיל המלא עדיין אינו זמין',
    }),
    description: t({
      en: 'Sign-in works. Profile viewing and editing will be added in a separate update.',
      ru: 'Вход уже работает. Просмотр и редактирование профиля появятся отдельным обновлением.',
      fr: 'La connexion fonctionne. La consultation et la modification du profil seront ajoutées séparément.',
      es: 'El inicio de sesión funciona. La consulta y edición del perfil se añadirán por separado.',
      it: 'L’accesso funziona. La visualizzazione e la modifica del profilo arriveranno separatamente.',
      he: 'ההתחברות פועלת. צפייה ועריכה של הפרופיל יתווספו בעדכון נפרד.',
    }),
  },
} satisfies Dictionary;
