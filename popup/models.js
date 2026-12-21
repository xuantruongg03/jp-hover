import { MODELS, installed, importModel, removeModel } from '../offscreen/local_models.js';

const select = document.querySelector('#model');
const input = document.querySelector('#files');
const status = document.querySelector('#status');
const remove = document.querySelector('#remove');
for (const [id, entry] of Object.entries(MODELS)) select.add(new Option(entry.name, id));
const initial = location.hash.slice(1);
if (Object.hasOwn(MODELS, initial)) select.value = initial;

async function update(task) {
  const id = select.value;
  const { archive, files } = MODELS[id];
  document.querySelector('#download').href =
    'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + archive + '.tar.bz2';
  document.querySelector('#names').textContent = Object.keys(files).join(' · ');
  input.disabled = select.disabled = remove.disabled = true;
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
    input.disabled = select.disabled = remove.disabled = false;
  }
}
select.onchange = () => update();
input.onchange = () => update(id => importModel(id, input.files));
remove.onclick = () => {
  if (confirm('Xóa gói nghe này khỏi bộ nhớ đệm?')) update(removeModel);
};
update();
