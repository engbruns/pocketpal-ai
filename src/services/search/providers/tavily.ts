import type {SearchProvider, SearchHit, SearchOptions, PageContent} from '../types';
import {fetchJson, requireKey} from './http';

interface TavilyResult {
  title?: string;
  url?: string;
  content?: string;
  published_date?: string;
}

interface TavilyResponse {
  results?: TavilyResult[];
}

interface TavilyExtractResponse {
  results?: {url?: string; raw_content?: string}[];
  failed_results?: {url?: string; error?: string}[];
}

export class TavilyProvider implements SearchProvider {
  readonly id = 'tavily' as const;

  constructor(private getKey: () => string) {}

  async search(
    query: string,
    opts: SearchOptions,
    signal?: AbortSignal,
  ): Promise<SearchHit[]> {
    const key = requireKey(this.getKey(), 'Tavily');
    const data = await fetchJson<TavilyResponse | null>(
      'https://api.tavily.com/search',
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`},
        body: JSON.stringify({
          query,
          max_results: opts.maxResults,
          search_depth: 'basic',
        }),
        signal,
      },
      {retryOn429: true},
    );
    const results = data?.results;
    if (!Array.isArray(results)) {
      throw new Error('unexpected response');
    }
    return results.map(r => ({
      title: r.title ?? '',
      url: r.url ?? '',
      snippet: r.content ?? '',
      ...(r.published_date ? {publishedAt: r.published_date} : {}),
    }));
  }

  /** Use the configured Tavily account for page extraction, not the anonymous fallback reader. */
  async read(url: string, signal?: AbortSignal): Promise<PageContent> {
    const key = requireKey(this.getKey(), 'Tavily');
    const data = await fetchJson<TavilyExtractResponse | null>(
      'https://api.tavily.com/extract',
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`},
        body: JSON.stringify({urls: [url], extract_depth: 'basic', format: 'text', include_images: false}),
        signal,
      },
      {timeoutMs: 20000},
    );
    if (!Array.isArray(data?.results)) throw new Error('unexpected response');
    const first = data.results[0];
    if (typeof first?.raw_content !== 'string' || !first.raw_content.trim()) {
      // A successful HTTP status does not mean the requested page was retrieved.
      throw new Error('Tavily Extract: no readable content returned for the requested page');
    }
    return {url, text: first.raw_content};
  }
}
