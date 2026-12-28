# Recovered v5 baseline initialization

Derived solely from `worker/models/menu_classifier.onnx` at f775b815dd6b8fd7af5fed5d49cbcba8f0ebef8d. Copied the weights and biases of 62 convolutions and two linear layers in graph order. Batch normalization was folded into the convolutions at export. Original batch statistics and optimizer state are unavailable. Use the existing v5 labels and preprocessing in `worker/models/labels.json`.

Load from the repository root with PyTorch, torchvision and safetensors.

```python
from torch import nn
from torch.nn.utils.fusion import fuse_conv_bn_eval
from torchvision.models import mobilenet_v3_large
from safetensors.torch import load_file

model = mobilenet_v3_large(weights=None, num_classes=4).eval()
for block in list(model.modules()):
    if isinstance(block, nn.Sequential) and len(block) > 1 and isinstance(block[1], nn.BatchNorm2d):
        block[0] = fuse_conv_bn_eval(block[0], block[1])
        block[1] = nn.Identity()
model.load_state_dict(load_file("training/v5-recovered/init.safetensors"), strict=True)
model.requires_grad_(True)
```

After reload, maximum absolute logit difference versus ONNX Runtime was 6.62e-6 across eight synthetic inputs (zeros, ones and six standard normal tensors with torch seed 42, shape 1 × 3 × 224 × 448). A backward pass produced finite gradients for every parameter. No training, footage evaluation, performance improvement claim or deployment.

SHA-256 digests

- ONNX export `0b3200bee6b162936b59073861954fa1e98fd0547e8d5108efdd351f58154db4`
- SafeTensors initialization `283ac8bb6801eb248e24f3ea6a480c1d34dfc81cc071e795c5bd23e451015a5e`
