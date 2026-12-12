import {TavilyProvider} from '../tavily';

const okJson = (body: unknown) =>
  Promise.resolve({
    ok: true,
    status: 200,
    text: () => Promise.resolve(JSON.stringify(body)),
  });

describe('TavilyProvider', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('normalizes wire results to SearchHit[]', async () => {
    (global.fetch as jest.Mock).mockReturnValue(
      okJson({
        results: [
          {
            title: 'Mars news',
            url: 'https://example.com/mars',
            content: 'A rover update.',
            published_date: '2026-01-01',
          },
        ],
      }),
    );
    const provider = new TavilyProvider(() => 'key');
    const hits = await provider.search('mars', {maxResults: 3});
    expect(hits).toEqual([
      {
        title: 'Mars news',
        url: 'https://example.com/mars',
        snippet: 'A rover update.',
        publishedAt: '2026-01-01',
      },
    ]);
  });

  it('sends the trimmed API key only in the Authorization header', async () => {
    (global.fetch as jest.Mock).mockReturnValue(okJson({results: []}));
    await new TavilyProvider(() => ' test-key ').search('test', {maxResults: 1});
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://api.tavily.com/search');
    expect(init.headers.Authorization).toBe('Bearer test-key');
    expect(JSON.parse(init.body)).toEqual({query: 'test', max_results: 1, search_depth: 'basic'});
  });

  it('reads with Tavily Extract and the same trimmed Bearer key', async () => {
    const page = 'https://example.com/p';
    (global.fetch as jest.Mock).mockReturnValue(okJson({results:[{url:page, raw_content:'Page body'}], failed_results:[]}));
    await expect(new TavilyProvider(()=> ' test-key ').read(page)).resolves.toEqual({url:page,text:'Page body'});
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://api.tavily.com/extract');
    expect(init.headers.Authorization).toBe('Bearer test-key');
    expect(JSON.parse(init.body)).toEqual({urls:[page],extract_depth:'basic',format:'text',include_images:false});
  });

  it('does not report success for HTTP 200 with failed extraction or empty content', async () => {
    const provider = new TavilyProvider(()=> 'key');
    for (const body of [{results:[], failed_results:[{url:'https://example.com',error:'failed'}]}, {results:[{raw_content:'  '}]}]) {
      (global.fetch as jest.Mock).mockReturnValue(okJson(body));
      await expect(provider.read('https://example.com')).rejects.toThrow(/no readable content/);
    }
  });

  it('rejects unauthorized reads without falling back or retrying', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ok:false,status:401});
    await expect(new TavilyProvider(()=> 'key').read('https://example.com')).rejects.toThrow('request failed (401)');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('requires a key before extracting', async () => {
    await expect(new TavilyProvider(()=> '').read('https://example.com')).rejects.toThrow(/key not set/i);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('keeps url and title when snippet is empty', async () => {
    (global.fetch as jest.Mock).mockReturnValue(
      okJson({results: [{title: 'T', url: 'https://e.com/x'}]}),
    );
    const provider = new TavilyProvider(() => 'key');
    const [hit] = await provider.search('q', {maxResults: 3});
    expect(hit.url).toBe('https://e.com/x');
    expect(hit.title).toBe('T');
    expect(hit.snippet).toBe('');
  });

  it('throws when the body has no results array', async () => {
    const provider = new TavilyProvider(() => 'key');
    for (const body of [null, {}, {results: null}]) {
      (global.fetch as jest.Mock).mockReturnValue(okJson(body));
      await expect(provider.search('q', {maxResults: 3})).rejects.toThrow(
        /^unexpected response$/,
      );
    }
  });

  it('returns [] for an explicit empty results array', async () => {
    (global.fetch as jest.Mock).mockReturnValue(okJson({results: []}));
    const provider = new TavilyProvider(() => 'key');
    await expect(provider.search('q', {maxResults: 3})).resolves.toEqual([]);
  });

  it('throws when no key is set (never silent)', async () => {
    const provider = new TavilyProvider(() => '');
    await expect(provider.search('q', {maxResults: 3})).rejects.toThrow(
      /key not set/i,
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('throws on a non-ok response', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({}),
    });
    const provider = new TavilyProvider(() => 'key');
    await expect(provider.search('q', {maxResults: 3})).rejects.toThrow(
      /failed/i,
    );
  });
});
