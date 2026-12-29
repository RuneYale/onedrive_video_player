/**
 * [INPUT]: depends on AuthConfig from ../config/auth; depends on DriveItem, parseDriveItem, sortDriveItems, and error helpers from ../models; depends on graphFetch from ./httpClient
 * [OUTPUT]: exports DOWNLOAD_URL_TTL_MS, GetDownloadUrlOptions, GraphService class, and singleton graphService instance
 * [POS]: services/ Microsoft Graph OneDrive directory listing ($top=999, pagination, 400 fallback) and TTL-cached single-flight download URL resolver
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
  "id,name,size,lastModifiedDateTime,parentReference,folder,file,@microsoft.graph.downloadUrl";
const GRAPH_ORIGIN_PREFIX = "https://graph.microsoft.com/";
const MAX_LIST_PAGES = 100;
const LIST_PAGE_SIZE = 999;

/** Safety margin under OneDrive's ~60-minute pre-authenticated CDN URL TTL. */
export const DOWNLOAD_URL_TTL_MS = 45 * 60 * 1000;

export interface GetDownloadUrlOptions {
  /** Bypass cached URL and force a fresh Graph lookup (e.g. after stream expiry). */
  forceRefresh?: boolean;
}

interface CachedDownloadUrl {
  url: string;
  cachedAt: number;
}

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
  private readonly nowFn: () => number;
  private readonly urlCache = new Map<string, CachedDownloadUrl>();
  private readonly inflightUrls = new Map<string, Promise<string>>();

  constructor(
    fetcher: GraphFetcher = graphFetch,
    nowFn: () => number = () => Date.now(),
  ) {
    this.fetcher = fetcher;
    this.nowFn = nowFn;
  }

  /** Stores a freshly resolved pre-authenticated download URL in the 45-min TTL cache. */
  primeDownloadUrl(
    itemId: string,
    url: string,
    cachedAt: number = this.nowFn(),
  ): void {
    if (!itemId || !url) return;
    this.urlCache.set(itemId, { url, cachedAt });
  }

  /** Returns a cached download URL if still within the 45-min TTL, otherwise `null`. */
  getCachedDownloadUrl(itemId: string): string | null {
    const entry = this.urlCache.get(itemId);
    if (!entry) return null;
    if (this.nowFn() - entry.cachedAt >= DOWNLOAD_URL_TTL_MS) {
      this.urlCache.delete(itemId);
      return null;
    }
    return entry.url;
  }

  /** Purges all cached download URLs (e.g. on sign-out or session expiry). */
  clearDownloadUrlCache(): void {
    this.urlCache.clear();
  }

  /**
   * Lists every child of `itemId` (`"root"` for the OneDrive root folder),
   * following `@odata.nextLink` pages, priming the download URL cache from any
   * returned `@microsoft.graph.downloadUrl`, and sorting folders-first naturally.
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

    const now = this.nowFn();
    const mapped = rawItems.map((raw) => {
      const item = parseDriveItem(raw, now);
      if (item.downloadUrl) {
        this.primeDownloadUrl(item.id, item.downloadUrl, now);
      }
      return item;
    });
    return sortDriveItems(mapped, "name", true);
  }

  /**
   * Requests page 1 with `$select` + `$expand=thumbnails` + `$top=999`; some
   * drives reject `$select` combined with `$expand` (or `@microsoft.graph.downloadUrl`)
   * with HTTP 400, in which case we fall back once to `$expand=thumbnails&$top=999`.
   */
  private async fetchFirstPage(path: string): Promise<Response> {
    const baseUrl = `${AuthConfig.graphBase}${path}`;
    const selectedUrl = `${baseUrl}?$select=${encodeURIComponent(CHILDREN_SELECT)}&$expand=thumbnails&$top=${LIST_PAGE_SIZE}`;
    const first = await this.fetcher(selectedUrl, { method: "GET" });
    if (first.status !== 400) {
      return first;
    }
    try {
      await first.body?.cancel();
    } catch {
      // Ignore cancel errors before fallback retry.
    }
    return this.fetcher(
      `${baseUrl}?$expand=thumbnails&$top=${LIST_PAGE_SIZE}`,
      { method: "GET" },
    );
  }

  /**
   * Resolves a short-lived, pre-authenticated streaming URL for `itemId`.
   * Returns in 0ms from the 45-min TTL cache unless `options.forceRefresh` is
   * set, and coalesces concurrent in-flight requests per `itemId`.
   */
  async getDownloadUrl(
    itemId: string,
    options?: GetDownloadUrlOptions,
  ): Promise<string> {
    const force = options?.forceRefresh === true;
    if (!force) {
      const cached = this.getCachedDownloadUrl(itemId);
      if (cached) return cached;
      const inflight = this.inflightUrls.get(itemId);
      if (inflight) return inflight;
    } else {
      this.urlCache.delete(itemId);
    }

    const promise = this.fetchDownloadUrlUncached(itemId)
      .then((url) => {
        this.primeDownloadUrl(itemId, url, this.nowFn());
        return url;
      })
      .finally(() => {
        if (this.inflightUrls.get(itemId) === promise) {
          this.inflightUrls.delete(itemId);
        }
      });

    this.inflightUrls.set(itemId, promise);
    return promise;
  }

  /**
   * Fire-and-forget warm-up for next episodes, matched external subtitles, or
   * hovered videos. Resolves to the URL or `null` on error without throwing.
   */
  async prefetchDownloadUrl(itemId: string): Promise<string | null> {
    if (!itemId) return null;
    try {
      return await this.getDownloadUrl(itemId);
    } catch {
      return null;
    }
  }

  private async fetchDownloadUrlUncached(itemId: string): Promise<string> {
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
