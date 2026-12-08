import { useGame } from '../GameContext';
import { InstructorDashboard } from './InstructorDashboard';
import { InstructorSetup } from './InstructorSetup';

/** Screen 7: instructor area. Create or reopen a session first, then run it from the dashboard. */
export function InstructorScreen() {
  const { game } = useGame();
  return game.teacherSession && game.instructorView ? <InstructorDashboard /> : <InstructorSetup />;
}
