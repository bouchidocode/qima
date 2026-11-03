import { describe, expect, it } from 'vitest';
import type { HedonicRow } from './hedonic';
import { rankPriorities } from './priority';

const training = [
  { brandTier: 'mainstream', sizeClass: 'B', body: 'hatchback', fuel: 'diesel' },
] as HedonicRow[];
const makes = [
  { slug: 'dacia', name: 'Dacia', country: 'RO', tier: 'budget', ma_status: 'current' },
  { slug: 'audi', name: 'Audi', country: 'DE', tier: 'premium', ma_status: 'current' },
] as const;
const model = (
  make_slug: string,
  slug: string,
  segment: string,
  body = 'suv',
  fuels = ['essence'],
) =>
  ({ make_slug, slug, name: slug, body, segment, year_start: 2020, fuels, ma_new: 'yes' }) as never;

describe('rankPriorities', () => {
  it('ranks unpriced models by volume and accumulates coverage', () => {
    const report = rankPriorities({
      volumes: [
        { make_slug: 'dacia', model_slug: 'logan', units: 500 },
        { make_slug: 'dacia', model_slug: 'jogger', units: 200 },
        { make_slug: 'audi', model_slug: 'q3', units: 300 },
      ],
      pricedModels: new Set(['dacia/logan']),
      makes: [...makes],
      models: [
        model('dacia', 'logan', 'B'),
        model('dacia', 'jogger', 'C', 'mpv'),
        model('audi', 'q3', 'C'),
      ],
      training,
    });
    expect(report.coveredNow).toBe(0.5);
    expect(report.rows.map((r) => [r.model, r.cumulativeCoverage, r.askWho])).toEqual([
      ['audi/q3', 0.8, 'CAC'],
      ['dacia/jogger', 1, 'Renault Maroc'],
    ]);
    expect(report.rows[0]!.hedonicGaps).toEqual([
      'tier premium',
      'size C',
      'body suv',
      'fuel petrol',
    ]);
  });

  it('weights by used-market activity and sums aliased models', () => {
    const report = rankPriorities({
      volumes: [
        { make_slug: 'dacia', model_slug: 'sandero-stepway', units: 100 },
        { make_slug: 'dacia', model_slug: 'sandero', units: 100 },
        { make_slug: 'audi', model_slug: 'q3', units: 300 },
      ],
      activity: new Map([['dacia/sandero', 3]]),
      pricedModels: new Set(),
      makes: [...makes],
      models: [model('dacia', 'sandero', 'B', 'hatch'), model('audi', 'q3', 'C')],
      training,
    });
    expect(report.rows.map((r) => [r.model, r.units])).toEqual([
      ['dacia/sandero', 600],
      ['audi/q3', 300],
    ]);
  });
});
