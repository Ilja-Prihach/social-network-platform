import { t, type Dictionary } from 'intlayer';
const voiceContent = {
  key: 'message-voice',
  content: {
    message: t({ ru:'Голосовое сообщение', en:'Voice message', fr:'Message vocal', es:'Mensaje de voz', it:'Messaggio vocale', he:'הודעה קולית' }),
    record: t({ ru:'Записать голосовое', en:'Record voice message', fr:'Enregistrer un message', es:'Grabar mensaje de voz', it:'Registra messaggio vocale', he:'הקלטת הודעה קולית' }),
    requesting: t({ ru:'Ожидаем разрешение микрофона…', en:'Waiting for microphone permission…', fr:'Autorisation du microphone…', es:'Esperando permiso del micrófono…', it:'In attesa del microfono…', he:'ממתינים להרשאת מיקרופון…' }),
    stop: t({ ru:'Остановить запись', en:'Stop recording', fr:'Arrêter', es:'Detener grabación', it:'Ferma registrazione', he:'עצירת הקלטה' }),
    cancel: t({ ru:'Удалить запись', en:'Discard recording', fr:'Supprimer', es:'Descartar grabación', it:'Elimina registrazione', he:'מחיקת הקלטה' }),
    add: t({ ru:'Добавить к сообщению', en:'Add to message', fr:'Ajouter au message', es:'Añadir al mensaje', it:'Aggiungi al messaggio', he:'הוספה להודעה' }),
    preview: t({ ru:'Предпрослушивание', en:'Preview recording', fr:'Préécouter', es:'Escuchar grabación', it:'Ascolta anteprima', he:'האזנה מקדימה' }),
    limit: t({ ru:'До 5 минут · 20 МиБ', en:'Up to 5 minutes · 20 MiB', fr:'5 minutes · 20 Mio maximum', es:'Hasta 5 minutos · 20 MiB', it:'Fino a 5 minuti · 20 MiB', he:'עד 5 דקות · 20 MiB' }),
    microphone: t({ ru:'Нет доступа к микрофону. Проверьте разрешение и подключение.', en:'Microphone unavailable. Check permissions and connection.', fr:'Microphone indisponible. Vérifiez les autorisations.', es:'Micrófono no disponible. Revisa los permisos.', it:'Microfono non disponibile. Controlla i permessi.', he:'המיקרופון אינו זמין. בדקו הרשאות וחיבור.' }),
    unsupported: t({ ru:'Этот браузер не поддерживает запись голосовых.', en:'This browser cannot record voice messages.', fr:'Ce navigateur ne permet pas l’enregistrement.', es:'Este navegador no permite grabar voz.', it:'Il browser non supporta la registrazione vocale.', he:'הדפדפן אינו תומך בהקלטת הודעות.' }),
    failed: t({ ru:'Не удалось записать голосовое. Попробуйте ещё раз.', en:'Recording failed. Try again.', fr:'Échec de l’enregistrement. Réessayez.', es:'No se pudo grabar. Inténtalo de nuevo.', it:'Registrazione non riuscita. Riprova.', he:'ההקלטה נכשלה. נסו שוב.' }),
    tooLarge: t({ ru:'Запись превышает 20 МиБ.', en:'Recording exceeds 20 MiB.', fr:'L’enregistrement dépasse 20 Mio.', es:'La grabación supera 20 MiB.', it:'La registrazione supera 20 MiB.', he:'ההקלטה חורגת מ־20 MiB.' }),
    play: t({ ru:'Воспроизвести', en:'Play', fr:'Lire', es:'Reproducir', it:'Riproduci', he:'ניגון' }),
    pause: t({ ru:'Пауза', en:'Pause', fr:'Pause', es:'Pausa', it:'Pausa', he:'השהיה' }),
    seek: t({ ru:'Позиция воспроизведения', en:'Playback position', fr:'Position de lecture', es:'Posición de reproducción', it:'Posizione di riproduzione', he:'מיקום הניגון' }),
    speed: t({ ru:'Скорость воспроизведения', en:'Playback speed', fr:'Vitesse de lecture', es:'Velocidad de reproducción', it:'Velocità di riproduzione', he:'מהירות הניגון' }),
    unavailable: t({ ru:'Не удалось воспроизвести. Можно скачать файл.', en:'Unable to play. You can download the file.', fr:'Lecture impossible. Téléchargez le fichier.', es:'No se puede reproducir. Puedes descargar el archivo.', it:'Riproduzione non disponibile. Scarica il file.', he:'לא ניתן לנגן. אפשר להוריד את הקובץ.' }),
    download: t({ ru:'Скачать запись', en:'Download recording', fr:'Télécharger', es:'Descargar grabación', it:'Scarica registrazione', he:'הורדת ההקלטה' }),
  },
} satisfies Dictionary;
export default voiceContent;
