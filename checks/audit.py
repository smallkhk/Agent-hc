from pages import hint
from reviewer import Budget
import onnxruntime as ort
from pathlib import Path

s = ort.InferenceSession(str(Path(__file__).with_name('pages.onnx')))
for target, text in [
    ('about','About Model Name Serial No'),
    ('usage','Screen Time Daily Average Today'),
    ('battery','Battery Last 24 Hours Screen On'),
    ('history','History Multiplayer Ranked'),
    ('unknown','App Store Search Today'),
    ('unknown','Settings Search General'),
    ('unknown','VPN About'),
    ('unknown','Apps Search'),
    ('unknown','Screen Time Week Most Used'),
    ('unknown','Weather Maps Photos'),
]:
    print(target, hint(s,text))

b = Budget()
flags = dict(enabled=True,active=True,consent=True,anonymous=True,ambiguous=True,
             verified_free_only=True,quota=True)
for k in flags:
    assert not b.reserve(3,'a',0,**{**flags,k:False})
for i in (1,2,5,6,8,11,12,13):
    assert not b.reserve(i,'a',0,**flags)
assert b.reserve(3,'a',0,**flags)
assert not b.reserve(3,'a',30,**flags)
assert not b.reserve(3,'b',5,**flags)
assert b.reserve(4,'b',30,**flags)
assert b.reserve(7,'c',60,**flags)
assert not b.reserve(9,'d',90,**flags)
assert b.parse(3,dict(evidence='unreadable',uncertain=False,review_needed=False))['uncertain']
assert b.parse(3,{'ban': True})['review_needed'] and b.stopped
