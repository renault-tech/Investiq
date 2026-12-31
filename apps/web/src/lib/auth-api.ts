import { apiClient, setAccessToken } from "./api-client";
import { rememberSession } from "./session-hint";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_verified: boolean;
  plan: string;
  two_factor_enabled: boolean;
  recovery_codes_left: number;
  /** O servidor consegue mandar e-mail de confirmação. */
  can_verify_email: boolean;
}

async function openSession(accessToken: string): Promise<UserProfile> {
  setAccessToken(accessToken);
  const me = await apiClient.get<UserProfile>("/auth/me");
  rememberSession(true);
  return me.data;
}

/** Devolve o usuário ou, com verificação em duas etapas, o bilhete que se troca
 *  junto com o código em `loginWithCode`. */
export async function login(email: string, password: string): Promise<{ user: UserProfile } | { ticket: string }> {
  const { data } = await apiClient.post<{ access_token: string | null; two_factor_ticket: string | null }>(
    "/auth/login", { email, password });
  return data.access_token ? { user: await openSession(data.access_token) } : { ticket: data.two_factor_ticket! };
}

export async function loginWithCode(ticket: string, code: string): Promise<UserProfile> {
  const { data } = await apiClient.post<{ access_token: string }>("/auth/login/2fa", { ticket, code });
  return openSession(data.access_token);
}

export async function register(input: { email: string; password: string; full_name: string | null }): Promise<void> {
  await apiClient.post("/auth/register", input);
}

export const forgotPassword = (email: string) => apiClient.post("/auth/forgot-password", { email });

export const resetPassword = (token: string, password: string) =>
  apiClient.post("/auth/reset-password", { token, new_password: password });

export const verifyEmail = (token: string) => apiClient.post("/auth/verify-email", { token });

export const resendVerification = () => apiClient.post("/auth/verify-email/resend");

export async function getProfile(): Promise<UserProfile> {
  return (await apiClient.get<UserProfile>("/auth/me")).data;
}

export async function updateProfile(fullName: string): Promise<UserProfile> {
  return (await apiClient.patch<UserProfile>("/auth/me", { full_name: fullName })).data;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await apiClient.post("/auth/change-password", { current_password: currentPassword, new_password: newPassword });
}

export async function startTwoFactor(password: string): Promise<{ secret: string; otpauth_uri: string }> {
  return (await apiClient.post("/auth/2fa/setup", { password })).data;
}

export async function enableTwoFactor(code: string): Promise<string[]> {
  return (await apiClient.post<{ recovery_codes: string[] }>("/auth/2fa/enable", { code })).data.recovery_codes;
}

export async function renewRecoveryCodes(code: string): Promise<string[]> {
  return (await apiClient.post<{ recovery_codes: string[] }>("/auth/2fa/recovery-codes", { code })).data.recovery_codes;
}

export const disableTwoFactor = (password: string, code: string) => apiClient.post("/auth/2fa/disable", { password, code });

export async function exportMyData(): Promise<Blob> {
  return (await apiClient.get("/auth/me/export", { responseType: "blob" })).data;
}

export const deleteAccount = (password: string, code?: string) => apiClient.post("/auth/me/delete", { password, code });
