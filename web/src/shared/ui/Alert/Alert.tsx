'use client';

import { useState, useEffect } from 'react';
import { useDictionary } from 'next-intlayer';
import content from './alert.content';
import clsx from 'clsx';
import { Button } from '@/shared/ui/Button';
import styles from './Alert.module.scss';
import { Icon } from '@/shared/ui/Icon';

type AlertVariant = 'success' | 'error' | 'notification';

type Toast = {
  id: string;
  text: string;
  variant: AlertVariant;
  iconId?: string;
};

// Глобальная функция для вызова алерта из любого места
let showAlertFunc: ((text: string, variant: AlertVariant, iconId?: string) => void) | undefined;

export const showAlert = (text: string, variant: AlertVariant, iconId?: string) => {
  showAlertFunc?.(text, variant, iconId);
};

export const Alert = () => {
  const text = useDictionary(content);
  const [alerts, setAlerts] = useState<Toast[]>([]);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const show = (text: string, variant: AlertVariant, iconId?: string) => {
      const id = crypto.randomUUID();
      setAlerts((prev) => [...prev, { id, text, variant, iconId }]);

      const timer = setTimeout(() => {
        timers.delete(timer);
        setAlerts((prev) => prev.filter((a) => a.id !== id));
      }, 4000);
      timers.add(timer);
    };
    showAlertFunc = show;
    return () => {
      if (showAlertFunc === show) showAlertFunc = undefined;
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className={styles.container}>
      {alerts.map((alert) => (
        <div
          key={alert.id}
          className={clsx(styles.alert, styles[alert.variant])}
          role={alert.variant === 'error' ? 'alert' : 'status'}
        >
          <span className={styles.notification_icon} aria-hidden>
            {alert.variant === 'error' ? (
              '!'
            ) : (
              <Icon
                iconId={
                  alert.variant === 'success'
                    ? 'checkmark-outline'
                    : (alert.iconId ?? 'heart-outline')
                }
                width="20"
                height="20"
              />
            )}
          </span>
          <span className={styles.text}>{alert.text}</span>
          <Button
            type="button"
            variant="text"
            className={styles.close_button}
            aria-label={text.close.value}
            onClick={() => setAlerts((prev) => prev.filter((a) => a.id !== alert.id))}
          >
            <span aria-hidden>
              <Icon iconId="close-outline" />
            </span>
          </Button>
        </div>
      ))}
    </div>
  );
};

//как использовать, на примере кнопки
// onClick={() => showAlert("Your settings are saved", "success")}
// onClick={() => showAlert("Error! Server is not available", "error")}
