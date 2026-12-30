import json,sys,collections,onnxruntime as ort,numpy as np
from pathlib import Path
root=Path(sys.argv[1])
samples=[json.loads(x) for x in open(root/'features.jsonl')]
model=ort.InferenceSession('web/landmarks.onnx')
scores=model.run(None,{'features':np.array([x['features'] for x in samples],np.float32)})[0]
stats=collections.defaultdict(collections.Counter)
for sample,score in zip(samples,scores):
    top=sorted([(float(s),k) for s,k,g in zip(score,sample['keys'],sample['gate']) if g and s>=1.95],reverse=True)
    pred='unknown' if not top or len(top)>1 and top[0][0]-top[1][0]<.5 else top[0][1]
    label=sample['label']
    sample['prediction']=pred
    for version,p in [('base',sample['old']),('stage',pred)]:
        status='abstain' if p=='unknown' else 'correct' if p==label else 'wrong'
        stats[label][version+'_'+status]+=1
        stats['total'][version+'_'+status]+=1
    if sample['selected']:print('selector',sample['selected'],sample['tab'])
    if pred!=label:print(label,pred)
print(stats['total'])
json.dump(dict(stats),open(root/'metrics.json','w'),indent=2)
json.dump([{k:v for k,v in x.items() if k not in ('gate','features','keys')} for x in samples],open(root/'predictions.json','w'),indent=2)
