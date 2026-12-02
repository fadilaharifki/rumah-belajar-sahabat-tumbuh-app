import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/atoms/Input';
import { useDebounce } from '@/hooks/useDebounce';

type SearchInputProps = {
  onSearch: (query: string) => void;
  placeholder?: string;
  debounceMs?: number;
};

export function SearchInput({
  onSearch,
  placeholder = 'Cari…',
  debounceMs = 1000,
}: SearchInputProps) {
  const [value, setValue] = useState('');
  const lastQuery = useRef('');
  const query = useDebounce(value.trim(), debounceMs);

  useEffect(() => {
    if (query === lastQuery.current) return;

    lastQuery.current = query;
    onSearch(query);
  }, [query, onSearch]);

  return (
    <Input
      icon={Search}
      aria-label={placeholder}
      placeholder={placeholder}
      value={value}
      onChange={(event) => setValue(event.target.value)}
    />
  );
}
