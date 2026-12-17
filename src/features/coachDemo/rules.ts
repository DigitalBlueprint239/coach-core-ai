/**
 * Edition-specific study notes. These are deliberately separate from saved
 * rule profiles. A card never certifies a formation or an athlete's eligibility.
 * Source review and known exclusions are recorded in docs/research/rules.md.
 */
export type RuleCard = {
  id: string;
  level: string;
  edition: string;
  topic: string;
  summary: string;
  source: string;
  section: string;
};

type Note = [key: string, topic: string, section: string, summary: string];
function notes(code: string, level: string, edition: string, source: string, entries: Note[]): RuleCard[] {
  return entries.map(([key, topic, section, summary]) => ({
    id: code + '-' + key, level, edition, topic, summary, source, section,
  }));
}

const ncaa = 'https://ncaapublications.com/products/2026-football-rules-book-pdf';
const changes = 'https://ncaaorg.s3.amazonaws.com/championships/sports/football/rules/2026PRMFB_2026RuleChanges.pdf';
const nfl = 'https://static.www.nfl.com/image/upload/fl_attachment/league/tqivdkzt9mu6wdgsh1ku.pdf';
const highSchool = 'https://www.nfhs.org/resources/sports/';
const highSchoolChanges = 'https://assets.nfhs.org/storyblok/f/1022696/x/b38f3c3f62/2026-nfhs-football-rules-changes-final-april-2026.pdf';
const rookie = 'https://assets.usafootball.com/documents/rookietackle/resources/ADM-Rookie-Tackle-8-Player-Rule-Book.pdf';
const flag = 'https://resources.usafootball.com/assets/usawebsite/usa-flag-5%27s-rulebook_2026.1.pdf';

export const ruleCards: RuleCard[] = [
  ...notes('ncaa26', 'NCAA', '2026', ncaa, [
    ['alignment', 'Formation', '7-1-4-a', 'Use at most four backs. At least five linemen wear 50–79 unless a kick exception applies.'],
    ['shift', 'Shifts', '7-1-2-a', 'After a huddle or shift, everyone must hold still together for a full second.'],
    ['motion', 'Motion', '7-1-4-b', 'One back may move laterally or backward at the snap.'],
    ['exit', 'Motion from the line', '7-1-4-b-2', 'A lineman must become a back and stop before starting motion.'],
    ['receivers', 'Receiver eligibility', '7-3-3-c', 'Check the two ends and backs for numbers outside 50–79.'],
    ['tips', 'Deflected passes', '7-3-5', 'A defender or official touching a legal forward pass opens eligibility to everyone.'],
    ['pass', 'Forward pass', '7-3-1', 'One forward throw per scrimmage down, in or behind the neutral zone before possession changes.'],
    ['exchange', 'Forward handoff', '7-1-6-a', 'Both backs must be behind their line. The giver cannot have gone entirely beyond the neutral zone.'],
    ['rpo', 'Ineligible downfield', '7-3-10', 'On passes crossing the neutral zone, flag any part past three yards before release. Check the sideline throwaway exception.'],
    ['catch', 'Catch', '2-4-3-a–d', 'Secure control and land inbounds. One foot can suffice. Allow time for a football move and keep control through falls.'],
    ['joint', 'Simultaneous catch', '7-3-6', 'Opponents catch together inbounds? The passing team keeps the dead ball.'],
    ['down', 'Runner down', '4-1-3-a–b', 'A runner’s knee ends a normal run even without contact. Check the kick-holder exception.'],
    ['chop', 'Chop block', '2-3-3 and 9-1-10', 'Review high-low combinations against one noncarrier even when the blocks occur in sequence.'],
  ]),
  ...notes('ncaa26', 'NCAA', '2026', changes, [
    ['numbering', 'Kick numbering', '7-1-4 · p. 2', 'Check the snapper and adjacent linemen for numbering exceptions. Each exception must line up clearly on the line, with backs clearly behind it.'],
    ['opi', 'Offensive interference', '7-3-8-b · p. 2', 'The 2026 offensive pass interference penalty is ten yards. Refresh older call sheets.'],
    ['clock', 'Replay clock', '3-2-4-c-12 · p. 2', 'After the second- or fourth-quarter two-minute timeout, a replay-official stop freezes the play clock. Resume on ready with at least ten seconds.'],
    ['review', 'Replay challenges', '12-5-1-b · p. 3', 'With replay available, coaches get two challenges and earn a third by winning either. A timeout must remain. Challenge before the next legal play.'],
    ['fair', 'Fair catch kick', '6-5-1-e · p. 4', 'A completed fair catch of an opponent’s kick opens a field goal option, even as a half expires. Use a holder without a tee or a drop kick.'],
    ['target', 'Targeting review', '9-1-3 and 9-1-4 · p. 1', 'The 2026 experiment disqualifies on an upheld call. Repeat offenses in the season affect later games. Confirm the official ruling before adjusting availability.'],
  ]),
  ...notes('nfl26', 'NFL', '2026', nfl, [
    ['alignment', 'Formation', '7-5-1', 'Use seven or more on the line, eligible ends and ineligible interiors.'],
    ['shift', 'Shifts', '7-4-7', 'Align legally before and after shifting. Set together for one second.'],
    ['motion', 'Motion', '7-4-8', 'One back may move laterally or backward. Check under-center restrictions.'],
    ['receivers', 'Receiver eligibility', '8-1-5', 'Check ends and backs a yard deep for 0–49, 80–89 or valid reporting.'],
    ['qb', 'Under-center eligibility', '8-1-6-d', 'A T-quarterback needs legal relocation to an end or a yard deep, then a one-second set.'],
    ['report', 'Reporting eligible', '5-3-1', 'Report changed eligibility immediately and before each subsequent play in that role.'],
    ['pass', 'Forward pass', '8-1-2', 'Once the ball crosses the line, forward throws are barred even after retreat.'],
    ['exchange', 'Forward handoff', '8-7-4', 'Give forward only to eligible receivers behind the line. Muffs stay live.'],
    ['rpo', 'Ineligible downfield', '8-3-1', 'Check the whole body past one yard before release. Review blocking exceptions.'],
    ['catch', 'Catch', '8-1-3', 'Control, touch both feet or another non-hand body part inbounds, then allow time for a football move.'],
    ['joint', 'Simultaneous catch', '8-1-3 · note 4', 'Eligible opponents catch together and retain control? Passing team keeps possession.'],
    ['down', 'Runner down', '7-2-1', 'Check contact plus a grounded knee, stopped progress or surrender. Stumbles may stay live.'],
    ['hip', 'Hip-drop foul', '12-2-18', 'An illegal hip-drop tackle costs 15 yards and an automatic first down.'],
    ['chop', 'Chop block', '12-2-5', 'Review high-low combinations in either order. Check who initiated contact.'],
  ]),
  ...notes('nfhs26', 'NFHS', '2026', highSchoolChanges, [
    ['cards', 'Play cards', '1-5-3c(9)', 'The 2026 equipment change permits a belt location in addition to a wrist or forearm location.'],
    ['head', 'Illegal personal contact', '9-4-7', 'Teach both sides of the ball that slapping an opponent’s head is prohibited.'],
  ]),
  ...notes('nfhs26', 'NFHS', '2026', highSchool + 'football-points-of-emphasis-2026', [
    ['assist', 'Helping the runner', 'Helping the Runner', 'Move the pile legally. Teammates cannot directly push, pull or lift the runner to gain ground.'],
    ['sideline', 'Sideline management', 'Sideline Management and Control', 'Keep the officials’ working area clear during play. Handle rule discussions from the designated team area.'],
  ]),
  ...notes('nfhs26', 'NFHS', '2026', highSchool + 'football-rules-interpretations-2026-27', [
    ['goal', 'Goal-line catch', 'Case 2.15.2 (a)–(b) · p. 13', 'An airborne receiver with possession over the end zone lands back in the field. Distinguish own momentum from a defender carrying the receiver back. Only the latter scores in these examples.'],
    ['fumble', 'Forward fumble', 'Case 2.15.2 (c) · p. 13', 'In the sideline example, a runner fumbles at the three and the ball exits at the one. The offense retains at the three.'],
    ['holding', 'Touchdown enforcement', 'Case 8.2.2 A (a) · p. 67', 'Defensive holding on a touchdown run can leave the score intact with enforcement on the try or ensuing kickoff.'],
    ['try', 'Separate downs', 'Case 8.2.2 E · p. 68', 'In the example with defensive holding on the touchdown and again on the successful try, both penalties can apply to the next kickoff.'],
  ]),
  ...notes('nfhs19', 'NFHS', '2019 change', 'https://nfhs.org/resources/sports/football-rules-changes-2019', [
    ['alignment', 'Formation', 'Scrimmage formation change', 'In the 2019 change, count at least five on the line and up to four backs. Confirm current numbering and state requirements.'],
  ]),
  ...notes('rookie8', 'Rookie Tackle', '8-player · undated', rookie, [
    ['alignment', 'Formation', 'Offense 1, 8–9', 'Use exactly five on the line. Flank the center and guards with an end on each side.'],
    ['stance', 'Line stance', 'Offense 2–4', 'Guards stand in two-point stances within one yard of center. Only the snapping hand goes down.'],
    ['declare', 'Receiver eligibility', 'Offense 5', 'The three linemen identify themselves by hand, stay in role and cannot touch a pass first.'],
    ['exchange', 'Snap options', 'Offense 6–7', 'Direct, pistol and shotgun exchanges are available. Exclude quarterback sneaks.'],
    ['motion', 'Motion', 'Offense 11–12', 'Reject motion creating three players outside the guard box on one side.'],
    ['block', 'Low blocks', 'Offense 13', 'No player may block below the waist anywhere.'],
    ['blitz', 'Blitzes', 'Defense 9', 'No blitzes. On passes, defenders outside the box at the snap stay in coverage behind the line.'],
    ['depth', 'Defensive spacing', 'Defense 7–10', 'Set a deep player at least ten yards from the ball. Check the short-field adjustments separately.'],
    ['turnover', 'Change of possession', '8-player rules 2–5', 'Stop defensive turnovers and reset at the 40. No defensive touchdowns.'],
    ['try', 'Extra points', 'Special teams 1', 'Run or pass from the three for one point or the five for two. No kicks.'],
    ['conduct', 'Personal fouls', '8-player rules 11', 'Substitute immediately for at least one play. Discuss no-substitute situations with officials before kickoff.'],
  ]),
  ...notes('usa5', 'USA FLAG 5s', '2026.1', flag, [
    ['alignment', 'Formation', '4-8-1', 'Put the center on the line and the quarterback off it. Additional players may align on the line.'],
    ['motion', 'Motion', '4-8-1–2', 'Finish shifts with a one-second set. One player may move parallel one yard behind the line.'],
    ['snap', 'Snap options', '4-8-3', 'Snap between the legs in one continuous release to the backfield.'],
    ['handoff', 'Running plays', '4-2-2', 'Keep handoffs behind the line. The center cannot receive one. Exclude direct quarterback runs.'],
    ['zone', 'No-run zone', '4-2-3', 'Plan a pass inside the last five yards. Check local beginner adaptations.'],
    ['block', 'Blocking', '4-2-5–6', 'No blocks or screens. Teammates stop moving once the ball crosses the line.'],
    ['clock', 'Pass clock', '4-3-3', 'Seven seconds from snap to pass or handoff. Expiration with the quarterback costs a down.'],
    ['catch', 'Catch', '4-4-1–3', 'Everyone can receive. One foot or body part inbounds suffices. Simultaneous possession favors the offense.'],
    ['rush', 'Blitzes', '4-5-1–2', 'Up to two declared blitzers start seven yards back or deeper. Handoffs free all defenders.'],
    ['series', 'Downs', '1-1-2', 'Four plays to cross midfield, then four to score. Interceptions can be returned.'],
    ['youth', 'Youth coaching', '1-1-3', 'A youth field coach can align players. No new instructions after huddle break. Stay silent behind the deepest players at cadence.'],
    ['roster', 'Roster size', '1-2-1', 'Five minimum, 15 recommended maximum. Confirm event variations.'],
  ]),
  ...notes('regional26', 'NFL FLAG Regionals', '2026–27', 'https://nflflag.com/events/rules', [
    ['eligibility', 'League participation', 'Roster rules 1–3', 'Check active league standing, shared league or organization and five individual league games within the prior 12 months. Review exception procedures with the organizer.'],
    ['size', 'Roster size', 'Roster rules 4–5', 'Lock a maximum of ten players and two coaches by the deadline. A player may appear on only one regional roster.'],
    ['age', 'Age verification', 'Roster rules 7–8', 'Use the August 1, 2026 age cutoff. Verify approval in NSID before the deadline. Uploaded documents alone do not qualify.'],
    ['coach', 'Staff clearance', 'Roster rules 10', 'Coaches must be 16 or older and pass the NSID background check by roster verification.'],
    ['playoff', 'Playoff check-in', 'Tournament play format 4a', 'Confirm player check-in and wristbands before the last pool game for playoff participation.'],
    ['uniform', 'Game-day equipment', 'Tournament play format 6', 'Use event jerseys and flag belts. Bring mouthguards and pocketless shorts. Tape pockets before play if present.'],
    ['media', 'Media access', 'Tournament play format 7', 'One media pass per team. Confirm the pass holder is rostered, verified and background checked in NSID.'],
  ]),
];
