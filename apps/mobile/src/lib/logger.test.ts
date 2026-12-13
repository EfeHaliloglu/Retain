import { createLogger, recent, redact, setLogLevel } from './logger';

test('gizli değerler günlüğe girmez', () => {
  expect(redact('Authorization: Bearer abc.DEF-123_xyz')).toBe('Authorization: Bearer ***');
  expect(redact('{"v":1,"token":"Zq3kP0aB9xYw-77LmNo"}')).toBe('{"v":1,"token":"***"}');
  expect(redact('key sk-ant-api03-AAAA_bbb')).toBe('key sk-ant-***');
  expect(redact('gsk_abcDEF123 AIzaSyA1234567890abcdefghij')).toBe('gsk_*** AIza***');
  expect(redact('token: kısa')).toBe('token: kısa');
});

test('seviye süzgeci yazmayı keser ama son iletiler tutulur', () => {
  const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  setLogLevel('warn');
  const log = createLogger('test');
  log.info('Bearer gizli-token-degeri', { n: 1 });
  expect(spy).not.toHaveBeenCalled();
  const last = recent()[recent().length - 1];
  expect(last).toMatchObject({ level: 'info', scope: 'test', message: 'Bearer *** {"n":1}' });
  spy.mockRestore();
});
