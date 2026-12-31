const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

export const formatMoney = (cents: number) => money.format(cents / 100)
export const formatDay = (date: Date | string) => day.format(new Date(date))
