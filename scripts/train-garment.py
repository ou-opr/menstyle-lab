"""Train the optional offline classifier from the four official Fashion-MNIST gzip files.
Usage: python scripts/train-garment.py <data-directory> <output.bin>  (PyTorch, NumPy)
"""
import sys
import gzip
import hashlib
from pathlib import Path
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

torch.manual_seed(42)
torch.set_num_threads(6)
root = Path(sys.argv[1])
checks = {
    'train-images': '8d4fb7e6c68d591d4c3dfef9ec88bf0d', 'train-labels': '25c81989df183df01b3e8a0aad5dffbe',
    't10k-images': 'bef4ecab320f06d8554ea6380940ec79', 't10k-labels': 'bb300cfdad3c16e7a12a480ee83cd310',
}


def data(key, skip):
    name = key + ('-idx3-ubyte.gz' if skip == 16 else '-idx1-ubyte.gz')
    blob = (root / name).read_bytes()
    if hashlib.md5(blob).hexdigest() != checks[key]:
        raise ValueError('Unexpected dataset file: ' + name)
    return torch.from_numpy(np.frombuffer(gzip.decompress(blob), np.uint8, offset=skip).copy())


def dataset(split):
    x = data(split + '-images', 16).view(-1, 1, 28, 28).float() / 255
    return x, data(split + '-labels', 8).long()


def augment(x):
    # Simulate both light and dark products after foreground extraction.
    n = len(x)
    mask = (x > 0.045).float()
    a = torch.rand(n, 1, 1, 1)
    y = torch.where(a < .45, x, torch.where(a < .7, mask - x * .7, mask * .82))
    y *= .74 + torch.rand(n, 1, 1, 1) * .34
    m = torch.eye(2, 3).expand(n, 2, 3).clone() + torch.randn(n, 2, 3) * .06
    m[:, 0, 0] *= torch.where(torch.rand(n) > .5, 1., -1.)
    return F.grid_sample(y, F.affine_grid(m, x.shape, align_corners=False), align_corners=False)


def block(i, o):
    return nn.Sequential(nn.Conv2d(i, o, 3, padding=1), nn.BatchNorm2d(o), nn.ReLU(), nn.MaxPool2d(2))


train, labels = dataset('train')
test, expected = dataset('t10k')
net = nn.Sequential(block(1, 12), block(12, 24), block(24, 32), nn.Flatten(), nn.Dropout(.16), nn.Linear(288, 10))
opt = torch.optim.AdamW(net.parameters(), lr=.004)
schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, 12)
for epoch in range(12):
    net.train()
    for ix in torch.randperm(len(labels)).split(256):
        opt.zero_grad()
        F.cross_entropy(net(augment(train[ix])), labels[ix]).backward()
        opt.step()
    schedule.step()
    net.eval()
    with torch.no_grad():
        pred = torch.cat([net(x).argmax(1) for x in test.split(256)])
        print(epoch + 1, 'clean test accuracy:', (pred == expected).float().mean().item(), flush=True)

# Little-endian float32 with batch normalization folded into each convolution.
with Path(sys.argv[2]).open('wb') as stream:
    for layer in [torch.nn.utils.fusion.fuse_conv_bn_eval(b[0], b[1]) for b in net[:3]] + [net[-1]]:
        for p in (layer.weight, layer.bias):
            stream.write(p.detach().numpy().astype('<f4').tobytes())
