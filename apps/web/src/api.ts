import type {
  CreateItemRequest,
  CreateMovementRequest,
  CurrencyConfig,
  DashboardDto,
  ItemDto,
  ListItemsQuery,
  MovementDto,
  ProblemDetails,
  UpdateItemRequest,
} from "@stockflow/contracts";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly details?: ProblemDetails,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    let details: ProblemDetails | undefined;
    try {
      details = (await response.json()) as ProblemDetails;
    } catch {
      // Some infrastructure failures may not return JSON.
    }
    throw new ApiError(
      details?.detail ?? `Request failed (${response.status}).`,
      details,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function getDashboard(): Promise<DashboardDto> {
  return request("/dashboard");
}
export async function getCurrency(): Promise<CurrencyConfig> {
  return request("/config");
}
export async function getItems(
  filters: ListItemsQuery = {},
): Promise<ItemDto[]> {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(
    ([key, value]) => value && params.set(key, value),
  );
  const result = await request<{ items: ItemDto[] }>(
    `/items${params.size ? `?${params}` : ""}`,
  );
  return result.items;
}
export async function getMovements(): Promise<MovementDto[]> {
  return (await request<{ movements: MovementDto[] }>("/movements")).movements;
}
export async function createItem(body: CreateItemRequest): Promise<ItemDto> {
  return (
    await request<{ item: ItemDto; openingMovement: MovementDto | null }>(
      "/items",
      { method: "POST", body: JSON.stringify(body) },
    )
  ).item;
}
export async function updateItem(
  id: number,
  body: UpdateItemRequest,
): Promise<ItemDto> {
  return (
    await request<{ item: ItemDto }>(`/items/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    })
  ).item;
}
export async function archiveInventoryItem(id: number): Promise<void> {
  return request(`/items/${id}/archive`, { method: "POST" });
}
export async function createMovement(
  id: number,
  body: CreateMovementRequest,
): Promise<void> {
  await request(`/items/${id}/movements`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}
export async function getHealth(): Promise<{ status: "ok" }> {
  return request("/health");
}
