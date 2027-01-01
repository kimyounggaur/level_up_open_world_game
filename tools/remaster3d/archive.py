"""Run after proof.mjs and materials.mjs. Supply references in ../references."""
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import json,hashlib
root=Path('..')
def digest(data):return hashlib.sha256(data).hexdigest()
def add(z,source,target,sha=None):
    data=(root/source).read_bytes()
    if sha:assert sha==digest(data),target
    z.writestr(target,data)
def js(d):return json.dumps(d,ensure_ascii=False,indent=2)
art=json.loads(Path('tools/remaster3d/originals.json').read_text())
def deliver(name,ids):
    manifest=json.loads((root/'proof'/'manifest.json').read_text())
    data={k:v for k,v in manifest.items() if k[0] in ids}
    assert len(data)==16
    filename=root/('LevelUp_'+name+'_GLB_PNG.zip')
    notes=['# 레벨업 음악이론 오픈월드 · 모형 자료실','','각 폴더에서 같은 번호의 파일을 함께 사용합니다. 대표 컷은 4,096×4,096px, 나머지 여섯 시점은 2,048×2,048px 투명 PNG입니다. 촬영한 원본은 master GLB입니다.','',
           '- **편집**은 Blender 4.3에서 .blend를 엽니다. Studio 컬렉션은 검수용 카메라와 조명입니다. 모형을 다시 내보낼 때 제외하세요.',
           '- **확대 관찰**은 _master.glb, 이동용은 _mobile.glb, 원경 후보는 _far.glb입니다. 가동축과 외곽선을 지키기 위해 일부 고정 부품은 같은 정점 수를 유지합니다.',
           '- **좌표**는 GLB 기준 위 +Y, 앞 +Z, 단위 m입니다. Blender 편집본은 +Z가 위입니다. 셀 선택·판정·음향은 게임 코드에 있습니다.',
           '- **동작**은 캐릭터 GLB의 클립을 재생합니다. 인물에는 악기가 포함됩니다. I 계열은 단독 관찰용입니다.',
           '- **검수**는 manifest.json에서 해시, 삼각형 수, 경고, 투명 가장자리와 클립을 확인합니다. 경고가 있는 스킨의 부모는 리그입니다. 현장 교습용 운지 검수는 별도입니다.','','| ID | 대상 | 원본 삼각형 | 이동용 삼각형 |','|---|---|---:|---:|']
    with ZipFile(filename,'w',ZIP_DEFLATED,compresslevel=2) as z:
        for key,r in data.items():
            target=key+'/r001/'+key
            add(z,'masters/'+key+'.blend',target+'.blend',r['blend'])
            for level in ['master','mobile','far']:
                f=('masters/'+key if level=='master' else 'mobile/'+key+'_'+level)+'.glb'
                add(z,f,target+'_'+level+'.glb',r[level]['sha256'])
            for img in r['images'].values():
                add(z,'renders/'+img['file'],key+'/r001/renders/'+img['file'],img['sha256'])
            notes.append('| %s | %s | %s | %s |'%(key,r['name'],r['master']['triangles'],r['mobile']['triangles']))
        if 'C' in ids:
            add(z,'renders/walk.png','movement/walk.png')
            add(z,Path.cwd()/'src/app/remaster3d/walk.json','movement/frame-keys.json')
        z.writestr('manifest.json',js(data))
        z.writestr('sources.json',js({k:art[k] for k in data}))
        z.writestr('README_KO.md','\n'.join(notes)+'\n')
    with ZipFile(filename) as z:assert not z.testzip()
    print(filename,filename.stat().st_size,flush=True)

def surfaces():
    filename=root/'LevelUp_Surfaces_UI.zip'
    notes=['# 환경과 화면 그림','','6개 배경과 화면 요소 8종, 월드 콘셉트 1장, 재질 원화 6장을 출처 그대로 보존했습니다. 각 재질에는 반복용 2,048px 정사각 지도 3장이 추가됩니다.','','색은 sRGB, 나머지는 비색상 데이터로 읽습니다. 노멀은 접선 공간 +Y이며 ORM은 R 가림, G 거칠기, B 금속성입니다. 재질 높이는 원화 명도에서 유도했습니다. 실측 스캔값은 아닙니다. 모바일 게임에서는 예산에 맞게 원화 파생 표면과 정점색을 활용합니다.','','| ID | 용도 |','|---|---|']
    files={}
    with ZipFile(filename,'w',ZIP_DEFLATED,compresslevel=2) as z:
        for key,row in art.items():
            if not key.startswith(('BG','M','U','ART')):continue
            notes.append('| '+key+' | '+row['name']+' |')
            archive=row['archive']
            with ZipFile(next((root/'references').rglob(archive))) as ref:
                data=ref.read(archive[:-4]+'/'+row['path'])
                assert digest(data)==row['sha256']
                f=key+'/'+Path(row['path']).name
                z.writestr(f,data)
                files[f]=row['sha256']
            if key[0]=='M':
                for suffix in ['baseColor','normal','occlusionRoughnessMetallic']:
                    name=key+'_'+suffix+'.png'
                    b=(root/'materials'/name).read_bytes()
                    files[key+'/'+name]=digest(b)
                    z.writestr(key+'/'+name,b)
        assert len(files)==39
        z.writestr('SHA256.json',js(files))
        z.writestr('README_KO.md','\n'.join(notes)+'\n')
    with ZipFile(filename) as z:assert not z.testzip()
    print(filename,filename.stat().st_size,flush=True)
if __name__=='__main__':
    deliver('Musicians','CI')
    deliver('World','BLP')
    surfaces()
