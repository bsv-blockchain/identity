/** Storage diagnostics, development builds only: queries can name txids and baskets. */
export function isLoggingEnabled(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__
}

export function devLog(...args: unknown[]): void {
  if (isLoggingEnabled()) console.log(...args)
}
