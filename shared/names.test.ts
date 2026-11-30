import { describe, expect, it } from 'vitest';
import { shortInstitution, titleCase } from './names.ts';

describe('display names', () => {
  it('NAME-001 short institution names drop "of Sri Lanka" and ", Sri Lanka" cleanly (was "Rajarata University of")', () => {
    expect(shortInstitution('RAJARATA UNIVERSITY OF SRI LANKA')).toBe('Rajarata');
    expect(shortInstitution('SOUTH EASTERN UNIVERSITY OF SRI LANKA')).toBe('South Eastern');
    expect(shortInstitution('EASTERN UNIVERSITY, SRI LANKA')).toBe('Eastern');
    expect(shortInstitution('TRINCOMALEE CAMPUS, EASTERN UNIVERSITY, SRI LANKA')).toBe('Trincomalee Campus, Eastern');
    expect(shortInstitution('UNIVERSITY OF COLOMBO')).toBe('Colombo');                       // pinned: unchanged
  });
  it('NAME-002 title case keeps small words lower and known codes upper', () => {
    expect(titleCase('UNIVERSITY OF SRI JAYEWARDENEPURA')).toBe('University of Sri Jayewardenepura');
    expect(titleCase('Already Mixed')).toBe('Already Mixed');
  });
});
