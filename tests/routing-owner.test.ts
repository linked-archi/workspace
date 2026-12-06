import { expect, it } from 'vitest';
import { claimUrlRouting, releaseUrlRouting, urlRoutingOwner } from '../src/element/routing-owner';

it('lets one claimant at a time route through the URL (WD-9)', () => {
  const first = {};
  const second = {};
  expect(claimUrlRouting(first)).toBe(true);
  expect(claimUrlRouting(first)).toBe(true);
  expect(claimUrlRouting(second)).toBe(false);
  releaseUrlRouting(second);
  expect(urlRoutingOwner()).toBe(first);
  releaseUrlRouting(first);
  expect(claimUrlRouting(second)).toBe(true);
  releaseUrlRouting(second);
  expect(urlRoutingOwner()).toBeNull();
});
