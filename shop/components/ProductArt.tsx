import type { ReactNode } from 'react'

const DRAWINGS: Record<string, { ground: string; drawing: ReactNode }> = {
  'Desk lamp': {
    ground: 'var(--lamp)',
    drawing: (
      <>
        <path d="M52 47 82 96H26z" fill="#fff" opacity=".55" transform="rotate(8 52 47)" />
        <path d="M74 80 60 56l18-24" fill="none" stroke="#18211d" strokeWidth="5" strokeLinejoin="round" />
        <path d="m79 24 9 13-25 21c-9 1-16-9-12-17z" fill="#18211d" transform="rotate(-6 70 40)" />
        <circle cx="60" cy="57" r="6" fill="#fff" />
        <path d="M58 84a16 7 0 0 1 32 0z" fill="#18211d" />
      </>
    ),
  },
  'Dot grid notebook': {
    ground: 'var(--notebook)',
    drawing: (
      <g transform="rotate(-9 48 48)">
        <rect x="26" y="18" width="48" height="62" rx="4" fill="#18211d" />
        <rect x="22" y="15" width="48" height="62" rx="4" fill="#fff" />
        <path d="M22 19a4 4 0 0 1 4-4h6v62h-6a4 4 0 0 1-4-4z" fill="#f3d9cf" />
        {[26, 36, 46, 56, 66].flatMap((y) => [41, 51, 61].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.7" fill="#18211d" />))}
        <path d="M58 77v12l4-4 4 4V77z" fill="#18211d" />
      </g>
    ),
  },
  'USB-C cable': {
    ground: 'var(--cable)',
    drawing: (
      <>
        <path d="M30 62V46a18 18 0 0 1 36 0v6a12 12 0 0 1-24 0v-8" fill="none" stroke="#18211d" strokeWidth="5" />
        <rect x="22" y="58" width="16" height="20" rx="4" fill="#fff" />
        <rect x="25" y="78" width="10" height="7" rx="2" fill="#18211d" />
      </>
    ),
  },
  'Desk mat': {
    ground: 'var(--mat)',
    drawing: (
      <>
        <path d="M14 62 38 32h46L66 62z" fill="#18211d" />
        <path d="M14 62h52v6H14z" fill="#fff" />
        <path d="M66 62 84 32v6L66 68z" fill="#e7def7" />
        <rect x="42" y="40" width="22" height="13" rx="2" fill="#fff" transform="skewX(-20) translate(17 0)" />
      </>
    ),
  },
}

export function ProductArt({ product }: { product: string }) {
  const art = DRAWINGS[product]

  return (
    <svg className="art" viewBox="0 0 96 96" aria-hidden="true">
      <rect width="96" height="96" fill={art?.ground ?? 'var(--line)'} />
      {art?.drawing}
    </svg>
  )
}
