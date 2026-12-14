'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useDictionary } from 'next-intlayer';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import content from './modal.content';
import styles from './ModalWindow.module.scss';

type ModalOptions = {
  title?: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  confirmVariant?: 'primary' | 'secondary' | 'outline' | 'text' | 'sidebar';
  cancelVariant?: 'primary' | 'secondary' | 'outline' | 'text' | 'sidebar';
  onConfirm?: () => void;
  onCancel?: () => void;
};

let showModalFunc: ((options: ModalOptions) => void) | undefined;
export const showModal = (options: ModalOptions) => showModalFunc?.(options);

export const ModalWindow = () => {
  const [modalProps, setModalProps] = useState<ModalOptions | null>(null);

  useEffect(() => {
    const show = (options: ModalOptions) => setModalProps(options);
    showModalFunc = show;
    return () => {
      if (showModalFunc === show) showModalFunc = undefined;
    };
  }, []);

  return modalProps ? (
    <GlobalModalDialog options={modalProps} onDismiss={() => setModalProps(null)} />
  ) : null;
};

function GlobalModalDialog({
  options,
  onDismiss,
}: {
  options: ModalOptions;
  onDismiss: () => void;
}) {
  const text = useDictionary(content);
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const dismiss = () => {
    dialogRef.current?.close();
    onDismiss();
  };
  const confirm = () => {
    options.onConfirm?.();
    dismiss();
  };
  const cancel = () => {
    options.onCancel?.();
    dismiss();
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.modal}
      aria-modal="true"
      aria-labelledby={options.title ? `${id}-title` : undefined}
      aria-label={options.title ? undefined : text.dialog.value}
      aria-describedby={options.description ? `${id}-description` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <div className={styles.title_wrapper}>
        {options.title && (
          <h2 id={`${id}-title`} className={styles.title}>
            {options.title}
          </h2>
        )}
        <Button
          type="button"
          variant="text"
          className={styles.close_button}
          aria-label={text.close.value}
          onClick={dismiss}
        >
          <span aria-hidden>
            <Icon iconId="close-outline" />
          </span>
        </Button>
      </div>
      {options.description && (
        <p id={`${id}-description`} className={styles.description}>
          {options.description}
        </p>
      )}
      <div className={styles.button_wrapper}>
        <Button type="button" variant={options.confirmVariant ?? 'primary'} onClick={confirm}>
          {options.confirmText || text.confirm.value}
        </Button>
        {options.cancelText && (
          <Button type="button" variant={options.cancelVariant ?? 'text'} onClick={cancel}>
            {options.cancelText}
          </Button>
        )}
      </div>
    </dialog>
  );
}
