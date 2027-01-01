# A-0–A-11 · 레벨업 월드 3D 제작과 검증

시작 안내는 [START_KO.md](../START_KO.md)를 참조합니다. 학습과 저장은 기존 앱에서 계속 처리합니다. Three.js가 읽는 좌표는 Phaser 월드 32px당 1m이며 오른쪽으로 +X, 화면 아래로 +Z, 위로 +Y입니다. 거울상이나 카메라 차이로 채점이 바뀌지 않도록 입력 좌표와 정답 판정은 기존 경로에 남겨 두었습니다.

## 런타임

| 계층 | 책임 | 확인할 위치 |
| --- | --- | --- |
| 화면 모드 | 기본 그림, 입체 삽화, 실시간 3D, 열기 실패 시 복구 | `src/app/world-host.ts`, `src/app/remaster3d/Menu.tsx` |
| 3D 장면 | Phaser의 카메라와 타일을 참조해 직교 투영하고 학습 중 위에서 내려다보기 | `scene.ts`, `src/world/WorldScene.ts` |
| 실행용 모델 | 압축 해제, 로더 캐시, 먼 거리 모델, 해제 | `models.ts`, `catalog.json`, `places.ts` |
| 인물 | 걷기와 대화, 잔치의 무대 배치, 연주 클립 | `actors.ts`, `baked.ts`, `walk.json` |
| 학습 장치 | 기존 설치물, 초안, 시간, 발견 상태에 맞추어 보이는 부품 구성 | `learning.ts` 및 `learn*.ts` |
| 감상 | 조작 가능한 독립 전시실, 카메라와 애니메이션 선택 | `gallery.ts`, `studio.css` |

경로가 짧게 적힌 파일은 `src/app/remaster3d/` 아래에 있습니다. 실시간 모드는 로딩이 끝난 뒤 해당 Phaser 그림의 카메라 필터를 바꾸고 선택 표시를 위에 남깁니다. 맵 변경 또는 GPU 문제로 3D를 닫을 때는 필터와 배경을 복구합니다. 늦게 끝난 이전 로딩은 현재 모드에 반영하지 않습니다. 잔치와 주민 대화가 열릴 때 이동 입력은 잠그고 인물 동작은 갱신합니다. 소리는 기존 재생기가 맡습니다.

## 빌드와 회귀 검사

Node.js 22.x, npm, Chromium 계열 브라우저를 준비합니다. 아래 셸 예시는 저장소 루트에서 실행합니다. `CHROME_PATH`는 실행 가능한 브라우저 파일의 절대 주소입니다. 프로그램을 실행할 때만 필요한 경로이며 ZIP에는 외부 브라우저와 node_modules가 들어 있지 않습니다.

```sh
npm ci
npm run verify
npm run build
node tools/remaster3d/preview.mjs
```

서버를 종료한 뒤 검사를 실행합니다. 문서에 스크린샷을 저장하는 기존 검사도 있어 작업 트리와 결과물을 구분해 검토합니다.

```sh
export CHROME_PATH=/path/to/chromium
export FLOW_HOSTED=1
REMASTER_SHOTS=../proof/review npm run test:flow -- tests/flow/remaster3d.flow.ts
FLOW_VISUAL=live npm run test:flow -- tests/flow/phase6.flow.ts -t Q19
npm run test:flow -- tests/flow/perf.flow.ts -t '처음 열어|그림 메모리 합계'
npm run test:flow -- tests/flow/a11y5.flow.ts -t '글자 대비'
npm run check:copy
npm run check:lock
npm run check:notices
npm run check:release
```

`check:release`는 정식 공개 차단 사유가 있으면 실패를 반환합니다. 내용을 임의로 승인하지 않습니다. 전체 브라우저 회귀 명령은 `FLOW_HOSTED=1 BARS_ALL=1 npm run test:flow`입니다. `FLOW_VISUAL=live` 또는 `FLOW_VISUAL=baked` 옵션은 phase6의 시작 화면을 바꿉니다. 이 옵션을 쓰지 않으면 기본 그림입니다.

## 원본과 파생 파일을 다시 만들 때

게임만 실행할 때는 이 과정이 필요 없습니다. 별도 작업 복사본과 비어 있는 출력 디렉터리를 사용합니다. 생성 도구는 같은 이름의 출력 파일을 교체합니다. Blender 4.3.2, Python 3.11 이상, Chromium을 사용했고 의존성 버전은 `package-lock.json`에 있습니다. 장치와 렌더러에 따라 픽셀 단위로 결과가 달라질 수 있습니다.

1. 게임 폴더와 나란히 `references`를 만들고 원화 ZIP 두 개를 둡니다. 파일은 `LevelUp_Character_Sheets_20261118.zip`과 `LevelUp_Frottage_Remaster_v1_20261118.zip`입니다. `catalog.py`는 원화의 크기와 해시, 정거장, 과제, 슬롯을 확인합니다.
2. `docs/design/`의 설계서는 전달 ZIP에 포함됩니다. 기존 대장을 사용할 때는 원화 재대조를 생략할 수 있습니다. 재질 원본 PNG와 Surfaces_UI를 다시 만들려면 원화 ZIP이 필요합니다.
3. 아래 명령들은 이 프로젝트의 모델 생성과 검수 순서입니다. Blender가 실행 경로에 있어야 합니다. `studio.py`는 내보낸 모형과 이미지의 일치 여부를 확인하고 편집본에 검토용 카메라와 조명을 더합니다.

```sh
python3 tools/remaster3d/catalog.py docs/design/LevelUp_3D_Remaster_GLB_PNG_A0-A11_Design_KO_v1.0.md ../references ../materials
node tools/remaster3d/materials.mjs
blender -b --factory-startup -t 2 --python-exit-code 1 -P tools/remaster3d/characters.py -- ../masters
blender -b --factory-startup -t 2 --python-exit-code 1 -P tools/remaster3d/architecture.py -- ../masters
node tools/remaster3d/render.mjs
blender -b -t 2 --python-exit-code 1 -P tools/remaster3d/studio.py -- ../masters ../renders
node tools/remaster3d/pack.mjs
node tools/remaster3d/atlas.mjs
node tools/remaster3d/proof.mjs
npx --no-install vite-node tools/remaster3d/placement-index.ts
python3 tools/remaster3d/archive.py
npx --no-install vite-node tools/remaster3d/assemblies.ts
node tools/remaster3d/render.mjs --assemblies
python3 tools/remaster3d/archive-learning.py
npm run verify
npm run build
```

- `masters`와 `mobile`에 각각 편집본·마스터와 이동용·원경용 GLB가 들어갑니다. `renders`에는 동일 GLB의 시점별 PNG, 클립 이름, 크기가 기록됩니다. 재질을 수정했다면 먼저 해당 모델 ID의 이전 렌더 기록과 이미지를 새 작업 폴더에서 제외하고 다시 만듭니다.
- `proof/manifest.json`은 32개 원형의 규격과 해시를, `proof/placements.json`은 배치와 E4 기준점을 담습니다. `assemblies/index.json`은 게임의 학습 조립물 25종을 찾는 표입니다.
- 설계서의 EDU 번호는 부품군입니다. 정거장별로 합친 견본 T001–T020과 번호가 다릅니다. 예를 들어 EDU07은 T009(E4)에 들어갑니다. 건축물 L004와 학습 장치 T009가 같은 학습 상태를 두 번 재생하지 않도록 구분합니다.
- 이동용 웹 파일은 `.glb.gz`를 그대로 내려보내고 브라우저에서 풉니다. 별도 서버에 올릴 때는 이 파일을 재압축하거나 자동으로 풀지 않게 하고, 주소의 대소문자와 MIME 매핑을 확인합니다. 내장 미리보기는 로컬 주소에만 연결됩니다.

## 회귀 발생 시

3D 모델 한 개 또는 재질을 지연시키고 원화로 돌아오는지, 진행 중 초안과 선택 칸이 남는지 확인합니다. 동일 조건으로 이전 빌드와 비교할 때는 새 브라우저 프로필을 사용합니다. 기본 그림으로 복귀하면 현재 진행을 이어갈 수 있습니다. 코드 되돌리기가 필요하면 기존 빌드를 별도 위치에서 실행해 저장 내용의 호환성을 확인합니다. 진행 기록 초기화는 복구 절차에 포함되지 않습니다.
