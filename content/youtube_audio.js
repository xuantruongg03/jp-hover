// YouTube uses a MediaSource blob URL. That URL cannot be fetched as a file.
// Keep a small window of the player's existing, unencrypted Opus packets in
// this page only. Nothing is decoded or passed to the extension until a scan.
(() => {
  if (!window.MediaSource || !window.SourceBuffer) return;
  const urls = new WeakMap();
  const create = URL.createObjectURL;
  URL.createObjectURL = function (source) {
    const url = create.apply(this, arguments);
    if (source instanceof MediaSource) urls.set(source, url);
    return url;
  };

  // WebM Cluster -> size (EBML VINT) -> Timestamp (milliseconds on YouTube).
  function clusterInfo(data) {
    if (data.length < 8) return;
    const size = Math.clz32(data[4]) - 23;
    const at = 4 + size;
    if (size > 8 || data[at] !== 0xe7) return;
    const bytes = data[at + 1] - 128;
    if (!(bytes >= 1 && bytes <= 6) || at + 2 + bytes > data.length) return;
    let time = 0;
    for (let i = 0; i < bytes; i++) time = time * 256 + data[at + 2 + i];
    let length = data[4] & (255 >> size);
    for (let i = 1; i < size; i++) length = length * 256 + data[4 + i];
    length += at;
    if (length <= at + 2 + bytes || length > 512 * 1024) return;
    return { time: time / 1000, length };
  }

  const add = MediaSource.prototype.addSourceBuffer;
  MediaSource.prototype.addSourceBuffer = function (mime) {
    const buffer = add.apply(this, arguments);
    const url = urls.get(this);
    if (!url || !/^audio\/webm\b.*opus/i.test(mime)) return buffer;
    let header, partial, total = 0;
    const packets = [];
    const append = buffer.appendBuffer;
    buffer.appendBuffer = function (input) {
      const result = append.apply(this, arguments);
      try {
        const bytes = new Uint8Array(input.buffer || input, input.byteOffset || 0, input.byteLength);
        if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
          packets.length = total = 0;
          partial = null;
          header = bytes.length <= 16384 ? bytes.slice() : null;
        } else if (header && bytes.length <= 512 * 1024) {
          // A WebM cluster often arrives across dozens of appendBuffer calls.
          // Publish only complete clusters, never a partially downloaded packet.
          if (bytes[0] === 31 && bytes[1] === 67 && bytes[2] === 182 && bytes[3] === 117) {
            const info = clusterInfo(bytes);
            partial = info && { start: info.time + this.timestampOffset, data: new Uint8Array(info.length), filled: 0 };
          }
          if (partial) {
            if (partial.filled + bytes.length > partial.data.length) {
              partial = null;
              return result;
            }
            partial.data.set(bytes, partial.filled);
            partial.filled += bytes.length;
            if (partial.filled === partial.data.length) {
              packets.push(partial);
              total += partial.data.length;
              partial = null;
              while (total > 2 * 1024 * 1024 || packets.length > 20) total -= packets.shift().data.length;
            }
          }
        }
      } catch (_) { /* Observation must never interrupt the player's append. */ }
      return result;
    };
    const read = event => {
      const video = event.target;
      if (!(video instanceof HTMLVideoElement) || video.currentSrc !== url || video.mediaKeys ||
          !header || !packets.length) return;
      const at = event.detail;
      if (!Number.isFinite(at) || at < 0) return;
      let packet;
      for (const item of packets) {
        if (item.start <= at + 0.05 && (!packet || item.start >= packet.start)) packet = item;
      }
      if (!packet) packet = packets[0];
      video.dispatchEvent(new CustomEvent('zyno:audio-packet', {
        detail: { start: packet.start, header: header.buffer, bytes: packet.data.buffer }
      }));
    };
    document.addEventListener('zyno:read-audio', read, true);
    this.addEventListener('sourceclose', () => {
      document.removeEventListener('zyno:read-audio', read, true);
      packets.length = total = 0;
      header = partial = null;
    }, { once: true });
    return buffer;
  };
})();
