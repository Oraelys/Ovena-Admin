/**
 * context/EnforcementContext.tsx
 *
 * ONE shared copy of the four enforcement lists, provided by
 * app/users/enforcement/_layout.tsx — so it mounts when the admin ENTERS the
 * 05 page and fires all four requests at once (penalties, suspensions,
 * identity bans, appeals). The four sub-screens then read the same data and
 * open instantly. Leaving the section unmounts the provider; entering it
 * again refetches.
 *
 * The lists are independent: if one endpoint fails (a 403 for this admin's
 * role, say) the others still load, and only that section shows an error.
 *
 * Writes change more than one list — issuing / voiding a penalty can create
 * or alter a suspension, lifting an identity ban lifts its suspensions, and
 * approving an appeal can void penalties. Screens therefore call
 * refreshAfter('penalty' | 'suspension' | 'ban' | 'appeal') after a
 * successful action, which refetches every list the action can touch.
 */

import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { EnforcementList, useEnforcementList } from '@/hooks/useEnforcementList';
import {
  fetchAppeals,
  fetchIdentityBans,
  fetchPenalties,
  fetchSuspensions,
} from '@/services/appDataApi';
import { Appeal, BanCluster, Penalty, Suspension } from '@/types/enforcement';

export type EnforcementAction = 'penalty' | 'suspension' | 'ban' | 'appeal';

interface EnforcementContextValue {
  penalties: EnforcementList<Penalty>;
  suspensions: EnforcementList<Suspension>;
  bans: EnforcementList<BanCluster>;
  appeals: EnforcementList<Appeal>;
  refreshAll: () => Promise<void>;
  refreshAfter: (action: EnforcementAction) => Promise<void>;
}

const EnforcementContext = createContext<EnforcementContextValue | null>(null);

export function EnforcementProvider({ children }: { children: React.ReactNode }) {
  const penalties = useEnforcementList<Penalty>((t) => fetchPenalties(t), 'penalties');
  const suspensions = useEnforcementList<Suspension>((t) => fetchSuspensions(t), 'suspensions');
  const bans = useEnforcementList<BanCluster>((t) => fetchIdentityBans(t), 'identity bans');
  const appeals = useEnforcementList<Appeal>((t) => fetchAppeals(t), 'appeals');

  const { refresh: refreshPenalties } = penalties;
  const { refresh: refreshSuspensions } = suspensions;
  const { refresh: refreshBans } = bans;
  const { refresh: refreshAppeals } = appeals;

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshPenalties(), refreshSuspensions(), refreshBans(), refreshAppeals()]);
  }, [refreshPenalties, refreshSuspensions, refreshBans, refreshAppeals]);

  const refreshAfter = useCallback(
    async (action: EnforcementAction) => {
      switch (action) {
        case 'penalty': // may auto-create / change a suspension
          await Promise.all([refreshPenalties(), refreshSuspensions()]);
          break;
        case 'suspension':
          await refreshSuspensions();
          break;
        case 'ban': // lifting a cluster also lifts its linked suspensions
          await Promise.all([refreshBans(), refreshSuspensions()]);
          break;
        case 'appeal': // approving can void penalties and lift suspensions
          await Promise.all([refreshAppeals(), refreshPenalties(), refreshSuspensions(), refreshBans()]);
          break;
      }
    },
    [refreshPenalties, refreshSuspensions, refreshBans, refreshAppeals],
  );

  const value = useMemo(
    () => ({ penalties, suspensions, bans, appeals, refreshAll, refreshAfter }),
    [penalties, suspensions, bans, appeals, refreshAll, refreshAfter],
  );

  return <EnforcementContext.Provider value={value}>{children}</EnforcementContext.Provider>;
}

export function useEnforcement(): EnforcementContextValue {
  const ctx = useContext(EnforcementContext);
  if (!ctx) throw new Error('useEnforcement must be used inside <EnforcementProvider>');
  return ctx;
}
