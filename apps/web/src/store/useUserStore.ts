import { create } from "zustand";
import type { UserProfile } from "@/lib/auth-api";

interface UserStore {
  user: UserProfile | null;
  setUser: (user: UserProfile | null) => void;
}

export const useUserStore = create<UserStore>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
}));
