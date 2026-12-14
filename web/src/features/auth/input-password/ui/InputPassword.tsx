'use client';

import { useState } from 'react';
import { useDictionary } from 'next-intlayer';
import content from './input-password.content';
import { Input, InputProps } from '@/shared/ui/Input/Input';
import { Icon } from '@/shared/ui/Icon/Icon';

type InputPasswordProps = Omit<
  InputProps,
  'type' | 'rightIcon' | 'onRightIconClick' | 'rightIconLabel'
>;

export const InputPassword = (props: InputPasswordProps) => {
  const text = useDictionary(content);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <Input
      {...props}
      type={showPassword ? 'text' : 'password'}
      rightIcon={
        <Icon
          iconId={showPassword ? 'eye-off-outline' : 'eye-outline'}
          width="20px"
          height="20px"
        />
      }
      rightIconLabel={showPassword ? text.hide.value : text.show.value}
      onRightIconClick={() => setShowPassword((prev) => !prev)}
    />
  );
};
