import { t, type Dictionary } from 'intlayer';

const googleOAuthContent = {
  key: 'google-oauth',
  content: {
    title: t({ en: 'Sign in with Google', ru: 'Вход через Google', fr: 'Connexion avec Google', es: 'Iniciar sesión con Google', it: 'Accedi con Google', he: 'כניסה עם Google' }),
    pending: t({ en: 'Completing sign-in…', ru: 'Завершаем вход…', fr: 'Connexion en cours…', es: 'Completando el acceso…', it: 'Accesso in corso…', he: 'הכניסה מתבצעת…' }),
    link: t({ en: 'This email already has an account. Enter its password to connect Google.', ru: 'Для этой почты уже есть аккаунт. Введите его пароль, чтобы подключить Google.', fr: 'Un compte utilise déjà cet e-mail. Saisissez son mot de passe pour associer Google.', es: 'Ya existe una cuenta con este correo. Introduce su contraseña para vincular Google.', it: 'Esiste già un account con questa email. Inserisci la sua password per collegare Google.', he: 'כבר קיים חשבון עם כתובת זו. יש להזין את הסיסמה שלו כדי לחבר את Google.' }),
    password: t({ en: 'Account password', ru: 'Пароль аккаунта', fr: 'Mot de passe du compte', es: 'Contraseña de la cuenta', it: 'Password dell’account', he: 'סיסמת החשבון' }),
    submit: t({ en: 'Connect and sign in', ru: 'Подключить и войти', fr: 'Associer et se connecter', es: 'Vincular e iniciar sesión', it: 'Collega e accedi', he: 'חיבור וכניסה' }),
    cancelled: t({ en: 'Google sign-in was cancelled.', ru: 'Вход через Google отменён.', fr: 'La connexion Google a été annulée.', es: 'Se canceló el acceso con Google.', it: 'L’accesso con Google è stato annullato.', he: 'הכניסה עם Google בוטלה.' }),
    expired: t({ en: 'This sign-in attempt has expired. Start again.', ru: 'Время этой попытки входа истекло. Начните заново.', fr: 'Cette tentative a expiré. Recommencez.', es: 'Este intento ha caducado. Empieza de nuevo.', it: 'Questo tentativo è scaduto. Ricomincia.', he: 'תוקף ניסיון הכניסה פג. יש להתחיל מחדש.' }),
    failed: t({ en: 'Could not complete Google sign-in. Please try again.', ru: 'Не удалось завершить вход через Google. Попробуйте ещё раз.', fr: 'La connexion Google a échoué. Réessayez.', es: 'No se pudo completar el acceso con Google. Inténtalo de nuevo.', it: 'Impossibile completare l’accesso con Google. Riprova.', he: 'לא ניתן להשלים את הכניסה עם Google. יש לנסות שוב.' }),
    retryMe: t({ en: 'Sign-in completed, but the account could not be loaded. Retry loading it.', ru: 'Вход завершён, но аккаунт не загрузился. Повторите загрузку.', fr: 'Connexion terminée, mais le compte n’a pas pu être chargé. Réessayez.', es: 'El acceso terminó, pero no se pudo cargar la cuenta. Reintenta la carga.', it: 'Accesso completato, ma impossibile caricare l’account. Riprova.', he: 'הכניסה הושלמה, אך לא ניתן לטעון את החשבון. יש לנסות לטעון שוב.' }),
    retryLink: t({ en: 'Could not load the account connection request. Retry loading it.', ru: 'Не удалось загрузить запрос привязки аккаунта. Повторите загрузку.', fr: 'Impossible de charger la demande d’association. Réessayez.', es: 'No se pudo cargar la solicitud de vinculación. Reintenta la carga.', it: 'Impossibile caricare la richiesta di collegamento. Riprova.', he: 'לא ניתן לטעון את בקשת חיבור החשבון. יש לנסות שוב.' }),
    retry: t({ en: 'Retry loading', ru: 'Повторить загрузку', fr: 'Réessayer le chargement', es: 'Reintentar carga', it: 'Riprova il caricamento', he: 'ניסיון טעינה נוסף' }),
    restart: t({ en: 'Start Google sign-in again', ru: 'Начать вход через Google заново', fr: 'Recommencer avec Google', es: 'Empezar de nuevo con Google', it: 'Ricomincia con Google', he: 'התחלת כניסה מחדש עם Google' }),
    signIn: t({ en: 'Back to sign in', ru: 'Вернуться ко входу', fr: 'Retour à la connexion', es: 'Volver al inicio de sesión', it: 'Torna all’accesso', he: 'חזרה לכניסה' }),
    forgotPassword: t({ en: 'Forgot password?', ru: 'Забыли пароль?', fr: 'Mot de passe oublié ?', es: '¿Olvidaste la contraseña?', it: 'Password dimenticata?', he: 'שכחת את הסיסמה?' }),
    wrongPassword: t({ en: 'Incorrect password. Try again.', ru: 'Неверный пароль. Попробуйте ещё раз.', fr: 'Mot de passe incorrect. Réessayez.', es: 'Contraseña incorrecta. Inténtalo de nuevo.', it: 'Password errata. Riprova.', he: 'סיסמה שגויה. יש לנסות שוב.' }),
    rateLimited: t({ en: 'Too many attempts. Please start again later.', ru: 'Слишком много попыток. Начните заново немного позже.', fr: 'Trop de tentatives. Recommencez plus tard.', es: 'Demasiados intentos. Empieza de nuevo más tarde.', it: 'Troppi tentativi. Ricomincia più tardi.', he: 'יותר מדי ניסיונות. יש להתחיל מחדש מאוחר יותר.' }),
    unavailable: t({ en: 'Temporarily unavailable. Please try again.', ru: 'Временно недоступно. Попробуйте ещё раз.', fr: 'Service temporairement indisponible. Réessayez.', es: 'Temporalmente no disponible. Inténtalo de nuevo.', it: 'Temporaneamente non disponibile. Riprova.', he: 'לא זמין כרגע. יש לנסות שוב.' }),
  },
} satisfies Dictionary;

export default googleOAuthContent;
