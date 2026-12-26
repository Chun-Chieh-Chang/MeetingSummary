const TRAILING_PUNCTUATION_RE = /[。！？!?.,;；:：…]$/;

/**
 * Detect Android browsers where SpeechRecognition continuous mode commonly emits cumulative duplicates.
 */
export function isAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

/**
 * Strip trailing punctuation for overlap comparison without distorting meaning.
 */
function stripTrailingPunctuation(text: string): string {
  return text.trim().replace(/[。！？!?.,;；:：…]+$/g, '');
}

/**
 * Append a finalized STT segment with locale-aware punctuation while deduplicating
 * cumulative overlap emitted by Android Chrome or restart boundaries.
 */
export function appendTranscriptSegment(
  existing: string,
  rawSegment: string,
  lang: string
): string {
  const segment = rawSegment.trim();
  if (!segment) return existing;

  const isCjk = /^(zh|ja)/i.test(lang);
  const formatted = TRAILING_PUNCTUATION_RE.test(segment)
    ? segment
    : isCjk
    ? `${segment}。`
    : `${segment}.`;

  const trimmedExisting = existing.trimEnd();
  if (!trimmedExisting) {
    return formatted;
  }

  // Deduplicate exact trailing duplicate or cumulative prefix repetition (common on Android Chrome)
  const cleanNew = stripTrailingPunctuation(segment);
  const cleanExisting = stripTrailingPunctuation(trimmedExisting);

  if (cleanNew.length >= 2) {
    // Case 1: New segment is already the tail of existing transcript
    if (cleanExisting.endsWith(cleanNew)) {
      return existing;
    }

    // Case 2: Cumulative result — new segment starts with the last sentence of existing transcript
    const lastBoundary = Math.max(
      cleanExisting.lastIndexOf('。'),
      cleanExisting.lastIndexOf('. '),
      cleanExisting.lastIndexOf('\n')
    );
    const tailSentenceClean =
      lastBoundary >= 0 ? cleanExisting.slice(lastBoundary + 1).trim() : cleanExisting;

    if (
      tailSentenceClean.length >= 2 &&
      cleanNew.length > tailSentenceClean.length &&
      cleanNew.startsWith(tailSentenceClean)
    ) {
      const prefix = lastBoundary >= 0 ? cleanExisting.slice(0, lastBoundary + 1) : '';
      const sep = prefix && !isCjk && !prefix.endsWith('\n') && !prefix.endsWith(' ') ? ' ' : '';
      return `${prefix}${sep}${formatted}`;
    }

    // Case 3: Partial suffix-prefix overlap (at least 4 chars for CJK, 6 chars for Latin)
    const minOverlap = isCjk ? 4 : 6;
    const maxCheck = Math.min(cleanExisting.length, cleanNew.length);
    for (let overlap = maxCheck; overlap >= minOverlap; overlap -= 1) {
      if (cleanExisting.slice(-overlap) === cleanNew.slice(0, overlap)) {
        const remainder = segment.slice(overlap).trim();
        if (!remainder) return existing;
        const remainderFormatted = TRAILING_PUNCTUATION_RE.test(remainder)
          ? remainder
          : isCjk
          ? `${remainder}。`
          : `${remainder}.`;
        return `${cleanExisting}${remainderFormatted}`;
      }
    }
  }

  const joiner = trimmedExisting.endsWith('\n') ? '' : isCjk ? '' : ' ';
  return `${trimmedExisting}${joiner}${formatted}`;
}

/**
 * Pick the most widely compatible audio MIME type supported by MediaRecorder.
 */
export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }

  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];

  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function getFileExtensionForMime(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes('webm')) return 'webm';
  if (normalized.includes('mp4') || normalized.includes('m4a') || normalized.includes('aac')) return 'm4a';
  if (normalized.includes('ogg')) return 'ogg';
  if (normalized.includes('wav')) return 'wav';
  if (normalized.includes('mpeg') || normalized.includes('mp3')) return 'mp3';
  if (normalized.includes('flac')) return 'flac';
  return 'webm';
}

export function inferAudioMimeType(file: File): string {
  if (file.type && file.type.startsWith('audio/')) {
    return file.type;
  }
  const name = file.name.toLowerCase();
  if (name.endsWith('.mp3')) return 'audio/mpeg';
  if (name.endsWith('.m4a') || name.endsWith('.mp4')) return 'audio/mp4';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.ogg')) return 'audio/ogg';
  if (name.endsWith('.aac')) return 'audio/aac';
  if (name.endsWith('.flac')) return 'audio/flac';
  if (name.endsWith('.webm')) return 'audio/webm';
  return 'audio/webm';
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}
