import { useEffect, useState } from 'react'

export function useJson<T>(url: string): T | undefined {
  const [data, setData] = useState<T>()
  useEffect(() => {
    let current = true
    fetch(url)
      .then((response) => response.json() as Promise<T>)
      .then((body) => current && setData(body))
    return () => {
      current = false
    }
  }, [url])
  return data
}
