'use client';

import { useState } from 'react';
import { ListFilter, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';

export default function StockListFilter({ value, onChange, label = '목록 필터', maxLength }: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  maxLength?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  function close() {
    onChange('');
    setExpanded(false);
  }

  if (!expanded && !value) {
    return <Button type="button" variant="outline" onClick={() => setExpanded(true)}><ListFilter />{label}</Button>;
  }

  return (
    <div className="relative w-56 max-w-full">
      <Input autoFocus value={value} maxLength={maxLength} className="pr-9"
        aria-label={label} placeholder="목록 내 종목명 · 코드"
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) close(); }} />
      <Button type="button" variant="ghost" size="icon" aria-label="목록 필터 해제" onClick={close}
        className="absolute right-0 top-0"><X /></Button>
    </div>
  );
}
