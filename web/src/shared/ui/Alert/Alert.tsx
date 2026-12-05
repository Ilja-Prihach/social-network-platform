'use client';

import { useState, useEffect } from 'react';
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
let showAlertFunc: (text: string, variant: AlertVariant, iconId?: string) => void;

export const showAlert = (text: string, variant: AlertVariant, iconId?: string) => {
  showAlertFunc?.(text, variant, iconId);
};

export const Alert = () => {
  const [alerts, setAlerts] = useState<Toast[]>([]);

  useEffect(() => {
    showAlertFunc = (text: string, variant: AlertVariant, iconId?: string) => {
      const id = crypto.randomUUID();
      setAlerts((prev) => [...prev, { id, text, variant, iconId }]);

      setTimeout(() => {
        setAlerts((prev) => prev.filter((a) => a.id !== id));
      }, 4000);
    };
  }, []);

  return (
    <div className={styles.container}>
      {alerts.map((alert) => (
        <div
          key={alert.id}
          className={clsx(styles.alert, styles[alert.variant])}
          role={alert.variant === 'notification' ? 'status' : undefined}
        >
          {alert.variant === 'notification' && (
            <span className={styles.notification_icon} aria-hidden>
              <Icon iconId={alert.iconId ?? 'heart-outline'} width="20" height="20" />
            </span>
          )}
          <span className={styles.text}>{alert.text}</span>
          <Button
            variant="text"
            className={styles.close_button}
            onClick={() => setAlerts((prev) => prev.filter((a) => a.id !== alert.id))}
          >
            <Icon iconId="close-outline" style={{ color: 'var(--light-100-color)' }} />
          </Button>
        </div>
      ))}
    </div>
  );
};

//как использовать, на примере кнопки
// onClick={() => showAlert("Your settings are saved", "success")}
// onClick={() => showAlert("Error! Server is not available", "error")}
