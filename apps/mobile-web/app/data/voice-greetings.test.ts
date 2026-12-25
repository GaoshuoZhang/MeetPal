import test from 'node:test';
import assert from 'node:assert/strict';
import { voiceGreeting, recognitionApologies } from './voice-greetings';

test('按北京时间问候并使用当前用户名，提供多种说法', () => {
  for (const [date, period] of [
    ['2026-12-25T01:00:00Z', '上午好'], ['2026-12-25T04:00:00Z', '中午好'],
    ['2026-12-25T07:00:00Z', '下午好'], ['2026-12-25T12:00:00Z', '晚上好'],
    ['2026-12-24T18:00:00Z', '晚上好'],
  ]) for (const variant of Array.from({length: 8}, (_, i) => i / 8)) {
    const text=voiceGreeting(date, '陈建华', variant);
    assert.match(text, new RegExp(period));assert.match(text, /陈建华/);
  }
  assert.equal(new Set(Array.from({length: 8}, (_, i) => voiceGreeting('2026-12-25T01:00:00Z', '陈建华', i / 8))).size,8);
  assert.equal(new Set(recognitionApologies).size,3);
  assert.match(voiceGreeting('2026-12-25T01:00:00Z', ''), /老朋友/);
});
