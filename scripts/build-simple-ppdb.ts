import { readFileSync, writeFileSync } from 'fs';

const MIN_PROB = 0.3;
const MAX_SOURCES = 10000;
const MAX_TARGETS_PER_SOURCE = 3;

interface RawEntry {
  source: string;
  target: string;
  prob: number;
}

interface AggregatedEntry {
  source: string;
  targets: string[];
  prob: number;
}

const raw = readFileSync('download/ppdb/simple-ppdb-japanese.tsv', 'utf-8');
const lines = raw.trim().split('\n');

// Step 1: Parse and filter
const rawEntries: RawEntry[] = [];
const seenPairs = new Set<string>();

for (const line of lines) {
  const parts = line.split('\t');
  if (parts.length < 3) continue;

  const prob = parseFloat(parts[0]);
  const source = parts[1].trim();
  const target = parts[2].trim();

  if (prob < MIN_PROB) continue;
  if (!source || !target) continue;
  if (source === target) continue;
  if (source.length > 10 || target.length > 10) continue;

  const pairKey = `${source}\t${target}`;
  if (seenPairs.has(pairKey)) continue;
  seenPairs.add(pairKey);

  rawEntries.push({ source, target, prob });
}

// Step 2: Sort by prob descending
rawEntries.sort((a, b) => b.prob - a.prob);

// Step 3: Aggregate by source (top N targets per source)
const sourceMap = new Map<string, { targets: string[]; maxProb: number }>();

for (const entry of rawEntries) {
  const existing = sourceMap.get(entry.source);
  if (existing !== undefined) {
    if (existing.targets.length < MAX_TARGETS_PER_SOURCE && !existing.targets.includes(entry.target)) {
      existing.targets.push(entry.target);
    }
  } else {
    sourceMap.set(entry.source, { targets: [entry.target], maxProb: entry.prob });
  }
}

// Step 4: Convert to array, sort by maxProb descending, limit
const aggregated: AggregatedEntry[] = [];
for (const [source, data] of sourceMap) {
  aggregated.push({
    source,
    targets: data.targets,
    prob: data.maxProb,
  });
}
aggregated.sort((a, b) => b.prob - a.prob);
const trimmed = aggregated.slice(0, MAX_SOURCES);

const output = {
  license: 'CC BY-SA 3.0',
  attribution: 'Simple PPDB: Japanese (Kajiwara & Komachi, 2017)',
  version: '2.0.0',
  generatedAt: new Date().toISOString(),
  filters: { minProb: MIN_PROB, maxSources: MAX_SOURCES, maxTargetsPerSource: MAX_TARGETS_PER_SOURCE },
  entries: trimmed,
};

writeFileSync('src/assets/simple-ppdb.json', JSON.stringify(output));

const multiCandidate = trimmed.filter(e => e.targets.length > 1).length;
console.log(`Generated ${trimmed.length} sources (${multiCandidate} with multiple candidates) from ${lines.length} total lines`);
console.log(`File size: ${(Buffer.byteLength(JSON.stringify(output)) / 1024).toFixed(1)} KB`);
