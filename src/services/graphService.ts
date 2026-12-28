/**
 * [INPUT]: depends on AuthConfig from ../config/auth; depends on DriveItem, parseDriveItem, sortDriveItems, and error helpers from ../models; depends on graphFetch from ./httpClient
 * [OUTPUT]: exports GraphService class and singleton graphService instance
 * [POS]: services/ Microsoft Graph OneDrive directory listing (pagination + 400 fallback) and dual-insurance download URL resolver
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { AuthConfig } from "../config/auth.ts";
import {
  type DriveItem,
  parseDriveItem,
  sortDriveItems,
} from "../models/drive.ts";
import { appErrorFromHttpStatus, UnknownError } from "../models/errors.ts";
import { graphFetch, type GraphFetcher } from "./httpClient.ts";

// ============================================================================
// Graph API Constants & Helpers
// ============================================================================

const CHILDREN_SELECT =
  "id,name,size,lastModifiedDateTime,parentReference,folder,file";
const GRAPH_ORIGIN_PREFIX = "https://graph.microsoft.com/";
const MAX_LIST_PAGES = 100;

async function readJsonSafe(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    return data && typeof data === "object"
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// ============================================================================
// GraphService
// ============================================================================

/**
 * Wraps Microsoft Graph OneDrive operations:
 * - `listChildren(itemId)`: projected listing with 400 fallback and `@odata.nextLink` pagination.
 * - `getDownloadUrl(itemId)`: dual-insurance pre-authenticated streaming URL resolution.
 */
export class GraphService {
  private readonly fetcher: GraphFetcher;

  constructor(fetcher: GraphFetcher = graphFetch) {
    this.fetcher = fetcher;
  }

  /**
   * Lists every child of `itemId` (`"root"` for the OneDrive root folder),
   * following `@odata.nextLink` pages and sorting folders-first alphabetically.
   */
  async listChildren(itemId: string): Promise<DriveItem[]> {
    const path =
      itemId === "root"
        ? "/me/drive/root/children"
        : `/me/drive/items/${encodeURIComponent(itemId)}/children`;

    let response = await this.fetchFirstPage(path);
    const rawItems: Record<string, unknown>[] = [];
    const seenNextLinks = new Set<string>();
    let pageCount = 0;

    while (true) {
      pageCount++;
      const data = await readJsonSafe(response);
      if (!response.ok || !data) {
        throw appErrorFromHttpStatus(response.status, data);
      }

      const pageItems = data["value"];
      if (Array.isArray(pageItems)) {
        for (const entry of pageItems) {
          if (entry && typeof entry === "object") {
            rawItems.push(entry as Record<string, unknown>);
          }
        }
      }

      const nextLink = data["@odata.nextLink"];
      if (typeof nextLink !== "string" || nextLink.length === 0) {
        break;
      }
      if (!nextLink.startsWith(GRAPH_ORIGIN_PREFIX)) {
        throw new UnknownError(
          "OneDrive returned an invalid pagination link.",
          `unexpected nextLink origin: ${nextLink}`,
        );
      }
      if (pageCount >= MAX_LIST_PAGES || seenNextLinks.has(nextLink)) {
        break;
      }
      seenNextLinks.add(nextLink);
      response = await this.fetcher(nextLink, { method: "GET" });
    }

    const mapped = rawItems.map(parseDriveItem);
    return sortDriveItems(mapped, "name", true);
  }

  /**
   * Requests page 1 with `$select` + `$expand=thumbnails`; some drives reject
   * `$select` combined with `$expand` with HTTP 400, in which case we fall back
   * once to `$expand=thumbnails` alone.
   */
  private async fetchFirstPage(path: string): Promise<Response> {
    const baseUrl = `${AuthConfig.graphBase}${path}`;
    const selectedUrl = `${baseUrl}?$select=${encodeURIComponent(CHILDREN_SELECT)}&$expand=thumbnails`;
    const first = await this.fetcher(selectedUrl, { method: "GET" });
    if (first.status !== 400) {
      return first;
    }
    try {
      await first.body?.cancel();
    } catch {
      // Ignore cancel errors before fallback retry.
    }
    return this.fetcher(`${baseUrl}?$expand=thumbnails`, { method: "GET" });
  }

  /**
   * Resolves a short-lived, pre-authenticated streaming URL for `itemId`.
   *
   * Dual-insurance strategy (metadata-first to avoid accidentally downloading
   * multi-GB video bodies if an HTTP stack follows `/content` redirects):
   * 1. Query `GET /me/drive/items/{id}?$select=id,@microsoft.graph.downloadUrl`
   *    (fast ~300B JSON payload with a direct pre-signed CDN URL).
   * 2. If `@microsoft.graph.downloadUrl` is absent (some tenant configurations),
   *    fall back to `GET /me/drive/items/{id}/content` with `redirect: "manual"`
   *    and extract the 302 `Location` header.
   */
  async getDownloadUrl(itemId: string): Promise<string> {
    const encodedId = encodeURIComponent(itemId);

    // 1. Metadata query first (fast JSON, zero risk of streaming GB video body).
    const metaUrl = `${AuthConfig.graphBase}/me/drive/items/${encodedId}?$select=${encodeURIComponent("id,@microsoft.graph.downloadUrl")}`;
    const metaRes = await this.fetcher(metaUrl, { method: "GET" });
    const metaData = await readJsonSafe(metaRes);
    if (metaRes.ok && metaData) {
      const downloadUrl = metaData["@microsoft.graph.downloadUrl"];
      if (typeof downloadUrl === "string" && downloadUrl.length > 0) {
        return downloadUrl;
      }
    } else if (metaRes.status >= 400 && metaRes.status !== 400) {
      throw appErrorFromHttpStatus(metaRes.status, metaData);
    }

    // 2. Fallback: `/content` manual 302 Location extraction.
    const contentUrl = `${AuthConfig.graphBase}/me/drive/items/${encodedId}/content`;
    const contentRes = await this.fetcher(contentUrl, {
      method: "GET",
      redirect: "manual",
    });

    if (contentRes.status >= 300 && contentRes.status < 400) {
      const location = contentRes.headers.get("location");
      try {
        await contentRes.body?.cancel();
      } catch {
        // Ignore stream cleanup failures on redirect response.
      }
      if (location && location.length > 0) {
        return location;
      }
    } else if (contentRes.status >= 400) {
      const errBody = await readJsonSafe(contentRes);
      throw appErrorFromHttpStatus(contentRes.status, errBody);
    } else {
      try {
        await contentRes.body?.cancel();
      } catch {
        // Ignore stream cleanup failures.
      }
    }

    throw new UnknownError(
      "OneDrive did not return a download link for this video.",
      `missing download URL for item ${itemId}`,
    );
  }
}

export const graphService = new GraphService();
