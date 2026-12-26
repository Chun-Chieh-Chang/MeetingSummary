import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  appendTranscriptSegment,
  formatFileSize,
  getFileExtensionForMime,
} from '../src/utils/transcript.ts';

describe('transcript utilities', () => {
  it('deduplicates Android cumulative STT segments across multiple sentences', () => {
    let text = '';
    text = appendTranscriptSegment(text, '你好', 'zh-TW');
    text = appendTranscriptSegment(text, '你好今天', 'zh-TW');
    text = appendTranscriptSegment(text, '你好今天開會', 'zh-TW');
    assert.equal(text, '你好今天開會。');

    text = appendTranscriptSegment(text, '我們討論進度', 'zh-TW');
    text = appendTranscriptSegment(text, '我們討論進度與風險', 'zh-TW');
    assert.equal(text, '你好今天開會。我們討論進度與風險。');
  });

  it('uses locale-aware punctuation without duplicating trailing marks', () => {
    let en = '';
    en = appendTranscriptSegment(en, 'Hello everyone', 'en-US');
    en = appendTranscriptSegment(en, 'Let us review the timeline!', 'en-US');
    en = appendTranscriptSegment(en, 'Sounds good', 'en-US');
    assert.equal(en, 'Hello everyone. Let us review the timeline! Sounds good.');

    assert.equal(appendTranscriptSegment('已完成。', '下一項！', 'zh-TW'), '已完成。下一項！');
    let ja = appendTranscriptSegment('', 'こんにちは', 'ja-JP');
    ja = appendTranscriptSegment(ja, 'よろしく。', 'ja-JP');
    assert.equal(ja, 'こんにちは。よろしく。');
  });

  it('maps audio MIME types to extensions and formats byte sizes', () => {
    assert.equal(getFileExtensionForMime('audio/webm;codecs=opus'), 'webm');
    assert.equal(getFileExtensionForMime('audio/mp4;codecs=mp4a.40.2'), 'm4a');
    assert.equal(getFileExtensionForMime('audio/mpeg'), 'mp3');
    assert.equal(formatFileSize(1536), '2 KB');
    assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
  });
});
