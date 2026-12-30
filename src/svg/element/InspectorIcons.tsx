import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

export function AngleIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M3 11V3.5M3 11H11M3 11C5.5 11 7.5 9 7.5 6.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Rotate90Icon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M10.5 5.5A4 4 0 1 0 9.8 9.8"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M11 3.5V5.8H8.7"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function FlipHorizontalIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M7 2V12"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeDasharray="1.5 1.5"
      />
      <path d="M5 4L2 7L5 10V4Z" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
      <path d="M9 4L12 7L9 10V4Z" fill="currentColor" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
    </svg>
  )
}

export function FlipVerticalIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M2 7H12"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeDasharray="1.5 1.5"
      />
      <path d="M4 5L7 2L10 5H4Z" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
      <path d="M4 9L7 12L10 9H4Z" fill="currentColor" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
    </svg>
  )
}

export function ConstrainProportionsIcon({ locked, ...props }: IconProps & { locked?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      {locked ? (
        <path
          d="M5.2 5.2H4.2A2.2 2.2 0 0 0 4.2 9.6H5.2M8.8 5.2H9.8A2.2 2.2 0 0 1 9.8 9.6H8.8M5.2 7.4H8.8"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M5.2 5.2H4.2A2.2 2.2 0 0 0 4.2 9.6H5.2M8.8 5.2H9.8A2.2 2.2 0 0 1 9.8 9.6H8.8"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

export function OpacityIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <rect x="2.5" y="2.5" width="9" height="9" rx="2" stroke="currentColor" strokeWidth="1.15" />
      <rect x="4" y="4" width="2" height="2" fill="currentColor" />
      <rect x="8" y="4" width="2" height="2" fill="currentColor" />
      <rect x="6" y="6" width="2" height="2" fill="currentColor" />
      <rect x="4" y="8" width="2" height="2" fill="currentColor" />
      <rect x="8" y="8" width="2" height="2" fill="currentColor" />
    </svg>
  )
}

export function CornerRadiusIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M3 7V5.5A2.5 2.5 0 0 1 5.5 3H7M11 7V5.5A2.5 2.5 0 0 0 8.5 3H7M3 7V8.5A2.5 2.5 0 0 0 5.5 11H7M11 7V8.5A2.5 2.5 0 0 1 8.5 11H7"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeDasharray="3.5 2.5"
      />
    </svg>
  )
}

export function EyeOpenIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M1.8 7C2.9 4.7 4.8 3.5 7 3.5C9.2 3.5 11.1 4.7 12.2 7C11.1 9.3 9.2 10.5 7 10.5C4.8 10.5 2.9 9.3 1.8 7Z"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <circle cx="7" cy="7" r="1.6" stroke="currentColor" strokeWidth="1.15" />
    </svg>
  )
}

export function EyeClosedIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M2.2 5.2C3.4 6.6 5.1 7.4 7 7.4C8.9 7.4 10.6 6.6 11.8 5.2M3.5 6.8L2.4 8.4M7 7.4V9.5M10.5 6.8L11.6 8.4"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function DropletIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M7 2.2C7 2.2 3.4 6.3 3.4 8.6A3.6 3.6 0 0 0 10.6 8.6C10.6 6.3 7 2.2 7 2.2Z"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function StrokeWeightIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <line x1="2.5" y1="3.5" x2="11.5" y2="3.5" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
      <line x1="2.5" y1="6.7" x2="11.5" y2="6.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="2.5" y1="10.4" x2="11.5" y2="10.4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path
        d="M7 3V11M3 7H11"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function MinusIcon(props: IconProps) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" {...props}>
      <path d="M3.2 7H10.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

export function SolidLineIcon(props: IconProps) {
  return (
    <svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden="true" {...props}>
      <line x1="2" y1="7" x2="16" y2="7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function DashedLineIcon(props: IconProps) {
  return (
    <svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden="true" {...props}>
      <line
        x1="2"
        y1="7"
        x2="16"
        y2="7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeDasharray="3.5 2.5"
        strokeLinecap="butt"
      />
    </svg>
  )
}

export function DottedLineIcon(props: IconProps) {
  return (
    <svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden="true" {...props}>
      <line
        x1="2.5"
        y1="7"
        x2="15.5"
        y2="7"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeDasharray="0.1 3.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

