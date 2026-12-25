// What a returning player has not seen yet. Newest first; raise NEWS_ISSUE
// with a new entry and the menu points at the page until it has been read.

export const NEWS_ISSUE = 1
const KEY = 'spirefall-news'

export const NEWS: { title: string; body: string }[] = [
  { title: 'Clear the ground', body: 'Between waves, pick a rock or a tree and pay to clear it away. Build there, or open a shorter road. Some hide gold.' },
  { title: 'Old enemies', body: 'Whatever breaks your Spire from wave 8 on takes a name and walks again in your next runs. Felling it pays Sparks.' },
  { title: 'Pick up where you fell', body: 'A rematch, a last stand or the day’s siege shows your last layout there in outline. Rebuild it in one click, or tower by tower.' },
  { title: 'Controllers', body: 'Plug in a gamepad and play the whole game with it. The buttons are listed in Settings, under Controls.' },
  { title: 'Last stands', body: 'Twelve short hand-made battles, three stars each, in the menu. Your run waits while you fight one.' },
  { title: 'Call waves early', body: 'Once the gate is empty, send the next wave onto the heels of the last for extra gold.' },
  { title: 'A day and its weather', body: 'A run opens at dawn and ends after dark, and some waves come through rain, snow, ash or dust.' },
  { title: 'Daily decrees', body: 'Each daily siege now has a rule of its own, the same for everyone that day.' },
  { title: 'Third paths', body: 'Keep one kind of tower standing through 60 cleared waves and a third specialization opens for it.' },
  { title: 'Vows, bonds and the Peddler', body: 'Take a vow before the first wave, look for relics that belong together, and stop at the cart when it calls.' },
]

export function newsUnread(): boolean {
  try {
    return Number(localStorage.getItem(KEY) ?? 0) < NEWS_ISSUE
  } catch {
    return false
  }
}

export function markNewsRead(): void {
  try {
    localStorage.setItem(KEY, String(NEWS_ISSUE))
  } catch {
    // nothing to remember it with
  }
}
