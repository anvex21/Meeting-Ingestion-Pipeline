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

  while (start < transcript.length) {
    const end = Math.min(start + chunkSize, transcript.length);
    chunks.push({ chunk_index: index, content: transcript.slice(start, end) });
    start += chunkSize - overlap;
    index++;
  }

  return chunks;
}
