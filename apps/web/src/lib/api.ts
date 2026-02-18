const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("token");
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(error.message || `API error: ${res.status}`);
  }

  return res.json();
}

export const api = {
  // Auth
  signup: (data: { email: string; password: string; name: string }) =>
    request<{ user: any; token: string }>("/auth/signup", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  login: (data: { email: string; password: string }) =>
    request<{ user: any; token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getMe: () => request<any>("/auth/me"),

  // Users
  getProfile: () => request<any>("/users/me"),
  updateProfile: (data: any) =>
    request<any>("/users/me", { method: "PUT", body: JSON.stringify(data) }),

  uploadPhoto: async (file: File) => {
    const formData = new FormData();
    formData.append("photo", file);
    const token = getToken();
    const res = await fetch(`${API_BASE}/users/me/photo`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(error.message);
    }
    return res.json();
  },

  setActivePhoto: (photoId: string) =>
    request<any>(`/users/me/photo/${photoId}/activate`, { method: "POST" }),

  getGenerations: () => request<any[]>("/users/me/generations"),
};

export function getImageUrl(path: string): string {
  // If it's already a full URL, return as-is
  if (path.startsWith("http")) return path;
  // Extract filename from path
  const filename = path.split("/").pop();
  return `${API_BASE.replace("/api", "")}/api/images/output/${filename}`;
}
