"""Index the supplied artwork, not the previews, and count unique logical placements."""
from pathlib import Path
import json, re, zipfile, hashlib, sys
def save(file, obj):
    Path(file).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n', encoding='utf8')
def content(name):
    return [json.loads(p.read_text()) for p in sorted(Path('content',name).glob('*.json'))]
def main(doc, references, out):
    out.mkdir(exist_ok=True,parents=True)
    originals = {}
    for id_,name,rel,w,h in re.findall(r'^\| ([A-Z]+[0-9]{3}) \| ([^|]+?) \| `([^`]+\.png)` \| (\d+)×(\d+) \|',doc.read_text(),re.M):
        stem='LevelUp_Character_Sheets_20261118' if id_[0]=='C' else 'LevelUp_Frottage_Remaster_v1_20261118'
        with zipfile.ZipFile(next(references.rglob(stem+'.zip'))) as z:
            data=z.read(stem+'/'+rel)
            sha=hashlib.sha256(data).hexdigest()
            assert sha in z.read(stem+'/asset_manifest.json').decode(),id_
            assert [int.from_bytes(data[i:i+4],'big') for i in (16,20)]==[int(w),int(h)]
        originals[id_]=dict(name=name,archive=stem+'.zip',path=rel,sha256=sha,size=[int(w),int(h)])
        if id_[0]=='M':(out/(id_+'.png')).write_bytes(data)
    assert len(originals)==45,len(originals)
    for n,name in enumerate(['우쿨렐레','손종','가로 플루트','탬버린','베이스','다섯 음판과 채','트라이앵글','북과 북채'],1):
        originals['I00'+str(n)]=dict(name=name,source='C00'+str(n))
    save('tools/remaster3d/originals.json',originals)
    st=[s for r in content('regions') for s in r['stations']]
    ins=content('installations')
    q=content('quests')
    spots=[s for r in content('discoveries') for s in r['items']]
    play=[s for r in content('discoveries') for s in r.get('playInstruments',[])]
    counts=[len(st),len(ins),sum(len(i['slots']) for i in ins),len(q),sum(len(i['variantIds']) for i in q),len(spots)+len(play),sum(len(s['pads']) for s in play)]
    assert counts==[23,20,272,31,62,59,24],counts
    save(out/'catalog.json',dict(stations=st,installations=ins,quests=[{k:v[k] for k in ('questId','variantIds','placements','availability')} for v in q],discoveries=spots,play=play))
    print(len(originals)-8,'originals + 8 instruments', counts)
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
