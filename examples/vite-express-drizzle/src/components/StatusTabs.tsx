const STATUSES = ['all', 'pending', 'paid', 'packing', 'shipped']

interface Props {
  value: string
  onChange: (status: string) => void
}

export function StatusTabs({ value, onChange }: Props) {
  return (
    <nav className="tabs">
      {STATUSES.map((status) => (
        <button key={status} className={status === value ? 'active' : ''} onClick={() => onChange(status)}>
          {status}
        </button>
      ))}
    </nav>
  )
}
