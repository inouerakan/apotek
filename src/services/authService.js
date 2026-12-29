import { get, post } from "./apiClient";
import { session, signIn, signOut } from "./session";

export { signIn, signOut };

export async function refreshProfile() {
  const result = await get("/auth/me");
  if (result.ok && !result.stale) session.setUser(result.data);
  return result;
}

export async function changePassword({ currentPassword, newPassword }) {
  const result = await post("/auth/change-password", { currentPassword, newPassword });
  if (result.ok) await refreshProfile();
  return result;
}

export async function signOutEverywhere() {
  const result = await post("/auth/logout-all");
  if (result.ok) await signOut();
  return result;
}
