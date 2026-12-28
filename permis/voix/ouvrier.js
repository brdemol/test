/* Reconnaissance vocale sur le téléphone, dans un fil séparé. Le son ne quitte jamais l'appareil. */
'use strict';
let R = null, flux = null, dernier = '';
importScripts('sherpa.js', 'sherpa-asr.js');
onmessage = async ({ data: d }) => {
  try {
    if (d.type === 'charger') {
      const c = await caches.open(d.cache), lire = async f => new Uint8Array(await (await c.match(new URL(f, location.href).href) || await fetch(f)).arrayBuffer());
      const M = { wasmBinary: await lire('sherpa.wasm'), print() {}, printErr() {} }; await Module(M);
      for (const f of ['encoder.onnx', 'decoder.onnx', 'joiner.onnx', 'tokens.txt']) M.FS.writeFile('/' + f, await lire(f));
      R = createOnlineRecognizer(M, { featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: '/encoder.onnx', decoder: '/decoder.onnx', joiner: '/joiner.onnx' }, tokens: '/tokens.txt', numThreads: 1, provider: 'cpu', debug: 0, modelType: '' }, decodingMethod: 'greedy_search', maxActivePaths: 4, enableEndpoint: 0 });
      for (const f of ['encoder.onnx', 'decoder.onnx', 'joiner.onnx']) try { M.FS.unlink('/' + f); } catch {}
      if (!R.handle) throw new Error('modèle illisible'); postMessage({ type: 'pret' });
    } else if (d.type === 'debut') { flux?.free(); flux = R.createStream(); dernier = ''; }
    else if (d.type === 'fin') { flux?.free(); flux = null; }
    else if (d.type === 'son' && flux) {
      flux.acceptWaveform(d.freq, d.son); while (R.isReady(flux)) R.decode(flux);
      const t = R.getResult(flux).text; if (t !== dernier) { dernier = t; postMessage({ type: 'texte', texte: t, tour: d.tour }); }
    }
  } catch (e) { postMessage({ type: 'erreur', message: String(e && e.message || e) }); }
};
