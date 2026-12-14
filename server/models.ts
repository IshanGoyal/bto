import fs from 'node:fs'
import { Index, MetricKind, ScalarKind } from 'usearch'
import { createHash } from 'node:crypto'
import path from 'node:path'
import type { Person } from '../src/types'
export const modelPath = path.resolve(
  process.env.BTO_MODEL_ROOT || (process.env.BTO_CLOUD ? '.cloud/models' : '.local/models')
)
export const voiceReady = () =>
  fs.existsSync(modelPath + '/Xenova/whisper-tiny.en/onnx/decoder_model_merged_quantized.onnx')
export const embedReady = () =>
  fs.existsSync(modelPath + '/Xenova/all-MiniLM-L6-v2/onnx/model_quantized.onnx')
let embedding: any, recognizer: any
async function make(task: 'asr' | 'embedding') {
  const { env, pipeline } = await import('@huggingface/transformers')
  env.allowRemoteModels = false
  env.localModelPath = modelPath + '/'
  const options = {
    dtype: 'q8' as const,
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  }
  return task === 'asr'
    ? pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en', options)
    : pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', options)
}
export async function transcribe(audio: Float32Array) {
  recognizer ??= make('asr')
  const result = await (await recognizer)(audio, { max_new_tokens: 96 })
  return result.text.trim()
}
async function embed(input: string[]) {
  embedding ??= make('embedding')
  return (await (await embedding)(input, { pooling: 'mean', normalize: true })).data as Float32Array
}
const dim = 384
export class Vectors {
  index = new Index(dim, MetricKind.Cos, ScalarKind.F16)
  enabled = false
  cache = new Map<string, Float32Array>()
  async build(people: Person[], root: string) {
    if (!embedReady()) return
    fs.mkdirSync(root, { recursive: true })
    const strings = people.map((p) =>
      [
        p.org,
        p.role,
        p.sectors.join(' '),
        ...p.claims.flatMap((c) => [c.detail, c.skills.join(' ')]),
      ]
        .join('. ')
        .slice(0, 420)
    )
    const file =
      root + '/' + createHash('sha256').update(JSON.stringify(strings)).digest('hex') + '.usearch'
    const packed = path.join('.cloud/vectors', path.basename(file))
    if (fs.existsSync(file) || (process.env.BTO_CLOUD && fs.existsSync(packed))) {
      this.index.load(fs.existsSync(file) ? file : packed)
      await embed(['search'])
    } else {
      for (let i = 0; i < strings.length; i += 16) {
        const batch = strings.slice(i, i + 16)
        this.index.add(
          batch.map((_, j) => BigInt(i + j)),
          await embed(batch),
          1
        )
      }
      const tmp = file + '.' + process.pid + '-' + Date.now() + '.tmp'
      this.index.save(tmp)
      fs.renameSync(tmp, file)
    }
    this.enabled = true
  }
  async query(q: string) {
    const hits = new Map<number, number>()
    if (!this.enabled || !q) return hits
    let vec = this.cache.get(q)
    if (!vec) {
      vec = await embed([q])
      if (this.cache.size > 256) this.cache.clear()
      this.cache.set(q, vec)
    }
    const { keys, distances } = this.index.search(vec, Math.min(this.index.size(), 80), 1)
    keys.forEach((k, i) => hits.set(Number(k), 1 - distances[i]))
    return hits
  }
}
