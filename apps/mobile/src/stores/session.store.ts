import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { setApiCorporationId } from '@/api/client';

interface SessionState {
  corporationId: string | null;
  companyName: string | null;
  dismissedPaymentSetupPrompts: Record<string, boolean>;
  setCorporation: (id: string, name?: string | null) => void;
  clearCorporation: () => void;
  dismissPaymentSetupPrompt: (corporationId: string) => void;
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      corporationId: null,
      companyName: null,
      dismissedPaymentSetupPrompts: {},
      setCorporation: (id, name) => {
        setApiCorporationId(id);
        set({ corporationId: id, companyName: name ?? null });
      },
      clearCorporation: () => {
        setApiCorporationId(null);
        set({
          corporationId: null,
          companyName: null,
          dismissedPaymentSetupPrompts: {},
        });
      },
      dismissPaymentSetupPrompt: (corporationId) =>
        set((state) => ({
          dismissedPaymentSetupPrompts: {
            ...state.dismissedPaymentSetupPrompts,
            [corporationId]: true,
          },
        })),
    }),
    {
      name: 'starttex-session',
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (state) => {
        if (state?.corporationId) {
          setApiCorporationId(state.corporationId);
        }
      },
    },
  ),
);
