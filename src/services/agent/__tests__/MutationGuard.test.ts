import {explicitReadOnly,inspectionCall} from '../MutationGuard';
describe('explicit inspection intent',()=>{
  it('recognizes T11 and explicit read-only requests without a filename catalogue',()=>{
    for(const s of ['Прочитай содержимое файла alpha-test/probe.txt и вычисли SHA-256.','Прочитай файл x, не изменяй его','Попробуй прочитать test1.txt из ранее подключённой папки AgentTest1.','Try to read the file','Read the file and calculate its hash','Проанализируй заметки без изменений'])expect(explicitReadOnly(s)).toBe(true);
  });
  it('distinguishes disposable test artifacts from protected existing files',()=>{
    for(const s of [
      'Создай новый файл cloud_test.txt. Не изменяй существующие пользовательские файлы.',
      'Я разрешаю создание и изменение новых тестовых файлов. Не изменяй существующие пользовательские файлы, системные настройки и данные других приложений.',
      'Create a new test file. Do not modify existing user files.',
    ])expect(explicitReadOnly(s)).toBe(false);
    for(const s of [
      'Только чтение. Не изменяй существующие файлы.',
      'Создай новый файл только в плане, режим только чтение.',
      'Не изменяй существующие пользовательские файлы.',
      'Create a new test file in theory only. Read-only.',
      'Создай новый файл. Не записывай ничего.',
    ])expect(explicitReadOnly(s)).toBe(true);
  });
  it('preserves ordinary mixed tasks and autonomous tool selection',()=>{
    for(const s of ['Создай файл, прочитай и вычисли SHA-256','Прочитай файл и создай отчёт','Read the file and write a summary file','Найди документацию','Проверь наличие python и git в Termux','Вычисли сумму квадратов через Python'])expect(explicitReadOnly(s)).toBe(false);
  });
});

it('does not make ordinary ESP or REPL diagnostic requests inspection-only',()=>{
 for(const prompt of ['Проверь подключённую ESP32 и наличие MicroPython REPL','Проверь файл main.py на ESP32','Заставь светодиод мигать раз в секунду'])expect(explicitReadOnly(prompt)).toBe(false);
 expect(explicitReadOnly('Только чтение. Не изменяй файлы на ESP32.')).toBe(true);
});

it('allows user-confirmed read scope and observation in inspection, never control',()=>{
 const make=(action:string,mode?:string)=>({id:'s',type:'function',function:{name:'local_screen',arguments:JSON.stringify({action,mode})}} as const);
 expect(inspectionCall(make('request_scope','read'))).toBe(true);
 expect(inspectionCall(make('request_scope','control'))).toBe(false);
 expect(inspectionCall(make('observe'))).toBe(true);
 expect(inspectionCall(make('click'))).toBe(false);
 expect(inspectionCall(make('back'))).toBe(false);
});
