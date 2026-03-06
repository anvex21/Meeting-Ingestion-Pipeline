export interface Chunk {
  chunk_index: number;
  content: string;
}

export function chunkTranscript(
  transcript: string,
  chunkSize = 1000,
  overlap = 100
): Chunk[] {
  if (transcript.length <= chunkSize) {
    return [{ chunk_index: 0, content: transcript }];
  }

  const chunks: Chunk[] = [];
  let start = 0;
  let index = 0;
  // How far back from the hard limit we'll search for a natural break (20% of chunkSize)
  const lookback = Math.floor(chunkSize * 0.2);

  while (start < transcript.length) {
    let end = Math.min(start + chunkSize, transcript.length);

    if (end < transcript.length) {
      const searchFrom = end - lookback;

      // 1. Prefer paragraph break (\n\n)
      const paraBreak = transcript.lastIndexOf("\n\n", end);
      if (paraBreak >= searchFrom) {
        end = paraBreak + 2;
      } else {
        // 2. Prefer sentence break
        let sentEnd = -1;
        for (const sep of [". ", "? ", "! ", ".\n", "?\n", "!\n"]) {
          const idx = transcript.lastIndexOf(sep, end);
          if (idx >= searchFrom && idx + sep.length > sentEnd) {
            sentEnd = idx + sep.length;
          }
        }
        if (sentEnd > searchFrom) {
          end = sentEnd;
        } else {
          // 3. Fall back to word break
          const spaceBreak = transcript.lastIndexOf(" ", end);
          if (spaceBreak >= searchFrom) end = spaceBreak + 1;
        }
      }
    }

    chunks.push({ chunk_index: index, content: transcript.slice(start, end).trim() });
    if (end >= transcript.length) break;
    start = end - overlap;
    index++;
  }

  return chunks;
}
