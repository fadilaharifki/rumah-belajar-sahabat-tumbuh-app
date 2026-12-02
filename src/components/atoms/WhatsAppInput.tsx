import { Input, type InputProps } from './Input';

type WhatsAppInputProps = Omit<InputProps, 'type' | 'inputMode' | 'autoComplete' | 'pattern' | 'value' | 'onChange' | 'isCurrency'> & {
  value: string;
  onChange: (value: string) => void;
};

export function toWhatsAppDigits(value: string) {
  return value.replace(/[^0-9]/g, '');
}

export function WhatsAppInput({ value, onChange, ...props }: WhatsAppInputProps) {
  return (
    <Input
      {...props}
      type="tel"
      inputMode="numeric"
      autoComplete="tel"
      pattern="[0-9]*"
      value={value}
      onChange={(event) => onChange(toWhatsAppDigits(event.target.value))}
    />
  );
}
