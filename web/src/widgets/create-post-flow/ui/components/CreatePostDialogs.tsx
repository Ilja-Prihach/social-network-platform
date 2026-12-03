import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { useDictionary } from 'next-intlayer';
import createPostFlowContent from '@/features/create-post/model/create-post-flow.content';
import styles from '../CreatePostFlowWidget.module.scss';

type Props = {
  isBusy: boolean;
  onContinueEditing: () => void;
  onDiscardChanges: () => void;
  onCloseValidation: () => void;
  onSaveDraft: () => void;
  showCloseConfirm: boolean;
  validationMessage: string | null;
};

export function CreatePostDialogs({
  isBusy,
  onContinueEditing,
  onDiscardChanges,
  onCloseValidation,
  onSaveDraft,
  showCloseConfirm,
  validationMessage,
}: Props) {
  const dictionary = useDictionary(createPostFlowContent);

  return (
    <>
      {showCloseConfirm && (
        <div className={styles.dialog_overlay}>
          <div className={`${styles.dialog} ${styles.close_dialog}`}>
            <div className={styles.dialog_header}>
              <h2>{dictionary.closePublicationTitle}</h2>
              <Button
                variant="text"
                className={styles.icon_btn}
                disabled={isBusy}
                onClick={onContinueEditing}
                aria-label={dictionary.close.value}
              >
                <Icon iconId="close-outline" />
              </Button>
            </div>

            <p>{dictionary.closePublicationDescription}</p>

            <div className={`${styles.dialog_actions} ${styles.close_actions}`}>
              <Button variant="primary" disabled={isBusy} onClick={onSaveDraft}>
                {dictionary.saveDraft}
              </Button>
              <Button variant="outline" disabled={isBusy} onClick={onDiscardChanges}>
                {dictionary.discard}
              </Button>
              <Button variant="text" disabled={isBusy} onClick={onContinueEditing}>
                {dictionary.continueEditing}
              </Button>
            </div>
          </div>
        </div>
      )}

      {validationMessage && (
        <div className={styles.dialog_overlay}>
          <div className={styles.dialog}>
            <div className={styles.dialog_header}>
              <h2>{dictionary.validationErrorTitle}</h2>
              <Button
                variant="text"
                className={styles.icon_btn}
                onClick={onCloseValidation}
                aria-label={dictionary.close.value}
              >
                <Icon iconId="close-outline" />
              </Button>
            </div>

            <p>{validationMessage}</p>

            <div className={styles.dialog_actions}>
              <Button variant="primary" onClick={onCloseValidation}>
                {dictionary.ok}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
