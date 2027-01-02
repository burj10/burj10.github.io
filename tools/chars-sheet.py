# لوحة شخصيات الأنمي للمراجعة، مع مقاس كل صورة
import json,io,urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image,ImageDraw,ImageFont
P='tools/chars-found.json';F=json.load(open(P))
def get(o):
    try:
        im=Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(o['img'],headers={'User-Agent':'Mozilla/5.0'}),timeout=40).read()));o['w'],o['h']=im.size;return im.convert('RGB')
    except Exception as e:print(o['id'],e);return Image.new('RGB',(230,345),'red')
with ThreadPoolExecutor(6) as x:I=list(x.map(get,F))
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',13);C=10
for n in range(0,len(F),60):
    G=F[n:n+60];S=Image.new('RGB',(C*166,-(-len(G)//C)*262),'white');d=ImageDraw.Draw(S)
    for i,(o,im) in enumerate(zip(G,I[n:n+60])):
        x,y=i%C*166,i//C*262;im.thumbnail((160,240));S.paste(im,(x+3,y+20));d.text((x+4,y+3),f"{n+i+1} {o['id']} {o.get('w','?')}",fill='black',font=f)
    S.save(f'/tmp/sheets/c{n//60+1}.jpg',quality=90)
open(P,'w').write('[\n'+',\n'.join(json.dumps(o,ensure_ascii=False,separators=(',',':')) for o in F)+'\n]\n')
