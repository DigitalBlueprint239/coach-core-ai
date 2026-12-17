// Original examples for a simulated team. Source links describe the underlying
// method. No rule, play assignment, eligibility or player grade follows from a card.
export interface CoachingApproach {
  id: string;
  name: string;
  focus: string;
  example: string;
  pitfall: string;
  source: string;
}

const principles = 'https://assets.contentstack.io/v3/assets/blt9e58afd92a18a0fc/bltb81075e3a25f4fe8/657217053cd0d7d49478198f/USOPC_Quality_Coaching_Principles.pdf';
const spectrum = 'https://newzealandcurriculum.tahurangi.education.govt.nz/mosston-s-spectrum-of-teaching-styles/5637166583.p';
const practice = 'https://www.ukcoaching.org/ukc-club/coach-learning-framework/understanding-your-coaching-practice/understanding-your-coaching-practice-guide/';
const leadership = 'https://www.scilit.com/publications/cb0c9f0a21e81f8c6c33619e551e50bc';
const transformation = 'https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2022.915391/full';

export const approaches: CoachingApproach[] = [
  {
    id: 'guided-discovery', name: 'Guided discovery', source: spectrum,
    focus: 'Help a player find one cue before revealing the answer.',
    example: 'Pause the handoff. Which hand still touches the ball? Advance one frame and ask what changed.',
    pitfall: 'Giving the answer while the player is still looking.',
  },
  {
    id: 'athlete-centered', name: 'Athlete-centered coaching', source: principles + '#page=16',
    focus: 'Connect the team goal to something the player wants to improve.',
    example: 'Ask the back which view of the exchange feels hardest to read. Start there and agree on a sign of progress.',
    pitfall: 'Collecting player input and then ignoring it.',
  },
  {
    id: 'direct-teaching', name: 'Direct instruction', source: practice,
    focus: 'Introduce a new assignment with one short demonstration.',
    example: 'Show the receiver where to line up. Hide the diagram and ask them to place their marker.',
    pitfall: 'Adding the entire route tree before checking alignment.',
  },
  {
    id: 'mental-rep', name: 'Mental reps', source: 'https://blogs.usafootball.com/blog/7032/are-you-coaching-the-mental-rep',
    focus: 'Give the next player in the rotation a specific observation job.',
    example: 'Ask the backup guard to watch one matchup and tell the starter what changed after the snap.',
    pitfall: 'Asking a substitute to watch everything with no chance to report back.',
  },
  {
    id: 'mastery-climate', name: 'Mastery climate', source: 'https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2025.1716745/full',
    focus: 'Make individual improvement visible across comparable attempts.',
    example: 'Review two clips of the same route. Ask the receiver to point to the cleaner break and explain why.',
    pitfall: 'Turning progress into a public ranking of teammates.',
  },
  {
    id: 'development-stages', name: 'Developmental coaching', source: 'https://fdm.usafootball.com/how-it-works',
    focus: 'Match the challenge to experience and let newcomers try several roles.',
    example: 'Rotate new players through passer and receiver in a no-contact spacing game. Add one read once both roles make sense.',
    pitfall: 'Treating size or age alone as proof of readiness.',
  },
  {
    id: 'servant-leadership', name: 'Servant leadership', source: 'https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2022.871495/full',
    focus: 'Find and remove a barrier to participation.',
    example: 'When a player cannot review video at home, offer the same assignment on a printed card at practice.',
    pitfall: 'Making the player explain a personal constraint to the whole group.',
  },
  {
    id: 'transformational', name: 'Transformational leadership', source: transformation,
    focus: 'Model the values the team is expected to practice.',
    example: 'Own a confusing call in the film room. Invite a player to propose a clearer signal and test it together.',
    pitfall: 'Giving a speech about accountability while blaming the players.',
  },
  {
    id: 'transactional', name: 'Transactional leadership', source: transformation,
    focus: 'Tie a clear responsibility to a predictable response.',
    example: 'Agree that the unit earns the next challenge after everyone identifies their assignment on two different looks.',
    pitfall: 'Rewarding speed so heavily that players stop asking for help.',
  },
  {
    id: 'democratic', name: 'Democratic leadership', source: leadership,
    focus: 'Share a decision where several options are acceptable.',
    example: 'Let the unit vote on which of two approved clips to review first. Explain which decision the staff retains.',
    pitfall: 'Putting a teammate’s participation or welfare to a group vote.',
  },
  {
    id: 'coach-directed', name: 'Coach-directed leadership', source: leadership,
    focus: 'Use a single decision maker for a time-sensitive reset.',
    example: 'With one minute left, call the next group and the exact starting spot. Save alternative calls for the debrief.',
    pitfall: 'Using urgency as the reason to silence questions all week.',
  },
  {
    id: 'social-support', name: 'Social support', source: leadership,
    focus: 'Help a player stay involved after a difficult rep.',
    example: 'After a missed catch, offer a choice between a slower replay and a walkthrough with the position group.',
    pitfall: 'Assuming you know why the rep went wrong.',
  },
  {
    id: 'captain-led', name: 'Captain-led learning', source: 'https://positivecoach.org/resource-zone/appointing-team-captains/',
    focus: 'Give players a defined leadership responsibility.',
    example: 'Ask a rotating captain to gather one question from each position group before the final huddle.',
    pitfall: 'Handing out a title with no job or feedback.',
  },
  {
    id: 'independent-practice', name: 'Independent practice', source: spectrum,
    focus: 'Set one task and let each player control the pace.',
    example: 'Ask players to locate their split on three approved formation cards. Let them choose how long to inspect each.',
    pitfall: 'Mistaking a fast finish for accurate recognition.',
  },
  {
    id: 'reciprocal-teaching', name: 'Reciprocal teaching', source: spectrum,
    focus: 'Alternate performer and observer roles with one shared criterion.',
    example: 'One player draws the route. Their partner checks the break against the staff card. Switch jobs after each attempt.',
    pitfall: 'Leaving one player in the observer role for the whole period.',
  },
  {
    id: 'self-check', name: 'Self-check', source: spectrum,
    focus: 'Let the athlete judge their own response against a known standard.',
    example: 'Before revealing the call sheet, have the quarterback name the first read and mark the evidence on the replay.',
    pitfall: 'Giving a score without explaining how to check it.',
  },
  {
    id: 'inclusion', name: 'Inclusive practice', source: spectrum,
    focus: 'Offer different starting difficulties for the same objective.',
    example: 'Let players choose a labeled still, an unlabeled still or a moving rep to identify the same defender.',
    pitfall: 'Making the easiest version a permanent label for a player.',
  },
  {
    id: 'open-problem', name: 'Open problem solving', source: spectrum,
    focus: 'Invite more than one workable answer.',
    example: 'Ask two receivers to sketch two ways to preserve spacing against a crowded sideline. Compare the tradeoffs.',
    pitfall: 'Calling it open-ended while grading only the coach’s favorite answer.',
  },
  {
    id: 'individual-plan', name: 'Individual program design', source: spectrum,
    focus: 'Set the objective and let the athlete plan the study sequence.',
    example: 'Give a center the goal of recognizing fronts. Ask for a clip order and a way to check progress by Friday.',
    pitfall: 'Leaving the player without examples or a review date.',
  },
  {
    id: 'player-initiated', name: 'Player-initiated learning', source: spectrum,
    focus: 'Let a player propose a study question and a way to answer it.',
    example: 'A safety asks why two formations look alike. Have them select two approved stills and bring a comparison to the unit.',
    pitfall: 'Turning one player’s observation into an unreviewed team rule.',
  },
  {
    id: 'self-study', name: 'Self-directed film study', source: spectrum,
    focus: 'Give experienced players room to choose and evaluate their own study.',
    example: 'A receiver selects an assigned clip, predicts the break, rewinds and notes which clue they missed.',
    pitfall: 'Treating independent study as permission to browse private team film.',
  },
  {
    id: 'deliberate-practice', name: 'Deliberate practice', source: 'https://blogs.usafootball.com/blog/3986/deliberate-practice-planning-guidelines-you-can-use-to-shape-your-practices',
    focus: 'Isolate a specific weakness and retry after feedback.',
    example: 'Mark the intended route depth. Compare one attempt to the mark, change one cue and repeat under the same look.',
    pitfall: 'Counting repetitions without checking what changed.',
  },
  {
    id: 'game-sense', name: 'Game sense', source: 'https://www.ausport.gov.au/schools/resource-hub/p4l/game-sense-approach',
    focus: 'Change one condition in a small game to expose a tactical choice.',
    example: 'Narrow the field in a no-contact passing game. Ask the offense where space is still available.',
    pitfall: 'Changing the field, scoring and team sizes at once.',
  },
  {
    id: 'representative-practice', name: 'Representative practice', source: practice,
    focus: 'Keep the game cue that makes the decision meaningful.',
    example: 'Keep the down, distance and defender visible in a replay. Pause before the throw and ask the quarterback to decide.',
    pitfall: 'Showing only the result and asking for the read afterward.',
  },
  {
    id: 'external-focus', name: 'External focus', source: 'https://pubmed.ncbi.nlm.nih.gov/39119107/',
    focus: 'Try a cue about the intended effect of the movement.',
    example: 'Ask the passer to send the ball through a marked window. Compare accuracy with the previous cue.',
    pitfall: 'Assuming a cue studied with adults works for every age and task.',
  },
  {
    id: 'specific-feedback', name: 'Specific positive feedback', source: practice,
    focus: 'Name one action the player can repeat.',
    example: '“You called the front before anyone moved. That gave the whole line time to check the call.”',
    pitfall: 'Praising only the result of the play.',
  },
  {
    id: 'fading-feedback', name: 'Fading feedback', source: practice,
    focus: 'Reduce prompts as the player becomes more independent.',
    example: 'Name the defender on the first clip. Point on the second. On the third, let the player identify the key unaided.',
    pitfall: 'Removing support on a fixed schedule when the player still needs it.',
  },
  {
    id: 'bandwidth-feedback', name: 'Bandwidth feedback', source: practice,
    focus: 'Agree on a tolerance and correct only when the rep falls outside it.',
    example: 'Mark a corridor for a route break. Let the receiver finish each rep and offer a correction only outside the corridor.',
    pitfall: 'Silence without first telling the athlete what counts as on target.',
  },
  {
    id: 'active-listening', name: 'Active listening', source: practice,
    focus: 'Check the player’s interpretation before correcting a decision.',
    example: '“You thought the defender was widening. Did I hear you right? Show me the frame where you saw it.”',
    pitfall: 'Asking for an explanation and interrupting halfway through.',
  },
  {
    id: 'reflective-coaching', name: 'Reflective coaching', source: principles + '#page=14',
    focus: 'Evaluate the teaching decision as well as the athlete’s response.',
    example: 'If three players miss the same assignment, ask an assistant to watch how you introduce it tomorrow.',
    pitfall: 'Changing every cue after a single missed rep.',
  },
  {
    id: 'guardian-partnership', name: 'Family partnership', source: 'https://positivecoach.org/resource-zone/coach-tips-for-improving-communication-with-parents-caregivers/',
    focus: 'Agree early on how families receive and confirm team updates.',
    example: 'At the preseason meeting, show a sample field change and ask families which backup channel they can use.',
    pitfall: 'Assuming every family has read a posted update.',
  },
  {
    id: 'delegation', name: 'Staff and volunteer delegation', source: 'https://blogs.usafootball.com/blog/4082/5-non-coaching-roles-parents-can-fill',
    focus: 'Give one person a bounded task with a clear handoff.',
    example: 'Ask the practice helper to check the cone count before warmups and report any shortage to the station coach.',
    pitfall: 'Sharing the roster when the helper needs only a task and a location.',
  },
];
