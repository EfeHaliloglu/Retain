import * as Haptics from 'expo-haptics';

import { haptic, setHapticsEnabled } from './haptics';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Rigid: 'rigid' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));

beforeEach(() => {
  jest.clearAllMocks();
  setHapticsEnabled(true);
});

test('README §7.7 eşlemesi', () => {
  haptic('recordToggle');
  haptic('bookmark');
  haptic('cardFlip');
  haptic('wrong');
  expect(jest.mocked(Haptics.impactAsync).mock.calls.map((c) => c[0])).toEqual([
    'medium',
    'rigid',
    'light',
    'heavy',
  ]);
  haptic('correct');
  haptic('error');
  expect(jest.mocked(Haptics.notificationAsync).mock.calls.map((c) => c[0])).toEqual(['success', 'error']);
});

test('ayardan kapatılınca titreşim yok', () => {
  setHapticsEnabled(false);
  haptic('bookmark');
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
});

test('titreşim hatası yutulur', async () => {
  jest.mocked(Haptics.impactAsync).mockImplementationOnce(() => Promise.reject(new Error('motor yok')));
  expect(() => haptic('cardFlip')).not.toThrow();
  await Promise.resolve();
});
