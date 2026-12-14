import { mkdir, rename, stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { createWriteStream } from 'node:fs'
const models = {
  'all-MiniLM-L6-v2': [
    'config.json',
    'tokenizer.json',
    'tokenizer_config.json',
    'onnx/model_quantized.onnx',
  ],
  'whisper-tiny.en': [
    'config.json',
    'generation_config.json',
    'tokenizer.json',
    'tokenizer_config.json',
    'preprocessor_config.json',
    'onnx/encoder_model_quantized.onnx',
    'onnx/decoder_model_merged_quantized.onnx',
  ],
}
for (const [name, files] of Object.entries(models)) {
  const dir = (process.env.BTO_MODEL_ROOT||'.local/models')+'/Xenova/' + name
  await mkdir(dir + '/onnx', { recursive: true })
  for (const file of files) {
    const target = dir + '/' + file
    if (await stat(target).catch(() => false)) continue
    const r = await fetch('https://huggingface.co/Xenova/' + name + '/resolve/main/' + file, {
      signal: AbortSignal.timeout(180000),
    })
    if (!r.ok) throw Error(file + ' ' + r.status)
    await pipeline(r.body, createWriteStream(target + '.part'))
    await rename(target + '.part', target)
    console.log(target, (await stat(target)).size)
  }
}
