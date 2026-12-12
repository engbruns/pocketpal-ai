import {SearchGuard} from '../SearchGuard';
import type {ApiCompletionParams} from '../../../utils/completionTypes';
import type {AgentToolOutcome} from '../../../utils/types';

const messages=(...texts:string[])=>texts.map(content=>({role:'user',content})) as NonNullable<ApiCompletionParams['messages']>;
const hit=(title:string,snippet=''):AgentToolOutcome=>({
  callId:'q',toolName:'web_search',responseContent:'fixture',
  result:{type:'search',query:'fixture',summary:'fixture',results:[{title,snippet,url:'https://example.org'}]},
});

describe('SearchGuard explicit web requests',()=>{
  it('keeps the original scientific term and surname',()=>{
    const guard=SearchGuard.from(messages('Найди в интернете кто такой Захаров в мирмекологии'))!;
    expect(guard.nextQuery()).toBe('Захаров мирмекологии');
    guard.observe(hit('А.А. Захаров — эпидемиолог','Микробиология'));
    expect(guard.unresolved).toBe(true);
    expect(guard.nextQuery()).toBe('"Захаров" мирмекологии');
    guard.observe(hit('Анатолий Захаров — мирмеколог','Муравьи'));
    expect(guard.unresolved).toBe(false);
    expect(guard.nextQuery()).toBeUndefined();
  });
  it('keeps the correction and uses the prior user subject, not assistant text',()=>{
    const guard=SearchGuard.from(messages('Найди в интернете кто такой Захаров в мирмекологии','Не микробиологии а мирмекологии наука о муравьях'))!;
    expect(guard.nextQuery()).toContain('Захаров');
    expect(guard.nextQuery()).toContain('мирмекологии');
    expect(guard.nextQuery()).not.toContain('микробиологии');
  });
  it('uses the book clue from a new search request',()=>{
    const guard=SearchGuard.from(messages('Найди в интернете кто такой Захаров в мирмекологии','Это не он, посмотри в интернете ещё раз. Подсказка: он является автором муравей семья колония'))!;
    expect(guard.nextQuery()).toContain('муравей семья колония');
    expect(guard.nextQuery()).toContain('Захаров');
    guard.observe(hit('Захаров А.А. Муравей, семья, колония'));
    expect(guard.unresolved).toBe(false);
  });
  it('bounds unsuccessful search and does not claim nonexistence',()=>{
    const guard=SearchGuard.from(messages('Найди в интернете Захаров мирмеколог'))!;
    guard.observe(hit('Other result'));
    guard.observe(hit('Still unrelated'));
    expect(guard.nextQuery()).toBeUndefined();
    expect(guard.unresolved).toBe(true);
    expect(guard.limitation()).toContain('не означает');
  });
  it('does not turn ordinary questions, URLs or mixed device tasks into search calls',()=>{
    expect(SearchGuard.from(messages('Кто такой Захаров?'))).toBeUndefined();
    expect(SearchGuard.from(messages('Найди в интернете https://example.org'))).toBeUndefined();
    expect(SearchGuard.from(messages('Найди в интернете документацию и создай файл'))).toBeUndefined();
  });
});


describe('MYRMECOLOGY-002 — phone follow-up, explicit web mode',()=>{
  it('recognizes the exact user request without the words "in the internet"',()=>{
    const guard=SearchGuard.from(messages('Найди кто такой а.а. Захаров и чем он известен в мирмекологии'))!;
    expect(guard.nextQuery()).toBe('а.а. Захаров мирмекологии');
    guard.observe(hit('А.А. Захаров — эпидемиолог','Микробиология и микология'));
    expect(guard.unresolved).toBe(true);
    expect(guard.nextQuery()).toContain('мирмекологии');
    guard.observe(hit('Анатолий Александрович Захаров','Российский мирмеколог'));
    expect(guard.unresolved).toBe(false);
  });
  it('preserves spaced initials and accepts a correction to the short lookup',()=>{
    const guard=SearchGuard.from(messages('Найди кто такой А. А. Захаров в мирмекологии','Не микробиологии а мирмекологии'))!;
    expect(guard.nextQuery()).toContain('А. А. Захаров');
    expect(guard.nextQuery()).not.toContain('микробиологии');
  });
  it('does not auto-route ordinary questions or requests with device actions',()=>{
    expect(SearchGuard.from(messages('Кто такой Захаров?'))).toBeUndefined();
    expect(SearchGuard.from(messages('Найди кто такой Захаров и создай файл'))).toBeUndefined();
  });
});


describe('MYRMECOLOGY-003 — alpha T04 phone regression',()=>{
  it('uses the book clue immediately, preserves surname in both queries and rejects surname-free hits',()=>{
    const g=SearchGuard.from(messages(
      'Найди кто такой Длусский, он мирмеколог',
      'Найди кто такой А. А. Захаров и чем он известен в мирмекологии.',
      'Подсказка, это автор книги муравей семья колония'))!;
    expect(g.nextQuery()).toBe('А. А. Захаров муравей семья колония');
    g.observe(hit('Муравей, семья, колония','Книга о муравьях'));
    expect(g.unresolved).toBe(true);
    expect(g.nextQuery()).toBe('"Захаров" муравей семья колония');
    g.observe(hit('Захаров А. А. Муравей, семья, колония','1978'));
    expect(g.unresolved).toBe(false);
  });
  it('does not pass unrelated surname hits or mistake initials for the subject',()=>{
    const g=SearchGuard.from(messages('Найди кто такой А. А. Захаров и чем он известен в мирмекологии.'))!;
    expect(g.nextQuery()).toBe('А. А. Захаров мирмекологии');
    g.observe(hit('А. А. Захаров — эпидемиолог','Микробиология'));
    expect(g.unresolved).toBe(true);
    expect(g.nextQuery()).toBe('"Захаров" мирмекологии');
  });
  it('applies the same rules to unrelated authors without a built-in person catalogue',()=>{
    const g=SearchGuard.from(messages('Найди кто такой Б. В. Иванов в геологии','Подсказка: автор книги камни реки горы'))!;
    expect(g.nextQuery()).toBe('Б. В. Иванов камни реки горы');
    g.observe(hit('Камни реки горы','Геология'));
    expect(g.unresolved).toBe(true);
    expect(g.nextQuery()).toBe('"Иванов" камни реки горы');
  });
  it('keeps bounded alternate query terms on a long explicit search',()=>{
    const g=SearchGuard.from(messages('Найди кто такой А. А. Захаров в мирмекологии экологии энтомологии'))!;
    g.observe(hit('Other'));
    expect(g.nextQuery()).toBe('"Захаров" мирмекологии экологии энтомологии');
  });
});
