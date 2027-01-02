# لوحة فيها كل البوسترات مصغّرة للمراجعة. تنحفظ في فرع review-posters مو في الموقع
import json,io,urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image,ImageDraw,ImageFont
F=[o for o in json.load(open('tools/found.json')) if o.get('poster')]
def get(o):
    try:return Image.open(io.BytesIO(urllib.request.urlopen('https://image.tmdb.org/t/p/w185'+o['poster'],timeout=40).read())).convert('RGB').resize((150,225))
    except Exception as e:print(o['id'],e);return Image.new('RGB',(150,225),'red')
with ThreadPoolExecutor(8) as x:I=list(x.map(get,F))
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',13)
for n in range(0,len(F),60):
    S=Image.new('RGB',(12*156,5*250),'white');d=ImageDraw.Draw(S)
    for i,(o,im) in enumerate(zip(F[n:n+60],I[n:n+60])):
        x,y=i%12*156,i//12*250;S.paste(im,(x+3,y+20));d.text((x+4,y+3),f"{n+i+1} {o['id']}"[:18],fill='black',font=f)
    S.save(f'/tmp/sheets/s{n//60+1}.jpg',quality=86)
# البدائل: كل عمل بسطر
import os
if os.path.exists('tools/alts.json'):
    A=json.load(open('tools/alts.json'));S=Image.new('RGB',(12*156,len(A)*250),'white');d=ImageDraw.Draw(S)
    for r,(k,ps) in enumerate(A.items()):
        for c,p in enumerate(ps):S.paste(get({'id':k,'poster':p}),(c*156+3,r*250+20));d.text((c*156+4,r*250+3),f'{k} {c}',fill='black',font=f)
    S.save('/tmp/sheets/alts.jpg',quality=88)
