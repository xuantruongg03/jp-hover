import { MODELS, installed, importModel, removeModel } from '../offscreen/local_models.js';

const select = document.querySelector('#model');
const input = document.querySelector('#files');
const status = document.querySelector('#status');
const install = document.querySelector('#install');
const remove = document.querySelector('#remove');
for (const [id, entry] of Object.entries(MODELS)) select.add(new Option(entry.name, id));
const initial = location.hash.slice(1);
if (Object.hasOwn(MODELS, initial)) select.value = initial;

async function update(task) {
  const id = select.value;
  const { archive, files, release } = MODELS[id];
  document.querySelector('#speech-download').hidden = Boolean(release);
  document.querySelector('#translation-download').hidden = !release;
  if (release) {
    document.querySelector('#links').replaceChildren(...Object.keys(files).map(name => {
      const link = document.createElement('a');
      link.href = release + name;
      link.textContent = name;
      link.style.display = 'block';
      link.rel = 'noreferrer';
      link.target = '_blank';
      return link;
    }));
  }
  if (archive) document.querySelector('#download').href =
    'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + archive + '.tar.bz2';
  document.querySelector('#names').textContent = Object.keys(files).join(' · ');
  install.disabled = input.disabled = select.disabled = remove.disabled = true;
  status.textContent = 'Đang kiểm tra…';
  try {
    if (task) await task(id);
    const ready = await installed(id);
    remove.hidden = !ready;
    status.textContent = ready ? 'Đã lưu gói trên máy.' : 'Chưa lưu gói này.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    input.value = '';
    install.disabled = input.disabled = select.disabled = remove.disabled = false;
  }
}
install.onclick = () => update(async id => {
  const { files, release } = MODELS[id];
  if (!release) return;
  const selected = [];
  for (const name of Object.keys(files)) {
    status.textContent = 'Đang tải tệp ' + (selected.length + 1) + '/6 · Giữ trang này mở';
    const response = await fetch(release + name, { credentials: 'omit', signal: AbortSignal.timeout(300000) });
    if (!response.ok) throw new Error('Không tải được ' + name + ' · HTTP ' + response.status);
    selected.push(new File([await response.blob()], name));
  }
  status.textContent = 'Đang kiểm tra và lưu gói dịch…';
  await importModel(id, selected);
});
select.onchange = () => update();
input.onchange = () => update(id => importModel(id, input.files));
remove.onclick = () => {
  if (confirm('Xóa gói này khỏi bộ nhớ đệm?')) update(removeModel);
};
update();
