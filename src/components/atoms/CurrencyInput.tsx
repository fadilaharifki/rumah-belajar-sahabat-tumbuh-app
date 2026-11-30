import { Input, type InputProps } from './Input';

interface CurrencyInputProps extends Omit<InputProps, 'type' | 'defaultValue' | 'inputMode' | 'isCurrency' | 'onChange' | 'value'> {
  value: string;
  onValueChange: (value: string) => void;
}

export function CurrencyInput({
  value,
  onValueChange,
  name,
  disabled,
  currencyPrefix = 'Rp ',
  placeholder = `${currencyPrefix}0`,
  ...props
}: CurrencyInputProps) {
  return (
    <>
      <Input
        {...props}
        type="currency"
        value={value}
        disabled={disabled}
        currencyPrefix={currencyPrefix}
        placeholder={placeholder}
        onChange={(event) => onValueChange(event.target.value)}
      />
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
    </>
  );
}
