import { t, type Dictionary } from 'intlayer';

const usernameSetupContent = {
  key: 'username-setup',
  content: {
    title: t({ en: "Choose a username", ru: "Выберите имя пользователя", fr: "Choisissez un nom d’utilisateur", es: "Elige un nombre de usuario", it: "Scegli un nome utente", he: "בחירת שם משתמש" }),
    label: t({ en: "Username", ru: "Имя пользователя", fr: "Nom d’utilisateur", es: "Nombre de usuario", it: "Nome utente", he: "שם משתמש" }),
    guidance: t({ en: "Use 3–30 Latin letters, digits or underscores.", ru: "От 3 до 30 латинских букв, цифр или знаков подчёркивания.", fr: "Utilisez 3 à 30 lettres latines, chiffres ou traits de soulignement.", es: "Usa entre 3 y 30 letras latinas, cifras o guiones bajos.", it: "Usa 3–30 lettere latine, cifre o trattini bassi.", he: "יש להשתמש ב־3–30 אותיות לטיניות, ספרות או קווים תחתונים." }),
    save: t({ en: "Save and continue", ru: "Сохранить и продолжить", fr: "Enregistrer et continuer", es: "Guardar y continuar", it: "Salva e continua", he: "שמירה והמשך" }),
    exit: t({ en: "Sign out", ru: "Выйти", fr: "Se déconnecter", es: "Cerrar sesión", it: "Esci", he: "יציאה" }),
    retry: t({ en: "Retry loading account", ru: "Повторить загрузку аккаунта", fr: "Réessayer le chargement du compte", es: "Reintentar cargar la cuenta", it: "Riprova a caricare l’account", he: "ניסיון נוסף לטעינת החשבון" }),
    loading: t({ en: "Loading account…", ru: "Загружаем аккаунт…", fr: "Chargement du compte…", es: "Cargando la cuenta…", it: "Caricamento dell’account…", he: "טעינת החשבון…" }),
    invalid: t({ en: "Use 3–30 Latin letters, digits or underscores.", ru: "Введите от 3 до 30 латинских букв, цифр или знаков подчёркивания.", fr: "Saisissez 3 à 30 lettres latines, chiffres ou traits de soulignement.", es: "Introduce entre 3 y 30 letras latinas, cifras o guiones bajos.", it: "Inserisci 3–30 lettere latine, cifre o trattini bassi.", he: "יש להזין 3–30 אותיות לטיניות, ספרות או קווים תחתונים." }),
    occupied: t({ en: "This username is already taken.", ru: "Это имя пользователя уже занято.", fr: "Ce nom d’utilisateur est déjà pris.", es: "Este nombre de usuario ya está ocupado.", it: "Questo nome utente è già in uso.", he: "שם המשתמש כבר תפוס." }),
    unavailable: t({ en: "Could not load or save your account. Please try again.", ru: "Не удалось загрузить или сохранить аккаунт. Попробуйте ещё раз.", fr: "Impossible de charger ou enregistrer votre compte. Réessayez.", es: "No se pudo cargar o guardar la cuenta. Inténtalo de nuevo.", it: "Impossibile caricare o salvare l’account. Riprova.", he: "לא ניתן לטעון או לשמור את החשבון. יש לנסות שוב." }),
    changed: t({ en: "Your account changed. Reload the page to continue.", ru: "Аккаунт изменился. Обновите страницу для продолжения.", fr: "Votre compte a changé. Rechargez la page pour continuer.", es: "Tu cuenta ha cambiado. Recarga la página para continuar.", it: "L’account è cambiato. Ricarica la pagina per continuare.", he: "החשבון השתנה. יש לטעון מחדש את הדף כדי להמשיך." }),
  },
} satisfies Dictionary;

export default usernameSetupContent;
