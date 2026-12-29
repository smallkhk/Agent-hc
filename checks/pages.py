"""Experimental page hint from local OCR. Never persist the input."""
import re
import numpy as np

anchors = {
    'home':'App Library|Search|Settings|App Store',
    'about':'About|Model Name|Serial Number|Model Number',
    'usage':'Screen Time|Day|Most Used|Show More',
    'battery':'Battery|Battery Usage|Screen Active|Background Activity',
    'profiles':'VPN|Device Management|Configuration Profile|Signed by',
    'apps':'Apps|Hidden Apps|Default Apps|Search',
    'store':'Call of Duty|Activision|Open|App Store',
    'basic':'Player Profile|Basic|UID|Level',
    'history':'History|Battle Royale|Multiplayer|Time Survived',
    'flight':'TestFlight|Previous Tests|Testing|Beta Apps',
    'shortcuts':'Shortcuts|All Shortcuts|Automation|Gallery',
    'files':'Files|On My iPad|Browse|Recently Deleted',
    'unknown':'Calendar|Weather|General|Display',
}
labels = list(anchors)
terms = list(dict.fromkeys('|'.join(anchors.values()).lower().split('|')))

def features(text):
    text = ' ' + re.sub('[^a-z]+',' ',text.lower()).strip() + ' '
    return np.array([float(' '+t+' ' in text) for t in terms], dtype=np.float32)

def hint(session,text):
    x = features(text)
    scores = session.run(None,{'anchors':x[None]})[0][0]
    i = int(scores.argmax())
    if x.sum()<2 or scores[i]<0.42 or scores[i]-np.sort(scores)[-2]<0.2:
        return 'unknown'
    # Reject generic search screens and Week views before exposing a hint.
    required = {"home": ("app library",), "usage": ("day",), "apps": ("hidden apps","default apps")}
    if labels[i] in required and not any(x[terms.index(t)] for t in required[labels[i]]):
        return "unknown"
    if labels[i]=="usage" and "week" in text.lower().split():
        return "unknown"  # both tabs visible requires separate selection checks
    return labels[i]
