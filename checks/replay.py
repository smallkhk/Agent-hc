"""Render synthetic labels only. Nothing is captured or sent."""
from pages import anchors, hint, np
from rapidocr_onnxruntime import RapidOCR
import cv2, onnxruntime as ort
from pathlib import Path
from collections import Counter

ocr = RapidOCR(intra_op_num_threads=1,inter_op_num_threads=1)
session = ort.InferenceSession(str(Path(__file__).with_name('pages.onnx')))
for scale in [1,0.38]:
    counts = Counter()
    for page,words in anchors.items():
        for dark in (False,True):
            img = np.full((240,500,3),245,np.uint8)
            for j,line in enumerate(words.split('|')):
                cv2.putText(img,line,(18,44+54*j),0,1,(22,22,22),2,cv2.LINE_AA)
            if dark:
                img = 255-img
            if scale<1:
                img = cv2.resize(img,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA)
                img = cv2.GaussianBlur(img,(3,3),0.8)
            result,_ = ocr(img)
            pred = hint(session,' '.join(r[1] for r in result or [] if r[2]>=.65))
            counts['correct' if pred==page else 'abstained' if pred=='unknown' else 'wrong']+=1
    print(scale,counts,flush=True)
