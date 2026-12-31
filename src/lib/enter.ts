import { useEffect, useState } from "react";

/** Invio premuto prima che arrivino i risultati non va perso: si sceglie il primo appena ci sono. Scrivere ancora lo annulla. */
export function useEnterPick<T>(ready: boolean, first: T | undefined, pick: (x: T) => void) {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => { if (waiting && ready) { setWaiting(false); if (first) pick(first); } }, [waiting, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return { enter: () => setWaiting(true), cancel: () => setWaiting(false) };
}
