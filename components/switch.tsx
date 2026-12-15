// An iOS-style on/off switch. A real checkbox underneath, so the keyboard and screen readers work as usual.
export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; label: string }) {
  return <input type="checkbox" role="switch" className="switch" aria-label={label} checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />;
}
