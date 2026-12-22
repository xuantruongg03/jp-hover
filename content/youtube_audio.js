// YouTube uses a MediaSource blob URL. That URL cannot be fetched as a file.
// Keep a small window of the player's existing, unencrypted Opus and AAC packets in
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

  // Only inspect the timing boxes of single-track fragmented MP4 audio.
  // Bound sizes before allocating, and leave extended / unknown sizes alone.
  function box(data, type) {
    for (let pos = 0; pos + 8 <= data.byteLength;) {
      const size = data.getUint32(pos);
      if (size < 8 || pos + size > data.byteLength) return;
      if (data.getUint32(pos + 4) === type) {
        return new DataView(data.buffer, data.byteOffset + pos + 8, size - 8);
      }
      pos += size;
    }
  }

  function mp4Reader(publish, reset) {
    const head = new Uint8Array(8);
    let filled = 0, body, type, scale, moof, start;
    return (bytes, offset) => {
      while (bytes.length) {
        if (filled < 8) {
          const n = Math.min(8 - filled, bytes.length);
          head.set(bytes.subarray(0, n), filled);
          filled += n;
          bytes = bytes.subarray(n);
          if (filled < 8) break;
          const view = new DataView(head.buffer);
          const size = view.getUint32(0);
          if (size < 8 || size > 512 * 1024) { filled = 0; moof = null; return; }
          type = view.getUint32(4);
          body = new Uint8Array(size);
          body.set(head);
        }
        const n = Math.min(body.length - filled, bytes.length);
        body.set(bytes.subarray(0, n), filled);
        bytes = bytes.subarray(n);
        filled += n;
        if (filled < body.length) break;
        filled = 0;
        const payload = new DataView(body.buffer, 8);
        if (type === 0x66747970) { // ftyp
          scale = moof = null;
          reset(body);
        } else if (type === 0x6d6f6f76) { // moov / trak / mdia / mdhd
          scale = moof = null;
          if (!reset(body, true)) continue;
          const track = box(payload, 0x7472616b);
          const media = track && box(track, 0x6d646961);
          const mdhd = media && box(media, 0x6d646864);
          if (mdhd) scale = mdhd.getUint32(mdhd.getUint8(0) === 1 ? 20 : 12);
        } else if (scale && type === 0x6d6f6f66) { // moof / traf / tfdt
          moof = null;
          const track = box(payload, 0x74726166);
          const tfdt = track && box(track, 0x74666474);
          if (!tfdt) continue;
          const time = tfdt.getUint8(0) === 1 ? Number(tfdt.getBigUint64(4)) : tfdt.getUint32(4);
          if (!Number.isSafeInteger(time)) continue;
          start = time / scale + offset;
          moof = body;
        } else if (moof && type === 0x6d646174) { // mdat
          if (moof.length + body.length <= 512 * 1024) {
            const data = new Uint8Array(moof.length + body.length);
            data.set(moof);
            data.set(body, moof.length);
            publish({ start, data });
          }
          moof = null;
        }
      }
    };
  }

  const add = MediaSource.prototype.addSourceBuffer;
  MediaSource.prototype.addSourceBuffer = function (mime) {
    const buffer = add.apply(this, arguments);
    const url = urls.get(this);
    const aac = /^audio\/mp4\b.*mp4a/i.test(mime);
    if (!url || (!aac && !/^audio\/webm\b.*opus/i.test(mime))) return buffer;
    let header, partial, prefix, total = 0;
    const packets = [];
    const append = buffer.appendBuffer;
    function publish(packet) {
      packets.push(packet);
      total += packet.data.length;
      // A single append may contain dozens of sub-second fragments before
      // the scanner gets a turn. Preserve the opening under the same 2 MiB
      // budget, with a separate bound on the number of tiny fragments.
      while (total > 2 * 1024 * 1024 || packets.length > 128) total -= packets.shift().data.length;
      document.dispatchEvent(new CustomEvent('zyno:audio-ready'));
    }
    const observeMp4 = aac && mp4Reader(publish, (part, append) => {
      if (!append) packets.length = total = 0;
      const base = append && header ? header : new Uint8Array();
      if (base.length + part.length > 16384) { header = null; return false; }
      header = new Uint8Array(base.length + part.length);
      header.set(base);
      header.set(part, base.length);
      return true;
    });
    function observe(bytes, offset) {
      if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
        packets.length = total = 0;
        prefix = partial = null;
        header = new Uint8Array();
      }
      if (!header || bytes.length > 2 * 1024 * 1024) return;
      // Appends are arbitrary byte ranges, not WebM boundaries. Preserve a
      // split cluster header and consume multiple clusters from one append.
      if (prefix) {
        const joined = new Uint8Array(prefix.length + bytes.length);
        joined.set(prefix);
        joined.set(bytes, prefix.length);
        bytes = joined;
        prefix = null;
      }
      while (bytes.length) {
        if (!partial) {
          let i = 0;
          while (i + 4 <= bytes.length &&
              !(bytes[i] === 31 && bytes[i+1] === 67 && bytes[i+2] === 182 && bytes[i+3] === 117)) i++;
          if (!packets.length && i) {
            if (header.length + i > 16384) { header = null; break; }
            const next = new Uint8Array(header.length + i);
            next.set(header);
            next.set(bytes.subarray(0, i), header.length);
            header = next;
          }
          bytes = bytes.subarray(i);
          const info = clusterInfo(bytes);
          if (!info) {
            if (bytes.length < 20) prefix = bytes.slice();
            break;
          }
          partial = { start: info.time + offset, data: new Uint8Array(info.length), filled: 0 };
        }
        const n = Math.min(bytes.length, partial.data.length - partial.filled);
        partial.data.set(bytes.subarray(0, n), partial.filled);
        partial.filled += n;
        bytes = bytes.subarray(n);
        if (partial.filled === partial.data.length) {
          publish(partial);
          partial = null;
        }
      }
    }
    buffer.appendBuffer = function (input) {
      const result = append.apply(this, arguments);
      try {
        const bytes = new Uint8Array(input.buffer || input, input.byteOffset || 0, input.byteLength);
        if (observeMp4) observeMp4(bytes, this.timestampOffset);
        else observe(bytes, this.timestampOffset);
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
      header = prefix = partial = null;
    }, { once: true });
    return buffer;
  };
})();
