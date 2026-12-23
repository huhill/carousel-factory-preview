// 세트 보관함 화면: 지금 작업 저장 · 저장된 세트 열기/복제/이름 바꾸기/삭제 · 새 세트 시작

import { $, state } from './app-state.js?v=20261223101506';
import { cards } from './app-cards.js?v=20261223101506';
import { notify } from './app-ui.js?v=20261223101506';
import { savedLogo, useLogoData } from './app-logo.js?v=20261223101506';
import {
  currentSet, deleteSet, duplicateSet, exportSetFile, exportWorkFile, importSetFile, listSets, openSet, renameSet, saveSet, setOnWorkSaved, setSizes, startNewSet, storageUsage,
} from './app-storage.js?v=20261223101506';

/** 썸네일: 첫 장(썸네일 카드)을 작게 줄인 그림 */
function thumbnail() {
  const src = cards.get(state.cover.id)?.canvas;
  if (!src?.width) return '';
  const w = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round((src.height / src.width) * w);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

const defaultName = () => {
  const t = state.title.replace(/[=*_]/g, '').replace(/\s+/g, ' ').trim();
  const d = new Date();
  return t ? t.slice(0, 30) : `${d.getMonth() + 1}월 ${d.getDate()}일 세트`;
};

const fmtDate = (ms) => new Date(ms).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const fmtSize = (bytes) => { const mb = bytes / 1048576; return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)}MB`; };

/** 지금 작업을 .cardset 파일로 (ZIP 다운로드에 함께 넣음) */
export const currentSetFile = () => exportWorkFile({ name: defaultName(), thumb: thumbnail(), logo: savedLogo() });

let sets = [];

async function render() {
  sets = await listSets();
  const cur = sets.find((s) => s.id === currentSet());
  $('libraryCurrent').textContent = cur ? `지금 작업: “${cur.name}”` : '지금 작업: 아직 저장하지 않은 세트';
  $('librarySave').textContent = cur ? '덮어쓰기 저장' : '세트로 저장';
  $('librarySaveAs').hidden = !cur;
  const list = $('libraryList');
  list.replaceChildren(...sets.map((s) => {
    const li = document.createElement('li');
    li.className = `set-item${s.id === currentSet() ? ' current' : ''}`;
    li.innerHTML = `
      <img alt="" loading="lazy">
      <div class="set-info"><b></b><span></span></div>
      <div class="set-actions">
        <button type="button" class="ghost icon" data-act="open">열기</button>
        <button type="button" class="ghost icon" data-act="copy">복제</button>
        <button type="button" class="ghost icon" data-act="rename">이름</button>
        <button type="button" class="ghost icon" data-act="export">파일로</button>
        <button type="button" class="ghost icon danger-outline" data-act="delete">삭제</button>
      </div>`;
    if (s.thumb) li.querySelector('img').src = s.thumb;
    li.querySelector('b').textContent = s.name;
    li.querySelector('span').textContent = `${fmtDate(s.savedAt)} · ${s.count}장${s.id === currentSet() ? ' · 작업 중' : ''}`;
    li.querySelector('[data-act="open"]').addEventListener('click', async () => {
      if (!confirm(`“${s.name}” 세트를 엽니다. 지금 작업은 자동 보관본이 이 세트로 바뀌니, 남겨둘 작업이면 먼저 저장하세요. 열까요?`)) return;
      await openSet(s.id);
    });
    li.querySelector('[data-act="copy"]').addEventListener('click', async () => { await duplicateSet(s.id); render(); });
    li.querySelector('[data-act="rename"]').addEventListener('click', async () => {
      const name = prompt('새 이름', s.name)?.trim();
      if (name) { await renameSet(s.id, name); render(); }
    });
    li.querySelector('[data-act="export"]').addEventListener('click', (e) => exportOne(s, e.currentTarget));
    li.querySelector('[data-act="delete"]').addEventListener('click', async () => {
      if (!confirm(`“${s.name}” 세트를 삭제할까요? 되돌릴 수 없습니다.`)) return;
      await deleteSet(s.id);
      render();
    });
    return li;
  }));
  $('libraryEmpty').hidden = sets.length > 0;
  // 용량은 그림을 하나씩 확인하므로 목록을 먼저 보여 준 뒤 채움
  const items = [...list.children];
  const shown = sets;
  setSizes(shown).then((sizes) => shown.forEach((s, i) => {
    items[i].querySelector('span').textContent += ` · 약 ${fmtSize(sizes.get(s.id))}`;
  })).catch(() => {});
  const mb = await storageUsage();
  $('libraryUsage').textContent = mb == null ? '' : `이 브라우저에서 쓰는 저장 공간 약 ${mb < 10 ? mb.toFixed(1) : Math.round(mb)}MB`;
}

const safeName = (n) => n.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || '세트';

/** 세트 하나를 .cardset 파일로 내려받기 (그림·음성·로고 포함) */
async function exportOne(s, btn) {
  if (!window.JSZip) return notify('ZIP 라이브러리를 불러오지 못했습니다. 네트워크를 확인하세요.', 'error');
  btn.disabled = true;
  try {
    const blob = await exportSetFile(s.id, savedLogo());
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName(s.name)}.cardset`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`“${s.name}” 세트를 파일로 내보냈습니다. 다른 브라우저의 보관함에서 '파일 가져오기'로 여세요.`);
  } catch (e) {
    notify(`내보내지 못했습니다: ${e?.message || e}`, 'error');
  } finally {
    btn.disabled = false;
  }
}

/** .cardset 파일 → 보관함에 새 세트로 */
async function importFiles(files) {
  if (!window.JSZip) return notify('ZIP 라이브러리를 불러오지 못했습니다. 네트워크를 확인하세요.', 'error');
  for (const file of files) {
    try {
      const { set, logo } = await importSetFile(file);
      const mine = savedLogo();
      if (logo && logo !== mine && (!mine || confirm('이 세트 파일에 다른 로고가 들어 있어요. 보낸 로고로 바꿀까요?'))) await useLogoData(logo);
      notify(`“${set.name}” 세트를 가져왔습니다. 목록에서 '열기'로 여세요.`);
    } catch (e) {
      notify(`${file.name}: ${e?.message || e}`, 'error');
    }
  }
  await render();
}

async function save(asNew) {
  const cur = asNew ? null : currentSet();
  let name = null;
  if (!cur) {
    name = prompt('세트 이름', defaultName())?.trim();
    if (!name) return;
  }
  const btns = [$('librarySave'), $('librarySaveAs')];
  btns.forEach((b) => { b.disabled = true; });
  try {
    const set = await saveSet({ id: cur, name, thumb: thumbnail() });
    notify(`“${set.name}” 세트를 저장했습니다.`);
    await render();
  } catch (e) {
    notify(`저장하지 못했습니다: ${e?.message || e}`, 'error');
  } finally {
    btns.forEach((b) => { b.disabled = false; });
  }
}

export function initLibrary() {
  $('libraryOpen').addEventListener('click', async () => { await render(); $('libraryDialog').showModal(); });
  $('libraryClose').addEventListener('click', () => $('libraryDialog').close());
  $('librarySave').addEventListener('click', () => save(false));
  $('librarySaveAs').addEventListener('click', () => save(true));
  $('libraryImport').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) await importFiles(files);
  });
  $('libraryNew').addEventListener('click', async () => {
    if (!confirm('빈 새 세트로 시작합니다. 지금 작업은 저장하지 않았다면 사라집니다. 시작할까요?')) return;
    await startNewSet();
  });
  setOnWorkSaved(() => { if ($('libraryDialog').open) render(); });
}
