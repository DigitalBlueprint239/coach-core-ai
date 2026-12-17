import type { Finish } from './finishTypes';
import { groundPhase } from './groundContact';
import { ease, mix } from './throwFlight';

// One chest transform for the carrier, both hands and the floating ball
// model. All dimensions are in the athlete's local axes and in yards.
export function landingBody(f:Finish,t:number) {
  const {phase,drop,lean,support,settle}=groundPhase(f,t);
  const side=f.ground?.side ?? 1;
  const load=1-support;
  const impact=ease(f.ground?.closingSpeed ?? 0,0,8);
  const velocity=f.ground?.sharedVelocity;
  const coast=velocity ? ease(Math.hypot(velocity.x,velocity.y),.5,5.6) : 0;
  const pulse=ease(phase,0,.13)*(1-ease(phase,.13,.41));
  const roll=.49*lean+.40*ease(phase,.17,.88)+.11*settle;
  const blend=ease(phase,0,.23);
  // The outside shoulder turns away from the tackler. The ball rolls
  // with the rib cage while the trailing knee, then hip take the load.
  const hip=.717-.22*drop-.061*load-.216*settle-.049*impact*pulse;
  const bend=.419+.57*lean+.233*drop+(.304+.039*impact)*settle+.061*impact*pulse;
  const twist=side*(2.29*roll+(.638-.086*impact)*settle);
  return {phase,drop,lean,load,settle,side,roll,blend,hip,bend,twist,impact,coast};
}

export function groundPocket(f:Finish,t:number) {
  const {hip,bend,twist,roll,side,blend}=landingBody(f,t);
  // A lateral offset, a height above the belt, and padding in front of
  // the jersey. Rotate about the long axis first, then tip toward the turf.
  const across=mix(.178*f.side,-.043*side,roll);
  const lift=.391-.041*roll;
  const out=.296+.02*roll;
  const forward=out*Math.cos(twist)+across*Math.sin(twist);
  return {
    blend, right:across*Math.cos(twist)-out*Math.sin(twist),
    front:Math.cos(bend)*forward+Math.sin(bend)*lift,
    height:hip+Math.cos(bend)*lift-Math.sin(bend)*forward,
    pitch:.27-.19*roll, yaw:mix(-.25*f.side,-.63*side,roll),
  };
}
