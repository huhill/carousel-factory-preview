import { loadSavedLogo } from './app-logo.js?v=20261223101506';
import { initStorage } from './app-storage.js?v=20261223101506';
import { initLibrary } from './app-library.js?v=20261223101506';
import { initAuto } from './app-auto.js?v=20261223101506';
import { initHistory } from './app-history.js?v=20261223101506';
import { loadDraft } from './app-state.js?v=20261223101506';
import { initEditor } from './app-settings.js?v=20261223101506';
import { initReels } from './app-reels.js?v=20261223101506';
import { initRough } from './rough.js?v=20261223101506';
import { prepareFonts, renderNow } from './app-cards.js?v=20261223101506';

/** 연락처: 스팸 수집 봇이 바로 긁지 못하게 주소를 여기서 조립 */
function showContact() {
  const a = document.getElementById('contactMail');
  if (!a) return;
  const mail = `${a.dataset.u}@${a.dataset.d}`;
  a.textContent = mail;
  a.href = `mailto:${mail}`;
}

async function main() {
  showContact();
  loadDraft();
  initEditor();
  initReels();
  initRough();
  await loadSavedLogo();
  await initStorage();
  initLibrary();
  initHistory();
  await prepareFonts();
  renderNow();
  initAuto();
}

main();
