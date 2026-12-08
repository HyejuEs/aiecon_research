import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { Game } from '../engine/Game';

const GameReactContext = createContext<Game | null>(null);

/** Makes one Game instance available to every component below it. */
export function GameProvider({ game, children }: { game: Game; children: ReactNode }) {
  return <GameReactContext.Provider value={game}>{children}</GameReactContext.Provider>;
}

/**
 * The only bridge between React and the engine.
 * useSyncExternalStore re-renders the calling component whenever the Game notifies a change,
 * so components just read `game` and call its methods; they never copy engine state.
 */
export function useGame(): { game: Game } {
  const game = useContext(GameReactContext);
  if (!game) throw new Error('useGame must be used inside <GameProvider>.');
  useSyncExternalStore(game.subscribe, game.getVersion, game.getVersion);
  return { game };
}
