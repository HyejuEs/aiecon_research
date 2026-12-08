/**
 * The class discussion questions that every student answers, exactly as the course uses them.
 * These are the fixed part of the discussion. The personalized questions (written from each
 * student's own cards) come on top of these and are kept to the same themes.
 *
 * Edit this file to change the shared questions. `{placeholders}` are filled in from the student's
 * own group when the page opens (see AssignmentScreen):
 *   {top} {topFinal}       the group member who finished highest, and their final wealth
 *   {bottom} {bottomFinal} the group member who finished lowest, and their final wealth
 *   {persona} {gaveUp}     Round 3: the persona's name and the paths the student gave up
 */

export type DiscussionStage = 'round1' | 'final' | 'round3';

export interface DiscussionQuestion {
  id: string;
  stage: DiscussionStage;
  /** Heading the question is shown under. */
  section: string;
  text: string;
}

export const DISCUSSION_QUESTIONS: readonly DiscussionQuestion[] = [
  // ----- After Round 1 -----
  {
    id: 'r1-method',
    stage: 'round1',
    section: 'After Round 1',
    text: 'The study seems to use only a small part of the full dataset, so it makes me think whether the method would work as well on the rest of the drives. What do you think?',
  },
  {
    id: 'r1-group-stories',
    stage: 'round1',
    section: 'In your group',
    text: 'In your group, {top} finished highest ({topFinal}) and {bottom} finished lowest ({bottomFinal}). Share the key life events behind these two paths. What helped or hurt?',
  },

  // ----- After Round 2 -----
  {
    id: 'r2-start-risk',
    stage: 'final',
    section: 'After Round 2',
    text: 'How did starting wealth change people’s ability to handle risks or invest?',
  },
  {
    id: 'r2-advantage',
    stage: 'final',
    section: 'After Round 2',
    text: 'Did advantages grow stronger over time?',
  },
  {
    id: 'r2-patterns',
    stage: 'final',
    section: 'After Round 2',
    text: 'What patterns did you see between Rounds 1 and 2?',
  },

  // ----- Class discussion: from individual stories to systems -----
  {
    id: 'sys-share',
    stage: 'final',
    section: 'Share experiences',
    text: 'In your group, {top} finished highest ({topFinal}) and {bottom} finished lowest ({bottomFinal}) in Round 2. Share the key life events from both rounds. What helped or hurt your financial path?',
  },
  {
    id: 'sys-patterns',
    stage: 'final',
    section: 'Find patterns',
    text: 'What themes or trends emerged across groups? How did starting wealth change outcomes?',
  },
  {
    id: 'sys-policy',
    stage: 'final',
    section: 'Connect to policy',
    text: 'How might policies like college debt relief, healthcare access, or housing assistance change these trajectories? What supports could make wealth mobility more equitable?',
  },

  // ----- Round 3: persona and giving things up (draft wording, to be confirmed with the instructor) -----
  {
    id: 'r3-choice',
    stage: 'round3',
    section: 'Your persona and your choices',
    text: 'You played {persona} and gave up: {gaveUp}. What did that choice protect you from, and what did it cost? Which good cards left your deck with it?',
  },
  {
    id: 'r3-environment',
    stage: 'round3',
    section: 'Person in environment',
    text: 'Could {persona} realistically make those choices? What in their surroundings (money, time, family, transport, health care, school) made it easier or harder?',
  },
  {
    id: 'r3-systems',
    stage: 'round3',
    section: 'Systems and strengths',
    text: 'Which systems (education, health care, housing, work, government) worked together or against each other in your Round 3 story? What strengths or supports did {persona} have that the cards did not show?',
  },
  {
    id: 'r3-advocacy',
    stage: 'round3',
    section: 'Advocacy',
    text: 'What one policy or community change would have most improved {persona}’s path? Who would need to act on it?',
  },
];
