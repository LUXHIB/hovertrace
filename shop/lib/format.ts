const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const longDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })

export const formatMoney = (cents: number): string => currency.format(cents / 100)
export const formatDate = (date: Date | string): string => longDate.format(new Date(date))
