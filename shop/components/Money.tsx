import { formatMoney } from '@/lib/format'

export function Money({ cents }: { cents: number }) {
  return <span className="money">{formatMoney(cents)}</span>
}
