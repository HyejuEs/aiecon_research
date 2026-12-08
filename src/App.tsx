import type { ComponentType } from 'react';
import type { Game, GamePhase } from './engine/Game';
import { GameProvider, useGame } from './ui/GameContext';
import { AssignmentScreen } from './ui/screens/AssignmentScreen';
import { CompareScreen } from './ui/screens/CompareScreen';
import { InstructorScreen } from './ui/screens/InstructorScreen';
import { JoinScreen } from './ui/screens/JoinScreen';
import { LobbyScreen } from './ui/screens/LobbyScreen';
import { PlayScreen } from './ui/screens/PlayScreen';
import { RoundThreeIntroScreen } from './ui/screens/RoundThreeIntroScreen';
import { RoundThreeResultScreen } from './ui/screens/RoundThreeResultScreen';
import { RoundResultScreen } from './ui/screens/RoundResultScreen';
import { RoundTwoIntroScreen } from './ui/screens/RoundTwoIntroScreen';

/**
 * Maps each game phase to one screen component.
 * To add a new screen: add a phase in engine/Game.ts, create a screen, and add one line here.
 */
const SCREEN_BY_PHASE: Record<GamePhase, ComponentType> = {
  join: JoinScreen,
  lobby: LobbyScreen,
  round1: PlayScreen,
  round1Results: RoundResultScreen,
  round2Intro: RoundTwoIntroScreen,
  round2: PlayScreen,
  compare: CompareScreen,
  round3Intro: RoundThreeIntroScreen,
  round3: PlayScreen,
  round3Results: RoundThreeResultScreen,
  assignment: AssignmentScreen,
  instructor: InstructorScreen,
};

function ScreenRouter() {
  const { game } = useGame();
  if (game.isStarting) return <p className="boot-message" role="status">Reconnecting to your session…</p>;
  const Screen = SCREEN_BY_PHASE[game.phase];
  return <Screen key={game.phase === 'assignment' ? `assignment:${game.assignmentStage}` : game.phase} />;
}

export function App({ game }: { game: Game }) {
  return (
    <GameProvider game={game}>
      <ScreenRouter />
    </GameProvider>
  );
}
