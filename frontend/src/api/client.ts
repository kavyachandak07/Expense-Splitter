/**
 * The one place that talks to the backend.
 *
 * Every request goes through `apiRequest`, which adds the login token, turns the backend's error
 * replies into one readable sentence, and tells the app when the token has stopped working.
 */

import { loadToken } from "../auth/tokenStorage";
import { noteReply, wakeServer } from "./wakeServer";

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

/** A request that failed. `status` is the HTTP status, or 0 when the server couldn't be reached. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Turns anything a request threw into a sentence to show. ApiError messages already are one. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

let onUnauthorized: (() => void) | null = null;

/** Called when the server rejects our token (expired, or the server's secret changed). */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as an HTML form. Only login uses this, because FastAPI's OAuth2 login expects a form. */
  form?: Record<string, string>;
  /** A photo to send, under the name the backend expects. */
  upload?: { name: string; file: Blob };
  /** Login and signup don't send a token: an old one must not get in the way of a new login. */
  withToken?: boolean;
}

/** Sends a request and gives back the JSON in the reply. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options);
  if (response.status === 204) {
    return undefined as T; // "No Content": a delete that worked
  }
  return (await response.json()) as T;
}

/** Fetches a file. A plain link can't do this, because a link doesn't send the login token. */
export async function apiFile(path: string): Promise<Blob> {
  return (await send(path, {})).blob();
}

/** The part both share: token, body and errors. Whatever comes back from here was a success. */
async function send(path: string, options: RequestOptions): Promise<Response> {
  const { method = "GET", json, form, upload, withToken = true } = options;
  const headers = new Headers({ Accept: "application/json" });
  let body: BodyInit | undefined;

  if (json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(json);
  } else if (form !== undefined) {
    body = new URLSearchParams(form); // fetch sets the form Content-Type by itself
  } else if (upload !== undefined) {
    body = new FormData();
    body.append(upload.name, upload.file);
  }

  const token = withToken ? loadToken() : null;
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  await wakeServer(API_URL);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { method, headers, body });
  } catch {
    // fetch only throws when no reply came back at all: offline, wrong URL, server down.
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  noteReply();

  if (response.status === 401 && token) {
    onUnauthorized?.();
  }
  if (!response.ok) {
    throw new ApiError(response.status, await readErrorMessage(response));
  }
  return response;
}

/** One problem in a 422 reply, e.g. {loc: ["body", "password"], msg: "String should ..."}. */
interface ValidationProblem {
  loc: (string | number)[];
  msg: string;
}

async function readErrorMessage(response: Response): Promise<string> {
  const fallback = `Something went wrong (error ${response.status}). Please try again.`;
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return fallback; // not JSON, e.g. an HTML page from a proxy in front of the server
  }

  const detail = (data as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") {
    return detail; // our own HTTPException messages, written to be shown as they are
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return (detail as ValidationProblem[]).map(describeProblem).join(". ");
  }
  return fallback;
}

/** "body.password: String should have at least 8 characters" → "password: String should ..." */
function describeProblem(problem: ValidationProblem): string {
  const message = problem.msg.replace(/^Value error, /, "");
  const field = problem.loc.filter((part) => part !== "body").at(-1);
  return field === undefined ? message : `${field}: ${message}`;
}
