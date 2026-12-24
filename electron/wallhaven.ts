import { goDaemonClient } from "./goDaemonClient";

const API_URL = "https://wallhaven.cc/api/v1";

async function wallhavenGet(path: string, params: Record<string, string> = {}): Promise<unknown> {
  const url = new URL(`${API_URL}${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "" && k !== "apikey") url.searchParams.set(k, v);
  }
  try {
    const config = await goDaemonClient.control.getConfig();
    const apiKey = config?.wallhaven?.api_key;
    if (apiKey) url.searchParams.set("apikey", apiKey);
  } catch {
    // Config unavailable, proceed without key
  }
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`Wallhaven API error: ${res.status}`);
  return res.json();
}

export function searchWallhaven(params: Record<string, string>): Promise<unknown> {
  return wallhavenGet("/search", params);
}

export function getWallhavenWallpaper(id: string): Promise<unknown> {
  return wallhavenGet(`/w/${id}`);
}

export async function testWallhavenKey(apiKey: string): Promise<unknown> {
  const res = await fetch(`${API_URL}/settings?apikey=${encodeURIComponent(apiKey)}`);
  if (!res.ok) throw new Error(`Wallhaven API key test failed: ${res.status}`);
  return res.json();
}
