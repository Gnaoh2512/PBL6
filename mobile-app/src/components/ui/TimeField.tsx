// Native port of web TimePicker: HH:MM as two selectors.
import React from 'react';
import { View } from 'react-native';
import SelectField from './SelectField';

const HOURS = Array.from({ length: 24 }, (_, i) => ({ value: String(i).padStart(2, '0'), label: String(i).padStart(2, '0') }));
const MINUTES = Array.from({ length: 12 }, (_, i) => ({ value: String(i * 5).padStart(2, '0'), label: String(i * 5).padStart(2, '0') }));

export default function TimeField({ value, onChange, ariaLabel = 'Chọn giờ' }: { value: string; onChange: (v: string) => void; ariaLabel?: string }) {
  const [h, m] = (value || '00:00').split(':');
  const mm = MINUTES.some((x) => x.value === m) ? m : String(Math.round(Number(m) / 5) * 5 % 60).padStart(2, '0');
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <View style={{ flex: 1 }}><SelectField ariaLabel={`${ariaLabel} (giờ)`} icon="time-outline" value={h || '00'} onChange={(v) => onChange(`${v}:${mm}`)} options={HOURS} /></View>
      <View style={{ flex: 1 }}><SelectField ariaLabel={`${ariaLabel} (phút)`} icon="ellipsis-horizontal" value={mm} onChange={(v) => onChange(`${h || '00'}:${v}`)} options={MINUTES} /></View>
    </View>
  );
}
