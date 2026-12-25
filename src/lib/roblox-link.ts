/** L'ID del place dentro un link di Roblox, anche con la lingua nell'indirizzo; null se non è un link di un gioco. */
export const placeFromLink = (s: string): string | null => s.match(/roblox\.com\/(?:[a-z-]+\/)?games\/(\d{1,15})(?!\d)/i)?.[1] ?? null;
