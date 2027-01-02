# ينزّل صور الشخصيات المعتمدة في chars-found.json مرة وحدة، ويحطها في مجلد chars بالموقع. ما يلمس مجلد covers أبدًا
import json,io,os,time,urllib.request,urllib.error
from PIL import Image
F=[o for o in json.load(open('tools/chars-found.json')) if (o.get('ok') or o['id']=='szayel') and o['id']!='law'];os.makedirs('chars',exist_ok=True)
def get(u,ref=None):
    h={'User-Agent':'burj10-tools (https://burj10.github.io)'}
    if ref:h['Referer']=ref
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=40);return r.status,r.headers.get('content-type'),r.read()
    except urllib.error.HTTPError as e:return e.code,e.headers.get('content-type'),b''
t=F[0]['img']
for n,ref in(('بدون مصدر',None),('من موقعنا','https://burj10.github.io/')):
    s,c,b=get(t,ref);print('فحص',n,s,c,len(b))
bad=[]
for o in F:
    p=f"chars/{o['id']}.webp"
    if os.path.exists(p):continue
    s,c,b=get(o['img'])
    if s!=200:bad.append((o['id'],s));print(o['id'],s);
    else:
        im=Image.open(io.BytesIO(b));im=im.convert('RGBA' if 'A' in im.getbands() or 'transparency' in im.info else 'RGB');im.save(p,'WEBP',quality=92,method=6)
    if len(bad)>=5:print('وقفنا: رافضين التنزيل');break
    time.sleep(.7)
print('محفوظ',len(os.listdir('chars')),'من',len(F),'ناقص',bad)
