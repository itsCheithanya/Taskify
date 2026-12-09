import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000").replace(
  /\/$/,
  "",
);
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export async function request<T>(
  path: string,
  token: string | null,
  method = "GET",
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) throw signal.reason;
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    response = await fetch(`${API_URL}/api${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      signal: controller.signal,
    });
  } catch {
    if (signal?.aborted) throw signal.reason;
    throw new ApiError("Cannot reach Orbit. Check your connection and API address, then retry.", 0);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
  if (!response.ok) {
    const body = (await response.json()) as { error?: string };
    throw new ApiError(
      body.error ?? `Request failed (${response.status}). Please retry.`,
      response.status,
    );
  }
  return response.json() as Promise<T>;
}
export const tokenStore = {
  async get() {
    return Platform.OS === "web"
      ? globalThis.sessionStorage.getItem("orbit.session")
      : SecureStore.getItemAsync("orbit.session");
  },
  async set(token: string) {
    if (Platform.OS === "web") globalThis.sessionStorage.setItem("orbit.session", token);
    else await SecureStore.setItemAsync("orbit.session", token);
  },
  async clear() {
    if (Platform.OS === "web") globalThis.sessionStorage.removeItem("orbit.session");
    else await SecureStore.deleteItemAsync("orbit.session");
  },
  // Holds the real signed-in identity's token while viewing someone else's workspace
  // on their behalf, so "Stop viewing on behalf" can restore it without a fresh login.
  async getBase() {
    return Platform.OS === "web"
      ? globalThis.sessionStorage.getItem("orbit.baseSession")
      : SecureStore.getItemAsync("orbit.baseSession");
  },
  async setBase(token: string) {
    if (Platform.OS === "web") globalThis.sessionStorage.setItem("orbit.baseSession", token);
    else await SecureStore.setItemAsync("orbit.baseSession", token);
  },
  async clearBase() {
    if (Platform.OS === "web") globalThis.sessionStorage.removeItem("orbit.baseSession");
    else await SecureStore.deleteItemAsync("orbit.baseSession");
  },
};

export type Api = <T>(path: string, method?: string, data?: unknown, signal?: AbortSignal) => Promise<T>;
