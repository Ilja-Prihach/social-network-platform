import { t, type Dictionary } from 'intlayer';
const searchContent = { key: 'message-search', content: {
  title: t({"ru": "Поиск сообщений", "en": "Search messages", "fr": "Rechercher des messages", "es": "Buscar mensajes", "it": "Cerca messaggi", "he": "חיפוש הודעות"}),
  local: t({"ru": "Поиск в диалоге", "en": "Search this chat", "fr": "Rechercher dans ce chat", "es": "Buscar en este chat", "it": "Cerca in questa chat", "he": "חיפוש בשיחה"}),
  placeholder: t({"ru": "Найти сообщение…", "en": "Find a message…", "fr": "Trouver un message…", "es": "Buscar un mensaje…", "it": "Trova un messaggio…", "he": "חיפוש הודעה…"}),
  hint: t({"ru": "Введите от 2 до 200 символов", "en": "Enter 2 to 200 characters", "fr": "Saisissez 2 à 200 caractères", "es": "Introduce de 2 a 200 caracteres", "it": "Inserisci da 2 a 200 caratteri", "he": "הזינו 2 עד 200 תווים"}),
  empty: t({"ru": "Ничего не найдено", "en": "No messages found", "fr": "Aucun message trouvé", "es": "No se encontraron mensajes", "it": "Nessun messaggio trovato", "he": "לא נמצאו הודעות"}),
  loading: t({"ru": "Ищем сообщения…", "en": "Searching…", "fr": "Recherche…", "es": "Buscando…", "it": "Ricerca…", "he": "מחפשים…"}),
  failed: t({"ru": "Не удалось выполнить поиск", "en": "Search unavailable", "fr": "Recherche indisponible", "es": "Búsqueda no disponible", "it": "Ricerca non disponibile", "he": "החיפוש אינו זמין"}),
  retry: t({"ru": "Повторить", "en": "Retry", "fr": "Réessayer", "es": "Reintentar", "it": "Riprova", "he": "ניסיון נוסף"}),
  more: t({"ru": "Ещё результаты", "en": "More results", "fr": "Plus de résultats", "es": "Más resultados", "it": "Altri risultati", "he": "תוצאות נוספות"}),
  close: t({"ru": "Закрыть поиск", "en": "Close search", "fr": "Fermer la recherche", "es": "Cerrar búsqueda", "it": "Chiudi ricerca", "he": "סגירת החיפוש"}),
  you: t({"ru": "Вы", "en": "You", "fr": "Vous", "es": "Tú", "it": "Tu", "he": "אתם"}),
} } satisfies Dictionary;
export default searchContent;
