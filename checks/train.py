from pages import anchors, labels, features, hint, np
from pathlib import Path
import random
import onnx
from onnx import helper as h, numpy_helper, TensorProto
import onnxruntime as ort

rng = random.Random(71)
X,Y = [],[]
for i, values in enumerate(anchors.values()):
    for _ in range(100):
        words = values.split('|')
        text = ' '.join(rng.sample(words,rng.randint(2,4)))
        X.append(features(text))
        Y.append(np.eye(len(labels))[i])
X = np.stack(X)
w = np.linalg.solve(X.T@X+2*np.eye(X.shape[1]), X.T@Y).astype('float32')
def tensor(name,n):
    return h.make_tensor_value_info(name,TensorProto.FLOAT,[None,n])
graph = h.make_graph([h.make_node('MatMul',['anchors','W'],['scores'])],
    'page_hint_v1',[tensor('anchors',len(w))],[tensor('scores',len(labels))],
    [numpy_helper.from_array(w,'W')])
model = h.make_model(graph,opset_imports=[h.make_opsetid('',13)],ir_version=8)
onnx.checker.check_model(model)
path = Path(__file__).with_name('pages.onnx')
onnx.save(model,path)
s = ort.InferenceSession(str(path))
print(len(X), 'training rows', path.stat().st_size,'bytes')
print('unknown probes', [hint(s,t) for t in ('','Settings','History Files','Camera Photos','Day Week')])
