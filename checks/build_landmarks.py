"""Build deterministic landmark scorer, or fit offline from grouped redacted feature rows."""
import json,subprocess,sys
import numpy as np
import onnx
from onnx import helper as h, numpy_helper,TensorProto
from pathlib import Path
spec=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""import {pages,weights} from './web/landmarks.js';console.log(JSON.stringify([pages.map(p=>p[0]),weights()]))"""]))
labels,weights=spec
W=np.array(weights,np.float32)
# Warm-start the new classifier with the original learned anchor projections.
from pages import terms,labels as old_labels
baseline=onnx.load('checks/pages.onnx')
prior=numpy_helper.to_array(baseline.graph.initializer[0])
assert prior.shape==(len(terms),len(old_labels))
legacy=np.zeros((len(terms),len(labels)),np.float32)
for j,key in enumerate(old_labels):
    if key in labels:legacy[:,labels.index(key)]=prior[:,j]*.35
W=np.vstack([W,legacy])
Path('web/anchors.js').write_text('export default '+json.dumps(terms)+';\n')
if len(sys.argv)>1:
    records=[json.loads(line) for line in open(sys.argv[1])]
    groups={}
    for r in records:
        if not (r['consent'] is True and r['redacted'] is True and r['session']):
            raise ValueError('Unapproved sample')
        if groups.setdefault(r['session'],r['split'])!=r['split']:
            raise ValueError('Recording crosses split')
    train=[r for r in records if r['split']=='train']
    if not train:raise ValueError('No approved training sessions')
    if not any(r['split']=='test' and r['source']=='second_camera' for r in records):raise ValueError('Missing held-out camera session')
    if any(r['source']!='second_camera' for r in train):raise ValueError('Camera training requires a real capture')
    if set(labels)-set(r['label'] for r in train):raise ValueError('Missing page families')
    X=np.array([r['features'] for r in train])
    Y=np.array([[float(k==r['label']) for k in labels] for r in train])
    W=np.linalg.solve(X.T@X+10*np.eye(W.shape[0]),X.T@(5*Y)+10*W).astype('float32')
def var(n,size):return h.make_tensor_value_info(n,TensorProto.FLOAT,[None,size])
graph=h.make_graph([h.make_node('MatMul',['features','W'],['scores'])],'landmarks',[var('features',W.shape[0])],[var('scores',W.shape[1])],[numpy_helper.from_array(W,'W')])
model=h.make_model(graph,opset_imports=[h.make_opsetid('',13)],ir_version=8)
onnx.checker.check_model(model)
onnx.save(model,'checks/candidate.onnx' if len(sys.argv)>1 else 'web/landmarks.onnx')
