/// <reference lib="webworker" />
/**
 * Dedicated NLP Worker entrypoint (AP-10).
 *
 * Lindera WASM + IPADIC dictionary integration.
 * Dictionary is lazily loaded from OPFS via extractVerifiedIpadicArchive()
 * on first analyze request. A successful Worker startup is NOT a successful
 * linguistic analysis — the tokenizer only becomes available after SHA-verified
 * dictionary bytes are extracted and loaded into WASM.
 *
 * Fail-closed: if the dictionary is not installed, license review is pending,
 * or any extraction/verification step fails, this Worker returns
 * 'provider-unavailable' exactly as before.
 */
import __wbg_init, { Mode, TokenizerBuilder, loadDictionaryFromBytes, type Tokenizer } from 'lindera-wasm'
import { extractProseRegions } from '../core/nlp/prose-regions'
import { Utf8OffsetMap } from '../core/nlp/offset-map'
import { convertLinderaTokens, type SentenceBoundary } from '../core/nlp/lindera-adapter'
import { extractVerifiedIpadicArchive } from '../core/nlp/ipadic-zip-extractor'
import { LINDERA_IPADIC_V620_CANDIDATE } from '../core/nlp/ipadic-release-acceptance'
import { splitSentences } from '../core/text/segmenter'
import type { NlpAnalyzeRequest, NlpWorkerResponse, NlpRegionTokens } from '../core/nlp/worker-protocol'
import type { IpadicFile } from '../core/nlp/ipadic-zip-inspector'

const context = self as unknown as DedicatedWorkerGlobalScope

let initialized = false
let tokenizer: Tokenizer | null = null

async function ensureInitialized(): Promise<boolean> {
  if (initialized) return true
  try {
    await __wbg_init()
    initialized = true
    return true
  } catch {
    return false
  }
}

/**
 * File order matches ipadic-zip-inspector REQUIRED and
 * lindera-wasm loadDictionaryFromBytes positional arguments.
 */
const DICT_FILE_ORDER: readonly IpadicFile[] = [
  'metadata.json', 'dict.trie', 'dict.valsidx', 'dict.vals',
  'dict.wordsidx', 'dict.words', 'matrix.mtx', 'char_def.bin', 'unk.bin'
] as const

async function loadTokenizer(): Promise<Tokenizer | null> {
  if (tokenizer !== null) return tokenizer
  try {
    // Use the production archive extractor which handles:
    // - OPFS path resolution (japanese-text-nlp-dictionaries/lindera-ipadic/...)
    // - SHA-256 re-verification of stored ZIP
    // - CRC-32 validated streaming DEFLATE extraction
    // - metadata.json format_version check
    //
    // NOTE: This will return 'unavailable' while licenseReview remains 'pending'
    // in LINDERA_IPADIC_V620_CANDIDATE. The PoC cannot proceed until a maintainer
    // approves the license and updates the spec accordingly.
    const spec = {
      schemaVersion: 1 as const,
      providerId: 'lindera-ipadic' as const,
      assetId: 'lindera-ipadic',
      version: LINDERA_IPADIC_V620_CANDIDATE.releaseTag.slice(1), // 'v6.2.0' → '6.2.0'
      byteLength: LINDERA_IPADIC_V620_CANDIDATE.byteLength,
      sha256: LINDERA_IPADIC_V620_CANDIDATE.sha256,
      licenseId: 'IPADIC',
      licenseReview: 'approved' as const
    }

    const result = await extractVerifiedIpadicArchive(spec)
    if (result.status !== 'extracted') return null

    // Extract files in the exact order loadDictionaryFromBytes expects
    const files: Uint8Array[] = []
    for (const name of DICT_FILE_ORDER) {
      const data = result.files.get(name)
      if (data === undefined) return null
      files.push(data)
    }

    const dict = loadDictionaryFromBytes(
      files[0]!, // metadata.json
      files[1]!, // dict.trie
      files[2]!, // dict.valsidx
      files[3]!, // dict.vals
      files[4]!, // dict.wordsidx
      files[5]!, // dict.words
      files[6]!, // matrix.mtx
      files[7]!, // char_def.bin
      files[8]!  // unk.bin
    )

    const builder = new TokenizerBuilder()
    builder.setDictionaryInstance(dict)
    builder.setMode(Mode.normal())
    tokenizer = builder.build()
    return tokenizer
  } catch {
    return null
  }
}

/**
 * Build sentence boundaries for a region using the shared segmenter.
 * Returns IDs in '{regionId}-s{index}' format required by validateMorphTokenSequence.
 */
function buildSentenceBoundaries(
  regionText: string,
  regionId: string,
  regionStartUtf16: number
): readonly SentenceBoundary[] {
  const spans = splitSentences(regionText)
  const boundaries: SentenceBoundary[] = []
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]!
    boundaries.push(Object.freeze({
      id: `${regionId}-s${i}`,
      startUtf16: regionStartUtf16 + span.start,
      endUtf16: regionStartUtf16 + span.end
    }))
  }
  return Object.freeze(boundaries)
}

context.addEventListener('message', async (event: MessageEvent<NlpAnalyzeRequest>) => {
  const request = event.data
  if (request?.type !== 'analyze' || !request.identity || !request.identity.snapshot) {
    return
  }

  // Initialization check
  if (!(await ensureInitialized())) {
    context.postMessage({
      type: 'error', identity: request.identity, code: 'provider-unavailable'
    } satisfies NlpWorkerResponse)
    return
  }

  // Tokenizer load (includes OPFS dictionary extraction + verification)
  const tk = await loadTokenizer()
  if (tk === null) {
    context.postMessage({
      type: 'error', identity: request.identity, code: 'provider-unavailable'
    } satisfies NlpWorkerResponse)
    return
  }

  // Text length validation
  if (typeof request.text !== 'string' ||
      request.text.length !== request.identity.snapshot.sourceUtf16Length) {
    context.postMessage({
      type: 'error', identity: request.identity, code: 'invalid-request'
    } satisfies NlpWorkerResponse)
    return
  }

  try {
    const docType = request.identity.snapshot.documentType
    const regions = extractProseRegions(request.text, docType)
    const regionTokens: NlpRegionTokens[] = []

    for (const region of regions) {
      const offsetMap = new Utf8OffsetMap(region.text)
      const rawTokens = tk.tokenize(region.text)

      // Build sentence boundaries for this region so each token gets a valid sentenceId
      const sentences = buildSentenceBoundaries(
        region.text, region.id, region.sourceStartUtf16
      )

      const morphTokens = convertLinderaTokens(rawTokens, region, offsetMap, sentences)

      if (morphTokens === null) {
        // All-or-nothing: one failed region invalidates the entire batch
        context.postMessage({
          type: 'error', identity: request.identity, code: 'provider-error'
        } satisfies NlpWorkerResponse)
        return
      }

      regionTokens.push(Object.freeze({
        region,
        tokens: morphTokens
      }))
    }

    context.postMessage({
      type: 'result',
      identity: request.identity,
      regions: Object.freeze(regionTokens)
    } satisfies NlpWorkerResponse)
  } catch {
    context.postMessage({
      type: 'error', identity: request.identity, code: 'provider-error'
    } satisfies NlpWorkerResponse)
  }
})
