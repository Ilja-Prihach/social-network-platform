import { t, type Dictionary } from 'intlayer';

const confirmationContent = {
  key: 'registration-confirmation',
  content: {
    title: t({
      en: 'Confirm your email',
      he: 'אשרו את האימייל',
      fr: 'Confirmez votre e-mail',
      es: 'Confirma tu correo',
      ru: 'Подтвердите email',
      it: 'Conferma la tua email',
    }),
    description: t({
      en: 'Press the button to confirm your email address.',
      he: 'לחצו על הכפתור כדי לאשר את כתובת האימייל.',
      fr: 'Appuyez sur le bouton pour confirmer votre adresse e-mail.',
      es: 'Pulsa el botón para confirmar tu dirección de correo.',
      ru: 'Нажмите кнопку, чтобы подтвердить адрес электронной почты.',
      it: 'Premi il pulsante per confermare il tuo indirizzo email.',
    }),
    confirm: t({
      en: 'Confirm email',
      he: 'אישור האימייל',
      fr: 'Confirmer l’e-mail',
      es: 'Confirmar correo',
      ru: 'Подтвердить email',
      it: 'Conferma email',
    }),
    confirming: t({
      en: 'Confirming…',
      he: 'האישור מתבצע…',
      fr: 'Confirmation…',
      es: 'Confirmando…',
      ru: 'Подтверждаем…',
      it: 'Conferma in corso…',
    }),
    successTitle: t({
      en: 'Email confirmed',
      he: 'האימייל אושר',
      fr: 'E-mail confirmé',
      es: 'Correo confirmado',
      ru: 'Email подтверждён',
      it: 'Email confermata',
    }),
    successDescription: t({
      en: 'Your email is confirmed. You can now sign in.',
      he: 'האימייל אושר. כעת ניתן להתחבר.',
      fr: 'Votre e-mail est confirmé. Vous pouvez maintenant vous connecter.',
      es: 'Tu correo está confirmado. Ya puedes iniciar sesión.',
      ru: 'Адрес подтверждён. Теперь можно войти в аккаунт.',
      it: 'La tua email è confermata. Ora puoi accedere.',
    }),
    signIn: t({
      en: 'Sign in',
      he: 'כניסה',
      fr: 'Se connecter',
      es: 'Iniciar sesión',
      ru: 'Войти',
      it: 'Accedi',
    }),
    invalidDescription: t({
      en: 'This link is invalid, expired or already used. Request another link if needed.',
      he: 'הקישור אינו תקין, פג תוקף או כבר נוצל. בקשו קישור נוסף במידת הצורך.',
      fr: 'Ce lien est invalide, expiré ou déjà utilisé. Demandez-en un autre si nécessaire.',
      es: 'El enlace no es válido, ha caducado o ya se ha usado. Solicita otro si lo necesitas.',
      ru: 'Ссылка недействительна, устарела или уже использована. При необходимости запросите новую.',
      it: 'Il link non è valido, è scaduto o è già stato usato. Richiedine un altro se necessario.',
    }),
    failed: t({
      en: 'Unable to confirm your email. Please try again.',
      he: 'לא ניתן לאשר את האימייל. נסו שוב.',
      fr: 'Impossible de confirmer votre e-mail. Réessayez.',
      es: 'No se pudo confirmar el correo. Inténtalo de nuevo.',
      ru: 'Не удалось подтвердить email. Попробуйте ещё раз.',
      it: 'Impossibile confermare l’email. Riprova.',
    }),
    resend: t({
      en: 'Request another link',
      he: 'בקשת קישור נוסף',
      fr: 'Demander un autre lien',
      es: 'Solicitar otro enlace',
      ru: 'Запросить новую ссылку',
      it: 'Richiedi un altro link',
    }),
  },
} satisfies Dictionary;

export default confirmationContent;
