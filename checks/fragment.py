"""Allow only isolated public UI labels. Never return OCR text or original pixels."""
import sys, json, base64, re
import numpy as np
import cv2
from rapidocr_onnxruntime import RapidOCR

labels = {3:['day','week'],4:['battery usage','screen active','background activity'],
          7:['open'],9:['battle royale','multiplayer'],10:['get','open']}
step = int(sys.argv[1])
img = np.frombuffer(sys.stdin.buffer.read(),np.uint8).reshape(240,500)
rows,_ = RapidOCR(intra_op_num_threads=1,inter_op_num_threads=1)(img)
if not rows or len(rows)!=1:
    sys.exit(1)
box,text,confidence = rows[0]
if confidence < .9 or text.strip().lower() not in labels[step]:
    sys.exit(1)
x,y,w,h = cv2.boundingRect(np.array(box,np.int32))
if min(x,y)<0 or w<24 or h<12 or x+w>500 or y+h>240:
    sys.exit(1)
patch = img[y:y+h,x:x+w]
_,patch = cv2.threshold(patch,0,255,cv2.THRESH_BINARY+cv2.THRESH_OTSU)
small = cv2.resize(patch,(16,16),interpolation=cv2.INTER_AREA)
print(json.dumps(dict(png=base64.b64encode(cv2.imencode('.png',patch)[1]).decode(),
                      hash=np.packbits(small>small.mean()).tobytes().hex())))
