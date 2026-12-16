import { usageSchema } from '@/api/schemas';

import { budgetLevel, formatMonth, formatUsd } from './usage';

test('bütçe düzeyi: sınırsız, normal, bitmek üzere, doldu', () => {
  expect(budgetLevel({ budget_usd: null, spent_usd: 999, budget_exceeded: false })).toBe('unlimited');
  expect(budgetLevel({ budget_usd: 10, spent_usd: 7.99, budget_exceeded: false })).toBe('ok');
  expect(budgetLevel({ budget_usd: 10, spent_usd: 8, budget_exceeded: false })).toBe('near');
  expect(budgetLevel({ budget_usd: 10, spent_usd: 10, budget_exceeded: true })).toBe('exceeded');
});

test('dolar biçimi dile göre; bir sentin altı ayrı', () => {
  expect(formatUsd(1.234, 'tr')).toBe('1,23 $');
  expect(formatUsd(1.234, 'en')).toBe('$1.23');
  expect(formatUsd(0, 'tr')).toBe('0,00 $');
  expect(formatUsd(0.0004, 'tr')).toBe('< 0,01 $');
  expect(formatUsd(0.0004, 'en')).toBe('< $0.01');
});

test('ay adı', () => {
  expect(formatMonth('2026-12', 'tr')).toBe('Aralık 2026');
  expect(formatMonth('2026-12', 'en')).toBe('December 2026');
  expect(formatMonth('bozuk', 'tr')).toBe('bozuk');
});

test('sunucu yanıtı şemaya uyar', () => {
  const ok = usageSchema.safeParse({
    budget_exceeded: true,
    budget_usd: 1,
    by_model: [],
    by_session: [
      {
        calls: 2,
        cost_usd: 0.75,
        course_id: null,
        mode: 'lecture',
        recorded_at: null,
        session_id: '0193f2c0-0000-7000-8000-000000000001',
        title: null,
      },
    ],
    by_stage: [{ calls: 2, cost_usd: 0.75, key: 'direct' }],
    jobs_waiting_for_budget: 3,
    month: '2026-12',
    remaining_usd: 0,
    sessions: 1,
    spent_usd: 1.5,
    unattributed_usd: 0,
  });
  expect(ok.success).toBe(true);
});
