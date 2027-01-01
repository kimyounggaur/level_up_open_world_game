import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '../../ui/common/hooks';
import type { VisualMode, WorldHost } from '../world-host';
import catalog from './catalog.json';
import type { createGallery } from './gallery';
import './studio.css';

const modes = [
  ['classic', '기본 그림', '원래 삽화'],
  ['baked', '입체 삽화', '가벼운 2D'],
  ['live', '실시간 3D', '입체로 탐험'],
] as const;
type Key = keyof typeof catalog;

function Viewer({ reduce }: { reduce: boolean }) {
  const [id, setId] = useState<Key>('C001');
  const [error, setError] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<ReturnType<typeof createGallery> | null>(null);
  useEffect(() => {
    let active = true;
    setError(false);
    const fail = () => {
      if (active) setError(true);
    };
    void import('./gallery')
      .then(({ createGallery }) => {
        if (active && container.current) viewer.current = createGallery(container.current, id, reduce, fail);
      })
      .catch(fail);
    return () => {
      active = false;
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, [id, reduce]);
  return (
    <div class="studio-view">
      <div class="studio-stage">
        <div class="studio-orbit" ref={container} />
        <img src={catalog[id].preview} alt={catalog[id].name} />
      </div>
      <div class="studio-info">
        <label>
          모형 선택
          <select value={id} onChange={(e) => setId(e.currentTarget.value as Key)}>
            {['C', 'I', 'B', 'L', 'P'].map((code, i) => (
              <optgroup key={code} label={['인물', '악기', '건물', '상징물', '소품'][i]}>
                {Object.entries(catalog)
                  .filter(([k]) => k.startsWith(code))
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {k} · {v.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <p aria-live="polite">{error ? '모형을 열지 못해 대표 그림을 보여 줍니다.' : '손가락으로 돌리거나 두 손가락으로 확대하세요.'}</p>
        {!error && (
          <div class="studio-tools">
            <button onClick={() => viewer.current?.reset()}>처음 시점</button>
            {id[0] === 'C' &&
              [
                ['walk', '걷기'],
                ['strike', '연주'],
                ['idle', '쉬기'],
              ].map(([clip, label]) => (
                <button key={clip} onClick={() => viewer.current?.pose(clip)}>
                  {label}
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Studio({
  world,
  reduce,
  open,
  toggle,
}: {
  world: WorldHost;
  reduce: boolean;
  open: boolean;
  toggle: (on: boolean) => void;
}) {
  const state = useStore(world.graphics);
  const status = useStore(world.bridge.status);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open) node.showModal();
    else if (node.open) {
      node.close();
      trigger.current?.focus({ preventScroll: true });
      setView(false);
    }
    return () => {
      if (node.open && !node.isConnected) node.close();
    };
  }, [open]);
  useEffect(() => () => toggle(false), [toggle]);
  function choose(mode: VisualMode) {
    toggle(false);
    void world.present(mode);
  }
  if (!status.ready) return null;
  return (
    <>
      <div class="studio-launch">
        <button
          ref={trigger}
          class="hud-btn"
          data-world-mode={state.mode}
          aria-label="3D 화면과 모형 관찰"
          aria-haspopup="dialog"
          onClick={() => { toggle(true); void import("./scene").catch(() => undefined); }}
        >
          <svg
            width="23"
            height="23"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5" />
          </svg>
          {state.loading ? '···' : state.mode === 'baked' ? '2D' : '3D'}
        </button>
        {state.message && (
          <span role="status" onClick={() => !state.loading && choose('classic')}>
            {state.message}
          </span>
        )}
      </div>
      <dialog
        class="studio"
        ref={dialog}
        aria-label="마을의 그림과 모형"
        onKeyDown={(e) => e.stopPropagation()}
        onCancel={(e) => {
          e.preventDefault();
          toggle(false);
        }}
      >
        <div class="studio-top">
          <h2>마을을 보는 방법</h2>
          <button onClick={() => toggle(false)}>닫기</button>
        </div>
        <div class="studio-modes">
          {modes.map(([mode, label, note]) => (
            <button key={mode} data-mode={mode} aria-pressed={mode === state.mode} onClick={() => choose(mode)}>
              {label}
              <small>{note}</small>
            </button>
          ))}
        </div>
        <button class="studio-expand" aria-expanded={view} onClick={() => setView(!view)}>
          모형 32종 돌려 보기 <span aria-hidden="true">{view ? '−' : '＋'}</span>
        </button>
        {view && <Viewer reduce={reduce} />}
        {!view && <p>화면을 바꿔도 현재 위치와 학습 기록이 이어집니다. 3D가 열리지 않으면 기본 그림으로 돌아옵니다.</p>}
      </dialog>
    </>
  );
}
