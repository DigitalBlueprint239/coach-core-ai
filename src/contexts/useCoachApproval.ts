import { useEffect, useState } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { auth } from '../services/firebase';

export type CoachAccess = 'checking' | 'owner-eligible' | 'member-only' | 'unavailable';

// This controls which listeners to start. Firestore and Storage independently require
// both verified claims AND ownership. A membership row never authorizes an owner query.
export function useCoachApproval(uid: string | null): CoachAccess {
  const [result, setResult] = useState<{ uid: string; state: CoachAccess }>();
  useEffect(() => {
    if (!uid) {
      setResult(undefined);
      return;
    }
    let generation = 0;
    const stop = onIdTokenChanged(auth, user => {
      const check = ++generation;
      if (!user || user.uid !== uid || user.isAnonymous) {
        setResult(undefined);
        return;
      }
      const apply = (state: CoachAccess) => {
        if (generation === check && auth.currentUser === user) setResult({ uid, state });
      };
      void user.getIdTokenResult().then(({ claims }) => {
        apply(claims.email_verified === true && claims.coachApproved === true ? 'owner-eligible' : 'member-only');
      }, () => apply('unavailable'));
    });
    return () => { generation++; stop(); };
  }, [uid]);
  return !uid ? 'member-only' : result?.uid === uid ? result.state : 'checking';
}
