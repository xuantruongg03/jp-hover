"""CPU translation using quantized M2M100 graphs. No runtime downloads."""
import json

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


class Translator:
    def __init__(self, directory, size, threads=2):
        prefix = 'm2m100_' + size + '-'
        self.label = 'CPU · M2M100 ' + size
        raw = json.loads((directory / (prefix + 'tokenizer.json')).read_text('utf-8'))
        # The export includes merges for symbols outside the final vocabulary.
        # Rust tokenizers requires valid operands even for unreachable merges.
        vocab = raw['model']['vocab']
        raw['model']['merges'] = [
            pair for pair in raw['model']['merges']
            if len(pair.split()) == 2 and all(s in vocab for s in pair.split())
            and pair.replace(' ', '') in vocab
        ]
        self.tokenizer = Tokenizer.from_str(json.dumps(raw, ensure_ascii=False))
        self.tokenizer.no_truncation()
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = threads
        opts.add_session_config_entry('session.intra_op.allow_spinning', '0')
        def load(graph):
            return ort.InferenceSession(str(directory / (prefix + graph + '_quantized.onnx')),
                                        opts, providers=['CPUExecutionProvider'])
        self.encoder = load('encoder_model')
        self.decoder = load('decoder_model_merged')
        self.past = {n.name: np.empty((1, n.shape[1], 0, n.shape[3]), np.float32)
                     for n in self.decoder.get_inputs() if n.name.startswith('past_key_values')}

    def translate(self, text, source='ja', target='vi'):
        tok = self.tokenizer
        ids = tok.encode(text, add_special_tokens=False).ids
        if not ids or len(ids) > 256:
            raise ValueError('invalid input length')
        src = tok.token_to_id('__' + source + '__')
        tgt = tok.token_to_id('__' + target + '__')
        eos = tok.token_to_id('</s>')
        encoded = np.array([[src, *ids, eos]], np.int64)
        mask = np.ones_like(encoded)
        hidden, = self.encoder.run(None, {'input_ids': encoded, 'attention_mask': mask})
        feeds = dict(self.past, encoder_attention_mask=mask, encoder_hidden_states=hidden)
        # Force the target token with the start token in a single decoder pass.
        next_ids = [eos, tgt]
        output = []
        for step in range(min(96, len(ids) * 5 + 12)):
            feeds['input_ids'] = np.array([next_ids], np.int64)
            feeds['use_cache_branch'] = np.array([step > 0], np.bool_)
            logits, *cache = self.decoder.run(None, feeds)
            token = int(np.argmax(logits[0, -1]))
            if token == eos:
                return tok.decode(output, skip_special_tokens=True).strip()
            output.append(token)
            if len(output) >= 9 and output[-3:] == output[-6:-3] == output[-9:-6]:
                return ''
            next_ids = [token]
            for key, value in zip(self.past, cache, strict=True):
                if step == 0 or '.decoder.' in key:
                    feeds[key] = value
        return ''  # No EOS. Do not expose truncated text as a full subtitle.
