import type { ButtonHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router'
import { type ButtonSize, type ButtonVariant, buttonClass } from './styles'

interface Common {
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({ variant, size, className, type = 'button', ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />
}

export function ButtonLink({ variant, size, className, ...rest }: Common & LinkProps) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />
}

/** Small italic serif link: "View all →", "Edit event →". */
export function TextLink({ className, ...rest }: LinkProps) {
  return (
    <Link
      className={'font-display text-[0.95rem] italic text-gold-bright/90 transition-colors hover:text-gold-bright ' + (className ?? '')}
      {...rest}
    />
  )
}
