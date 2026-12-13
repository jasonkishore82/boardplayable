import type { ReactNode } from 'react'

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export type Tab = { to: string; label: string; icon: ReactNode }

export const TABS: Tab[] = [
  {
    to: '/games',
    label: 'Games',
    icon: (
      <g {...stroke}>
        <rect x="4" y="4" width="7" height="7" rx="1.5" />
        <rect x="13" y="4" width="7" height="7" rx="1.5" />
        <rect x="4" y="13" width="7" height="7" rx="1.5" />
        <rect x="13" y="13" width="7" height="7" rx="1.5" />
      </g>
    ),
  },
  {
    to: '/friends',
    label: 'Friends',
    icon: (
      <g {...stroke}>
        <circle cx="9" cy="9" r="3.25" />
        <path d="M3.5 19.5c.6-3 2.8-4.75 5.5-4.75s4.9 1.75 5.5 4.75" />
        <circle cx="16.5" cy="8" r="2.5" />
        <path d="M16.5 13c2.2 0 3.7 1.4 4.2 3.8" />
      </g>
    ),
  },
  {
    to: '/bank',
    label: 'Bank',
    icon: (
      <g {...stroke}>
        <path d="M3.5 9.5 12 4.5l8.5 5" />
        <path d="M6 10.5v6.5M10 10.5v6.5M14 10.5v6.5M18 10.5v6.5" />
        <path d="M3.5 19.5h17" />
      </g>
    ),
  },
  {
    to: '/profile',
    label: 'Profile',
    icon: (
      <g {...stroke}>
        <circle cx="12" cy="8.5" r="3.75" />
        <path d="M5 20c.8-3.6 3.6-5.75 7-5.75s6.2 2.15 7 5.75" />
      </g>
    ),
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: (
      <g {...stroke}>
        <path d="M4 7h9M19 7h1M4 17h1M11 17h9M4 12h3M13 12h7" />
        <circle cx="16" cy="7" r="2.25" />
        <circle cx="8" cy="17" r="2.25" />
        <circle cx="10" cy="12" r="2.25" />
      </g>
    ),
  },
]
