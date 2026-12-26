// Available only to extension pages. Never accept an address from page content.
async function localCaptionRequest(action, body = {}, signal) {
  const audio = action === 'clean' || action === 'speech' || action === 'music';
  const mime = audio ? 'application/octet-stream' : 'application/json';
  const timeout = AbortSignal.timeout(action === 'health' ? 1800 : 8000);
  let response;
  try {
    response = await fetch('http://127.0.0.1:17863/' + action, {
      method: 'POST', redirect: 'error', cache: 'no-store', credentials: 'omit',
      headers: { 'Content-Type': mime, 'X-Zyno-Local': '1' },
      body: audio ? body : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw Error('Không kết nối được ZYNO Local. Hãy chạy backend/start.py trên máy.');
  }
  if (!response.ok) throw Error('ZYNO Local HTTP ' + response.status);
  if (action === 'clean') {
    const data = await response.arrayBuffer();
    if (data.byteLength !== body.byteLength) throw Error('Gói âm thanh đã lọc sai độ dài.');
    return new Int16Array(data);
  }
  const json = await response.json();
  if (action === 'health' && json?.api !== 1) throw Error('Phiên bản ZYNO Local không tương thích.');
  return json;
}
