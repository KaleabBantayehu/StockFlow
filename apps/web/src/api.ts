import { isHealthResponse, type HealthResponse } from "@stockflow/contracts";

export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch("/api/v1/health");
  if (!response.ok) {
    throw new Error(`API health check failed with HTTP ${response.status}.`);
  }
  const body: unknown = await response.json();
  if (!isHealthResponse(body)) {
    throw new Error("API returned an invalid health response.");
  }
  return body;
}
