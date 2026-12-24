'use client';

import { type ReactNode, useMemo, useState } from 'react';
import { DatePicker } from '@/shared/ui/DatePicker';
import { useDictionary } from 'next-intlayer';
import calendarContent from '@/shared/ui/DatePicker/DatePicker.content';
import { Icon } from '@/shared/ui/Icon';
import { Input } from '@/shared/ui/Input';
import { formatDateOfBirthInputValue, parseDateOfBirthInputValue } from '../../model/dateOfBirth';
import styles from './DateOfBirthField.module.scss';

type DateOfBirthFieldProps = {
  label: string;
  value: string;
  placeholder: string;
  error?: ReactNode;
  disabled?: boolean;
  onChange: (value: string) => void;
};

export const DateOfBirthField = ({
  label,
  value,
  placeholder,
  error,
  disabled = false,
  onChange,
}: DateOfBirthFieldProps) => {
  const calendarText = useDictionary(calendarContent);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const selectedDate = useMemo(() => parseDateOfBirthInputValue(value), [value]);

  const onDateSelect = (nextValue: { start: Date | null; end: Date | null }) => {
    if (disabled || !nextValue.start) return;
    onChange(formatDateOfBirthInputValue(nextValue.start));
  };

  return (
    <div className={styles.date_of_birth_field}>
      <Input
        label={label}
        leftIcon={<Icon iconId="calendar-outline" width="18" height="18" />}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        error={error}
        disabled={disabled}
        rightIconLabel={`${label}: ${calendarText.calendar.value}`}
        rightIcon={<Icon iconId="calendar-outline" width="20" height="20" />}
        onRightIconClick={() => {
          if (!disabled) setIsDatePickerOpen(true);
        }}
      />
      <DatePicker
        className={styles.date_picker_popup}
        value={{ start: selectedDate, end: null }}
        onChange={onDateSelect}
        selectionMode="single"
        isOpen={isDatePickerOpen && !disabled}
        onOpenChange={setIsDatePickerOpen}
        renderTrigger={false}
      />
    </div>
  );
};
