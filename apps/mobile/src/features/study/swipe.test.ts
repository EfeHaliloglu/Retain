import { gradeForSwipe } from './swipe';

test('baskın eksen ve eşik', () => {
  expect(gradeForSwipe(-120, 10, 96)).toBe(1);
  expect(gradeForSwipe(10, 120, 96)).toBe(2);
  expect(gradeForSwipe(120, -30, 96)).toBe(3);
  expect(gradeForSwipe(20, -130, 96)).toBe(4);
  expect(gradeForSwipe(60, 60, 96)).toBeNull();
});
