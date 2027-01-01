import {it,expect} from 'vitest';
import {EmbeddingBudget,quotaDelay} from '../server/embedding-limit';
import {indexingMessage} from '../src/lib/indexing';

it('shares the sliding budget across uploads and allows only expired slots',()=>{
  const budget=new EmbeddingBudget();
  for(let i=0;i<5;i++)expect(budget.reserve(16,i*1000)).toBe(0);
  expect(budget.reserve(16,5000)).toBe(56000);
  expect(budget.reserve(16,61000)).toBe(0);
  expect(budget.reserve(16,61000)).toBe(1000);
});
it('recognizes a truncated provider response and distinguishes unrelated errors',()=>{
  const error='{"error":{"code":429,"message":"You exceeded your current quota, please check';
  expect(quotaDelay(new Error(error))).toBe(61000);
  expect(indexingMessage(error)).toContain('Retry');
  expect(quotaDelay(new Error('invalid model'))).toBeNull();
  expect(quotaDelay(new Error('429 quota limit: 0'))).toBe(0);
});
