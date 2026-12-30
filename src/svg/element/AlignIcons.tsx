import type { SVGProps } from 'react'

export function AlignLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path d="M2.5 2v12" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <rect x={4.5} y={4} width={9} height={3} rx={0.75} fill="currentColor" />
      <rect x={4.5} y={9} width={5.5} height={3} rx={0.75} fill="currentColor" />
    </svg>
  )
}

export function AlignCenterHorizontalIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path d="M8 2v12" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <rect x={3} y={4} width={10} height={3} rx={0.75} fill="currentColor" />
      <rect x={4.75} y={9} width={6.5} height={3} rx={0.75} fill="currentColor" />
    </svg>
  )
}

export function AlignRightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path d="M13.5 2v12" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <rect x={2.5} y={4} width={9} height={3} rx={0.75} fill="currentColor" />
      <rect x={6} y={9} width={5.5} height={3} rx={0.75} fill="currentColor" />
    </svg>
  )
}

export function AlignTopIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path d="M2 2.5h12" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <rect x={4} y={4.5} width={3} height={9} rx={0.75} fill="currentColor" />
      <rect x={9} y={4.5} width={3} height={5.5} rx={0.75} fill="currentColor" />
    </svg>
  )
}

export function AlignCenterVerticalIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path d="M2 8h12" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <rect x={4} y={3} width={3} height={10} rx={0.75} fill="currentColor" />
      <rect x={9} y={4.75} width={3} height={6.5} rx={0.75} fill="currentColor" />
    </svg>
  )
}

export function AlignBottomIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path d="M2 13.5h12" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <rect x={4} y={2.5} width={3} height={9} rx={0.75} fill="currentColor" />
      <rect x={9} y={6} width={3} height={5.5} rx={0.75} fill="currentColor" />
    </svg>
  )
}

export function DistributeHorizontalIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path d="M2.5 2.5v11M13.5 2.5v11" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <rect x={6.5} y={4} width={3} height={8} rx={0.75} fill="currentColor" />
    </svg>
  )
}

export function DistributeVerticalIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path d="M2.5 2.5h11M2.5 13.5h11" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
      <rect x={4} y={6.5} width={8} height={3} rx={0.75} fill="currentColor" />
    </svg>
  )
}

export function TextAlignLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path
        d="M2.5 4h11M2.5 8h6.5M2.5 12h9"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
      />
    </svg>
  )
}

export function TextAlignCenterIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path
        d="M2.5 4h11M4.75 8h6.5M3.5 12h9"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
      />
    </svg>
  )
}

export function TextAlignRightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path
        d="M2.5 4h11M7 8h6.5M4.5 12h9"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
      />
    </svg>
  )
}

export function TextAlignTopIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path
        d="M3 3h10M8 5.5v8M5.5 8L8 5.5 10.5 8"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function TextAlignMiddleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path
        d="M3 8h10M8 2.5v3.75M6 4.25L8 6.25l2-2M8 13.5V9.75M6 11.75L8 9.75l2 2"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function TextAlignBottomIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path
        d="M3 13h10M8 2.5v8M5.5 8L8 10.5 10.5 8"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function TypeSettingsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" {...props}>
      <path
        d="M5.5 3v4.5M5.5 10.5V13M10.5 3v2.5M10.5 8.5V13"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
      />
      <circle cx={5.5} cy={9} r={1.5} stroke="currentColor" strokeWidth={1.25} />
      <circle cx={10.5} cy={7} r={1.5} stroke="currentColor" strokeWidth={1.25} />
    </svg>
  )
}

