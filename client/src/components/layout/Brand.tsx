import { Link } from 'react-router'
import { cn } from '../../lib/cn'

export function Brand({ className, size = 'md' }: { className?: string; size?: 'md' | 'xl' }) {
  return (
    <Link to="/" className={cn('inline-block', className)} aria-label="Chronicle home">
      <span className={cn('block font-display font-medium text-ink', size === 'xl' ? 'text-7xl sm:text-8xl' : 'text-[2rem] leading-none')}>
        Chronicle
      </span>
      <span className={cn('gold-rule', size === 'xl' ? 'mt-5 w-24' : 'mt-2.5 w-14')} />
    </Link>
  )
}
