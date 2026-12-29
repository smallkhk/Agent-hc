"""One bounded camera observation. No frame or OCR transcript is written."""
import json, sys, re
from dataclasses import asdict
from pathlib import Path
from workflow import CheckRun, STEPS, LOCAL_ONLY


def inspect(key):
    import cv2, numpy as np, onnxruntime as ort
    from rapidocr_onnxruntime import RapidOCR
    from pages import hint
    cv2.setNumThreads(1)
    img = np.frombuffer(sys.stdin.buffer.read(), np.uint8).reshape(240, 500)
    if cv2.Laplacian(img, cv2.CV_64F).var() < 20:
        return {}
    rows, _ = RapidOCR(intra_op_num_threads=1, inter_op_num_threads=1)(img)
    text = ' '.join(r[1] for r in rows or [] if r[2] >= .7).lower()
    model = ort.InferenceSession(str(Path(__file__).with_name('pages.onnx')))
    if hint(model, text) != key:
        return {}
    fields = {'page': key}
    for label, pattern in {
        'game': r'call of duty|\bcodm?\b', 'publisher': 'activision',
        'day': r'\bday\b', 'today': 'today', 'yesterday': 'yesterday',
        'foreground': 'foreground|screen active', 'background': 'background activity',
        'profile': 'configuration profile', 'signed': 'signed by',
        'previous': 'previous tests', 'testflight': 'testflight',
        'open': r'\bopen\b', 'get': r'\bget\b', 'br': 'battle royale',
        'mp': 'multiplayer', 'survival': 'time survived', 'config': r'\b(config|esp)\b'
    }.items():
        if re.search(pattern, text):
            fields[label] = True
    if key in ('usage','battery','history'):
        match = re.search(r'\b(\d{1,3})\s*(min|minutes|m)\b', text)
        if match:
            fields['minutes_visible'] = int(match[1])
    return fields


def act(run, action):
    if action == 'consent':
        run.grant_consent()
    i = run.current if run.status == 'retry' else run.current + 1
    if action in ('skip','frame','unavailable','match','mismatch'):
        key = STEPS[i][0]
        if i == 12:
            raise ValueError()
        if action == 'skip':
            run.begin(i, False)
        elif key in LOCAL_ONLY:
            if action not in ('match','mismatch','unavailable'):
                raise ValueError()
            run.begin(i, True)
            run.finish('incomplete' if action == 'unavailable' else 'needs_review',
                       {'comparison': action}, 'low')
        else:
            if action != 'frame':
                raise ValueError()
            run.begin(i, True)
            fields = inspect(key)
            required = {'usage': [('today','yesterday'),('game',),('minutes_visible',)],
                        'battery': [('today','yesterday'),('foreground','background')],
                        'history': [('br','mp'),('survival','minutes_visible')],
                        'store': [('publisher',),('open',)], 'files': [('game','config')],
                        'home': [('game','testflight')], 'flight': [('previous','get','open')],
                        'apps': [('game','testflight')], 'shortcuts': [('game','config')]}
            ok = fields and all(any(k in fields for k in group) for group in required.get(key, []))
            run.finish('needs_review' if ok else 'retry', {'page': key} if fields else {},
                       'medium' if fields else 'low')
            run.steps[-1]['observation'] = fields
    elif action == 'submit' and i == 12:
        run.begin(i, True)
        run.finish('complete', {}, 'low')
        run.submit()
    elif action in ('reviewed','needs_followup'):
        run.review(action)
    elif action != 'consent':
        raise ValueError()
    i = run.current if run.status == 'retry' else run.current + 1
    return dict(run=asdict(run), index=i, prompt=STEPS[i][1] if i < 13 else '')


if __name__ == '__main__':
    data = json.loads(sys.stdin.buffer.readline())
    print(json.dumps(act(CheckRun(**data['run']), data['action'])))
