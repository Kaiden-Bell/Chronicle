/** A message safe to show the user for any thrown value. */
export function errorMessage(err: unknown): string {
  if (typeof err === 'string') return err
  if (err instanceof Error && err.message) return err.message
  return 'Something went wrong. Please try again.'
}
