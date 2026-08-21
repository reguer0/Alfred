interface ApiError {
  error: string;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });

  const body = await response.json();

  if (!response.ok) {
    const message = (body as ApiError).error ?? "Error inesperado";
    throw new Error(message);
  }

  return body.data as T;
}
