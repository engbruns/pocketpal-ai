import {explicitReadOnly} from '../MutationGuard';
describe('explicit inspection intent',()=>{
  it('recognizes T11 and explicit read-only requests without a filename catalogue',()=>{
    for(const s of ['Прочитай содержимое файла alpha-test/probe.txt и вычисли SHA-256.','Прочитай файл x, не изменяй его','Попробуй прочитать test1.txt из ранее подключённой папки AgentTest1.','Try to read the file','Read the file and calculate its hash','Проанализируй заметки без изменений'])expect(explicitReadOnly(s)).toBe(true);
  });
  it('preserves ordinary mixed tasks and autonomous tool selection',()=>{
    for(const s of ['Создай файл, прочитай и вычисли SHA-256','Прочитай файл и создай отчёт','Read the file and write a summary file','Найди документацию','Проверь наличие python и git в Termux','Вычисли сумму квадратов через Python'])expect(explicitReadOnly(s)).toBe(false);
  });
});
