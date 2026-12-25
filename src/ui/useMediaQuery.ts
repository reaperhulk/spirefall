import { useCallback, useSyncExternalStore } from 'react'

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((notify: () => void) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', notify)
    return () => media.removeEventListener('change', notify)
  }, [query])
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}

/** Phones on their side: the planning strips move beside the board. */
export const useCompactLandscape = (): boolean => useMediaQuery('(orientation: landscape) and (max-height: 539px)')
/** Room beside the board for the wave's blessing as well as the brief. */
export const useWideColumn = (): boolean => useMediaQuery('(min-width: 1000px) and (min-height: 760px)')
/** Played with a finger: no keys to name. */
export const useTouch = (): boolean => useMediaQuery('(hover: none) and (pointer: coarse)')
