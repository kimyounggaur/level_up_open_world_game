"""Package the workshop geometry prepared by assemblies.ts and render.mjs."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import json
import struct

src = Path("../assemblies")
target = src.parent / "LevelUp_Learning_GLB_PNG.zip"
records = json.loads((src / "index.json").read_text(encoding="utf-8"))
assert len(records) == 25
assert {s["id"] for s in records} == {f"{kind}{i:03d}" for kind, count in [("T", 20), ("F", 5)] for i in range(1, count+1)}
guide = [
    "# 레벨업 음악이론 오픈월드 · 학습 장치 25종",
    "",
    "T는 정거장의 설치물 20개, F는 놀이 악기 5개입니다. 각 폴더의 GLB와 게임 시점·윗면 PNG를 함께 보세요. T009는 E4 물레방아의 학습 조립물입니다. 풍경의 수차와 건물은 월드 묶음 L004에서 확인하세요.",
    "",
    "게임의 실제 기하 생성 함수를 호출해 한 시점의 형태를 저장했습니다. 움직이는 부품은 예시 위치이며, 정답·한글 표기·누르기·음악 재생은 게임에서 처리합니다. 수평 중심을 원점으로 옮겼고 높이는 월드를 따릅니다. 단위는 m입니다. index.json의 originPx는 월드로 되돌릴 때 쓸 좌표입니다.",
    "",
    "각 2048×2048 RGBA 이미지는 같은 폴더의 GLB를 다시 연 뒤 투명 배경에서 렌더했습니다. 파일별 SHA-256은 checksums.txt에 있습니다.",
    "",
    "| ID | 장소 또는 놀이 | 이름 | 부품 수 |",
    "| --- | --- | --- | ---: |",
]
files = {"index.json": (src / "index.json").read_bytes()}
for entry in records:
    ident = entry["id"]
    assert entry["errors"] == 0
    name = entry["name"]
    guide.append(f"| {ident} | {entry['stationCode'] or entry['playId']} | {name} | {entry['parts']} |")
    data = (src / entry["file"]).read_bytes()
    info = (src / "views" / (ident + ".json")).read_bytes()
    assert hashlib.sha256(data).hexdigest() == json.loads(info)["sha256"]
    files[f"{ident}/{ident}.glb"] = data
    files[f"{ident}/render.json"] = info
    for view in ("game", "top"):
        fn = f"{ident}_{view}.png"
        png = (src / "views" / fn).read_bytes()
        assert struct.unpack(">IIBB", png[16:26]) == (2048, 2048, 8, 6)
        files[f"{ident}/{fn}"] = png
files["README_KO.md"] = ("\n".join(guide) + "\n").encode()
files["checksums.txt"] = "".join(f"{hashlib.sha256(b).hexdigest()}  {k}\n" for k,b in files.items()).encode()
with ZipFile(target, "w", ZIP_DEFLATED) as z:
    for path, data in files.items():
        z.writestr(path, data)
with ZipFile(target) as z:
    assert z.testzip() is None
print(target, target.stat().st_size, sum(e["parts"] for e in records), "parts")
